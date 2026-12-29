"""OpenFal's adapter for the pinned AI Toolkit command-line trainer."""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from worker import BASE, report

PIN = "0f955ad8f92bad6edab81dc33e7e7cdd942aaa4e"
REV = "04cc4abb7c5069926f75c9bfde9ef43d49423021"
VENDOR = HERE / "vendor" / "ai-toolkit"
WORK = Path.cwd()
ACTION, ROOT, MODEL = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
SOURCE = ROOT / "source"
PYTHON = ROOT / "venv" / "bin" / "python"
OUT = WORK / "training" / "style"


def verify():
    for i, (name, expected) in enumerate(BASE.items(), 1):
        report(f"Checking model files ({i} of {len(BASE)})")
        with (MODEL / name).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"Damaged Z-Image file: {name}. Run setup again.")


def setup():
    if sys.version_info[:2] != (3, 11):
        raise RuntimeError("Install Python 3.11 with venv and retry setup.")
    if not shutil.which("git") or not shutil.which("nvidia-smi"):
        raise RuntimeError("Install Git and the NVIDIA GPU driver on your Linux machine first.")
    report("Getting the matching AI Toolkit libraries")
    # The CLI, jobs, trainer and model implementation ship in the studio.
    # Fetch only companion modules and configuration into the private environment.
    SOURCE.mkdir(exist_ok=True)
    git = ["git", "-C", SOURCE]
    for args in (["init", "-q"], ["config", "remote.origin.url", "https://github.com/ostris/ai-toolkit.git"],
                 ["config", "remote.origin.promisor", "true"],
                 ["sparse-checkout", "set", "--no-cone", "/LICENSE", "/info.py", "/version.py",
                  "/config/", "/toolkit/", "!/toolkit/job.py", "!/toolkit/keymaps/*.safetensors",
                  "/extensions_built_in/diffusion_models/", "!/extensions_built_in/diffusion_models/z_image/",
                  "/extensions_built_in/flex2/"],
                 ["fetch", "--depth=1", "--filter=blob:none", "origin", PIN],
                 ["checkout", "--detach", PIN]):
        subprocess.run(git + args, check=True)
    (SOURCE / "extensions").mkdir(exist_ok=True)
    for path in [*VENDOR.rglob("*.py"), VENDOR / "requirements.txt", VENDOR / "requirements_base.txt"]:
        destination = SOURCE / path.relative_to(VENDOR)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, destination)
    subprocess.run(git + ["apply", VENDOR / "image.patch"], check=True)
    report("Creating a separate Python environment")
    subprocess.run([sys.executable, "-I", "-m", "venv", ROOT / "venv"], check=True)
    pip = [PYTHON, "-I", "-m", "pip", "--isolated", "install", "--no-cache-dir"]
    report("Installing the NVIDIA training libraries")
    subprocess.run(pip + ["torch==2.13.0", "torchvision==0.28.0", "torchaudio==2.11.0",
                          "--index-url", "https://download.pytorch.org/whl/cu130"], check=True)
    report("Installing the trainer packages")
    subprocess.run(pip + ["-r", "requirements.txt"], cwd=SOURCE, check=True)
    # Use the same isolated interpreter and model folder for setup and later runs.
    subprocess.run([PYTHON, "-I", __file__, "base", ROOT, MODEL], check=True)


def base():
    import torch
    from huggingface_hub import snapshot_download

    if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
        raise RuntimeError("Choose a Linux machine with a compatible NVIDIA GPU and CUDA 13 driver.")
    report("Loading the image trainer")
    sys.path.insert(0, str(SOURCE))
    from extensions_built_in.sd_trainer import SDTrainerExtension
    from extensions_built_in.diffusion_models.z_image import ZImageModel
    from diffusers import ZImagePipeline

    SDTrainerExtension.get_process()
    report("Downloading the full Z-Image base · 20.6 GB")
    snapshot_download(repo_id="Tongyi-MAI/Z-Image", revision=REV, local_dir=MODEL,
                      allow_patterns=[*BASE, "*.json", "*.txt", "*.model", "*.jinja"],
                      token=False, max_workers=2)
    verify()
    (ROOT / "installed.json").write_text(json.dumps({"revision": PIN, "model": REV}))


def recipe():
    import yaml

    info = json.loads(Path("job.json").read_text())
    config = yaml.safe_load((VENDOR / "config/examples/train_lora_lumina.yaml").read_text())
    config["config"]["name"] = "style"
    task = config["config"]["process"][0]
    interval = max(1, math.ceil(info["total"] / 4))
    task.update(training_folder=str(OUT.parent), trigger_word=info["trigger"],
                logging={"log_every": 1, "use_ui_logger": False, "use_wandb": False})
    task["datasets"][0].update(folder_path=str(WORK / "images"), resolution=[512],
                               cache_latents_to_disk=True, caption_dropout_rate=0)
    task["model"] = dict(arch="zimage", name_or_path=str(MODEL), quantize=True,
                         quantize_te=True, qtype="qfloat8", qtype_te="qfloat8", low_vram=True)
    task["train"].update(steps=info["total"], timestep_type="weighted", skip_first_sample=True,
                         ema_config={"use_ema": False})
    task["save"].update(save_every=interval, save_format="safetensors", push_to_hub=False)
    task["sample"].update(sample_every=interval, format="png", width=512, height=512,
                          prompts=["[trigger] " + info["prompt"]], sample_steps=30, walk_seed=False)
    Path("train.json").write_text(json.dumps(config))
    return info["total"]


