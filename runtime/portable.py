"""Build portable studio ZIPs from the checked source and Pages archives."""
import argparse
from hashlib import sha256
import io
import json
from pathlib import Path
import posixpath
import re
import subprocess
import tarfile
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

NAME = 'OpenFal'
VERSION = '22.24.0'
PLATFORMS = {
    'mac-arm64': ('darwin-arm64', 'tar.gz', '3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b'),
    'mac-x64': ('darwin-x64', 'tar.gz', 'c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741'),
    'windows-x64': ('win-x64', 'zip', '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'),
    'linux-x64': ('linux-x64', 'tar.xz', 'd97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2')
}


PROJECT = f'https://github.com/imagine-art/{NAME}/blob/main/'


def desktop_guide(platform, site):
    suffix = {'windows': 'cmd', 'mac': 'command', 'linux': 'sh'}[platform.split('-')[0]]
    browser = NAME == 'OpenHiggsfield'
    title = NAME + (' browser studio' if browser else '')
    guide = PROJECT + ('browser-studio/' if browser else '') + 'README.md'
    screens = ' · [Screen guide](site/screen-guide/index.html)' if 'screen-guide/index.html' in site else ''
    return f"""# {title}

1. Extract the whole folder. Open **Start {NAME}.{suffix}** and keep its window open.
2. Choose a browser tool to get started. For local AI images, open ComfyUI and review the model size before downloading.
3. To finish, save or download your work and close the launcher window.

For a paid provider, close the launcher first. Open **Start with provider.{suffix}**, choose the service and enter your key only in the private prompt. Check the selected model and costs before running a job.

[Launcher and model setup](runtime/README.md){screens} · [Source guide]({guide})

An independent ImagineArt project. [Apache 2.0 license](LICENSE) · [Node.js license](NODE-LICENSE.txt) · [Browser notices](site/third-party-notices.txt) · [Runtime notices](runtime/NOTICE-packages.txt)

[Package and file inventory](site/release-inventory.json) · [Media sources](site/models/NOTICE-embedded-media.txt) · [Cog](vendor/cog/UPSTREAM.md) · [AI Toolkit](runtime/control/training/vendor/ai-toolkit/UPSTREAM.md)

The [original README and credits](PROJECT-README.txt) refer to the source checkout. External models and tools have their own terms.
""".encode()


def check_guides(archive, source):
    root = NAME + '/'
    files = set(archive.namelist())
    if archive.read(root + 'PROJECT-README.txt') != source.read(root + 'README.md'):
        raise ValueError('Missing original README text and credits')
    for guide in ('README.md', 'runtime/README.md'):
        text = archive.read(root + guide).decode()
        for href in re.findall(r'\]\(([^\s)]+)\)', text):
            path = href.split('#')[0]
            if path.startswith(PROJECT):
                source.getinfo(root + path[len(PROJECT):])
            elif path and not path.startswith(('https://', 'http://')):
                target = posixpath.normpath(posixpath.join(posixpath.dirname(guide), path))
                if root + target not in files:
                    raise ValueError(f'Broken portable link in {guide}: {href}')


def release_manifest(source, site):
    """Match the two inputs before fetching platform-specific packages."""
    inventory = json.loads(site.read('release-inventory.json'))
    hashes = inventory['sourceSHA256']
    for path in ('package-lock.json', 'runtime/package-lock.json', 'runtime/control/training/ai_toolkit.py',
                 'runtime/control/training/vendor/ai-toolkit/image.patch', 'vendor/cog/examples/blur/run.py'):
        if path not in hashes:
            raise ValueError('Missing release source ' + path)
    for path in inventory['notices']:
        if not site.read(path).strip():
            raise ValueError('Missing release notice ' + path)
    for path, digest in hashes.items():
        if path.startswith('node_modules/'):
            continue  # npm inputs are represented by their emitted assets and lockfile
        data = source.read(NAME + '/' + path)
        if path.startswith('web/public/') and site.read(path[len('web/public/'):]) != data:
            raise ValueError('The public file and source differ: ' + path)
        if path.startswith('web/') and path.endswith(('.js', '.svg')):
            data = data.replace(b'\r\n', b'\n')
        if sha256(data).hexdigest() != digest:
            raise ValueError('The source and Pages archives differ for ' + path)
    for path, original in inventory['bundledAssets'].items():
        if sha256(site.read(path)).hexdigest() != hashes[original]:
            raise ValueError('Unexpected bundled asset ' + path)
    for entry in site.namelist():
        if entry.endswith('/') or entry in inventory['bundledAssets'] or 'web/public/' + entry in hashes:
            continue
        if entry.startswith('screen-guide/preview/') or re.search(
                r'[.](?:wasm|node|onnx|bin|woff2?|ttf|otf|mp4|webm|wav|mp3|webp|png|jpe?g|gif|svg)$', entry, re.I):
            raise ValueError('Missing asset source in release inventory: ' + entry)
    if site.read('Studio-Colab.ipynb') != source.read(NAME + '/runtime/Studio-Colab.ipynb'):
        raise ValueError('The Colab notebook and source differ')
    if site.read('licenses/Fuobe-MIT.txt') != source.read(NAME + '/runtime/workflows/LICENSE-Fuobe.txt'):
        raise ValueError('The workflow notice and source differ')
    return inventory


def check_notices(archive, source, native, packaged, release):
    root = NAME + '/runtime/'
    supplemental = root + 'NOTICE-packages.txt'
    credits = archive.read(supplemental)
    if source.read(supplemental) != credits:
        raise ValueError('Missing runtime credits')
    credits = credits.decode('utf-8')
    for name, digest in packaged.items():
        if sha256(archive.read(NAME + '/' + name)).digest() != digest:
            raise ValueError('Missing package notice ' + name)
    contents = set(archive.namelist())
    for item in release['runtimeDependencies']:
        path = item['path']
        if path == 'runtime/node_modules/simplex-noise':
            path = 'node_modules/simplex-noise'
        manifest = NAME + '/' + path + '/package.json'
        if item['optional'] and manifest not in contents:
            continue
        metadata = json.loads(archive.read(manifest))
        if (metadata['name'], metadata['version']) != (item['name'], item['version']):
            raise ValueError('Installed dependency differs from release inventory: ' + path)
    # The native binary ships its dependency inventory separately from its JS wrapper.
    platform = root + 'node_modules/@napi-rs/canvas-' + native + '/'
    inventory = json.loads(archive.read(platform + 'sbom.cdx.json'))
    binding = json.loads(archive.read(platform + 'package.json'))
    if not archive.read(root + 'node_modules/@napi-rs/canvas/LICENSE') or not inventory['components']:
        raise ValueError('Missing native canvas notices')
    component = inventory['metadata']['component']
    if (component['name'], component['version']) != (binding['name'], binding['version']):
        raise ValueError('Native canvas inventory does not match the platform package')
    binaries = [item for item in inventory['components'] if item['name'].endswith('.node')]
    if len(binaries) != 1:
        raise ValueError('Expected one native canvas binary in the platform inventory')
    binary = binaries[0]
    digest = sha256(archive.read(platform + binary['name'])).hexdigest()
    if not any(h['alg'] == 'SHA-256' and h['content'] == digest for h in binary['hashes']):
        raise ValueError('Native canvas binary differs from its inventory')
    for item in inventory['components']:
        if item.get('purl', '').startswith('pkg:generic/') and '/+/' + item['version'] + '/' not in credits:
            raise ValueError('Review native notices for ' + item['name'])
        terms = [term.get('expression') or term.get('license', {}).get('id', '') for term in item.get('licenses', [])]
        if any(re.match(r'^(?:A|L)?GPL[- ]', term) for term in terms):
            raise ValueError('Review the embedded license for ' + item['name'])
        if 'MPL-2.0' in terms:
            if item['name'] + '-' + item['version'] + '.crate' not in credits:
                raise ValueError('Missing MPL source for ' + item['name'])


def engine(platform, cache):
    target, extension, digest = PLATFORMS[platform]
    prefix = f'node-v{VERSION}-{target}/'
    path = cache / (prefix[:-1] + '.' + extension)
    if not path.exists():
        with urlopen(f'https://nodejs.org/dist/v{VERSION}/' + path.name, timeout=180) as response:
            path.write_bytes(response.read())
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != digest:
        raise ValueError('Invalid Node distribution for ' + platform)
    if extension == 'zip':
        with ZipFile(io.BytesIO(raw)) as archive:
            return archive.read(prefix+'node.exe'), archive.read(prefix+'LICENSE')
    with tarfile.open(fileobj=io.BytesIO(raw), mode='r:*') as archive:
        return archive.extractfile(prefix+'bin/node').read(), archive.extractfile(prefix+'LICENSE').read()