def valid(path):
    from safetensors import safe_open
    with safe_open(path, framework="pt", device="cpu") as file:
        if not file.keys() or not any("lora" in key.lower() for key in file.keys()):
            raise ValueError("Training produced no usable style weights.")


def checkpoint():
    # AI Toolkit saves stepped adapters and resumes from its training directory.
    # Publish a complete checkpoint only after the trainer has moved on.
    saved = sorted(OUT.glob("style_[0-9]*.safetensors"))
    if not saved:
        return
    path = saved[-1]
    valid(path)
    with ZipFile("latest.tmp", "w") as bundle:
        bundle.write(path, path.name)
        for item in OUT.glob("*.pt"):
            bundle.write(item, item.name)
    os.replace("latest.tmp", "latest.zip")


def train():
    total = recipe()
    loss = {}
    if ACTION == "resume":
        # A stop mid-save may leave a newer, truncated adapter. Unpack and
        # validate the last published one before replacing any training files.
        OUT.mkdir(parents=True)
        with TemporaryDirectory(dir=WORK) as temp, ZipFile("latest.zip") as bundle:
            entries = [name for name in bundle.namelist() if re.fullmatch(r"style_\d+\.safetensors", name)]
            if len(entries) != 1:
                raise ValueError("The saved checkpoint is incomplete. Start a new job.")
            adapter = Path(bundle.extract(entries[0], temp))
            valid(adapter)
            step = int(adapter.stem.split("_")[-1])
            if "optimizer.pt" in bundle.namelist():
                bundle.extract("optimizer.pt", temp)
            for old in [*OUT.glob("style_*.safetensors"), OUT / "style.safetensors", OUT / "optimizer.pt"]:
                old.unlink(missing_ok=True)
            for item in Path(temp).iterdir():
                os.replace(item, OUT / item.name)
        if Path("loss.json").exists():
            history = json.loads(Path("loss.json").read_text()).get("loss", [])
            loss.update((n, value) for n, value in history if n <= step)
    report("Preparing captions and pictures")
    cmd = [PYTHON, "-I", "-u", SOURCE / "run.py", WORK / "train.json"]
    previous = None
    last_checkpoint = None
    with subprocess.Popen(cmd, cwd=SOURCE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          text=True, encoding="utf8", errors="replace") as runner:
        for line in runner.stdout:
            print(line.rstrip(), file=sys.stderr)
            step = re.search(rf"\b(\d+)/{total}\b", line)
            if not step or "style" not in line:
                continue
            n = int(step[1])
            value = re.search(r"\bloss\s*[:=]\s*([\d.+eE-]+)", line, re.I)
            if value and math.isfinite(float(value[1])):
                loss[n] = float(value[1])
            if n != previous:
                saved = sorted(OUT.glob("style_[0-9]*.safetensors"))
                if saved and saved[-1] != last_checkpoint:
                    checkpoint()
                    last_checkpoint = saved[-1]
                previous = n
            report("Training", step=n, loss=sorted(loss.items()))
        if runner.wait():
            raise RuntimeError("Training stopped. Check available GPU memory and the trainer log.")
    path = OUT / "style.safetensors"
    valid(path)
    checkpoint()
    shutil.copyfile(path, "adapter.tmp")
    os.replace("adapter.tmp", "adapter.safetensors")
    report("Style saved", step=total, loss=sorted(loss.items()))


def render():
    import torch
    from diffusers import ZImagePipeline

    report("Loading your style")
    sample = json.loads(Path("sample.json").read_text())
    pipe = ZImagePipeline.from_pretrained(str(MODEL), local_files_only=True, torch_dtype=torch.bfloat16)
    pipe.load_lora_weights(str(WORK), weight_name="adapter.safetensors", adapter_name="style")
    pipe.set_adapters("style", adapter_weights=sample["scale"])
    pipe.enable_model_cpu_offload()
    report("Generating a picture")
    image = pipe(prompt=sample["prompt"], height=512, width=512, guidance_scale=4.0,
                 num_inference_steps=30, generator=torch.Generator("cuda").manual_seed(sample["seed"])).images[0]
    image.save("output.tmp.png")
    os.replace("output.tmp.png", "output.png")


if __name__ == "__main__":
    os.umask(0o077)
    if ACTION == "setup":
        setup()
    elif ACTION == "base":
        base()
    else:
        verify()
        if ACTION == "render":
            render()
        elif ACTION in ("submit", "resume"):
            train()
        else:
            raise ValueError("Unknown training action.")