def create(directory, platform, cache):
    engine_bytes, license_text = engine(platform, cache)
    windows = platform.startswith('windows')
    target, cpu = PLATFORMS[platform][0].split('-')
    system = 'win32' if windows else target
    filename = directory / f'{NAME}-{platform}.zip'
    with TemporaryDirectory() as temp, ZipFile(filename, 'w') as out, \
            ZipFile(directory / f'{NAME}-source.zip') as source, ZipFile(directory / f'{NAME}-pages.zip') as site:
        def add(name, data, executable=False):
            if '..' in Path(name).parts or name.startswith('/') or '\\' in name:
                raise ValueError(name)
            if name == 'README.md':
                # Retain the source guide byte for byte, including all credits.
                add('PROJECT-README.txt', data)
                data = desktop_guide(platform, site.namelist())
            elif name == 'runtime/README.md':
                # Only the source checkout contains docs/.
                data = data.replace(b'](../docs/', ('](' + PROJECT + 'docs/').encode())
            item = ZipInfo(NAME+'/'+name)
            item.create_system = 3
            item.external_attr = (0o100755 if executable else 0o100644) << 16
            out.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=4)

        release = release_manifest(source, site)
        add('node.exe' if windows else 'node', engine_bytes, True)
        add('NODE-LICENSE.txt', license_text)
        if windows:
            add(f'Start {NAME}.cmd', b'@echo off\r\ncd /d "%~dp0"\r\n"%~dp0node.exe" runtime\\launch.mjs\r\nif errorlevel 1 pause\r\n')
            add('Start with provider.cmd', b'@echo off\r\ncd /d "%~dp0"\r\n"%~dp0node.exe" runtime\\launch.mjs --with-provider\r\nif errorlevel 1 pause\r\n')
        else:
            suffix = 'sh' if target == 'linux' else 'command'
            add(f'Start {NAME}.'+suffix, b'#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec ./node runtime/launch.mjs\n', True)
            add('Start with provider.'+suffix, b'#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec ./node runtime/launch.mjs --with-provider\n', True)
        for name in sorted(site.namelist()):
            if not name.endswith('/'):
                add('site/'+name, site.read(name))
        for name in sorted(source.namelist()):
            local = name[len(NAME)+1:]
            if not name.startswith(NAME+'/') or name.endswith('/'):
                continue
            if local.startswith(('vendor/cog/', 'runtime/control/training/vendor/')) and local not in release['sourceSHA256']:
                raise ValueError('Review the additional vendored source ' + local)
            if local.startswith(('runtime/', 'vendor/cog/', 'web/src/workflows/')) or local in ['LICENSE','README.md','web/src/landscape.js','web/src/models/bundled-fields.json','package.json']:
                add(local, source.read(name))
        for name in ['package-lock.json','package.json']:
            (Path(temp)/name).write_bytes(source.read(NAME+'/runtime/'+name))
        subprocess.run(['npm','ci','--omit=dev','--prefer-offline','--ignore-scripts','--no-audit','--no-fund',
                        '--os='+system,'--cpu='+cpu,'--libc=glibc'], cwd=temp, check=True)
        deps = Path(temp)/'node_modules'
        native = system+'-'+cpu+{'linux':'-gnu','win32':'-msvc'}.get(system,'')
        if NAME == 'OpenFal' and not list((deps/'@napi-rs'/('canvas-'+native)).glob('*.node')):
            raise ValueError('Missing canvas library for '+platform)
        packaged_notices = {}
        for item in sorted(deps.rglob('*')):
            if not item.is_file() or item.is_symlink():
                continue
            relative = item.relative_to(deps)
            if '.bin' in relative.parts or item.name in ('.package-lock.json','.DS_Store'):
                continue
            if relative.parts[:2] == ('@napi-rs','canvas-linux-x64-musl'):
                continue
            # The server and web landscape renderer share simplex-noise.
            duplicate = relative.parts[0] == 'simplex-noise'
            path = ('' if duplicate else 'runtime/') + 'node_modules/' + relative.as_posix()
            data = item.read_bytes()
            if re.match(r'license|licence|notice|copying|copyright|unlicense|sbom[.]', item.name, re.I):
                packaged_notices[path] = sha256(data).digest()
            add(path, data, item.name == 'xdg-open')
            del data
    with ZipFile(filename) as result:
        if result.testzip() or not all(NAME+'/'+f in result.namelist() for f in ['site/index.html','runtime/launch.mjs']):
            raise ValueError('Invalid release archive')
        with ZipFile(directory / f'{NAME}-source.zip') as source:
            check_guides(result, source)
            check_notices(result, source, native, packaged_notices, release)
    print(sha256(filename.read_bytes()).hexdigest(), filename.name, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--platform', choices=PLATFORMS)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    for key in ([args.platform] if args.platform else PLATFORMS):
        create(args.directory, key, args.cache)
