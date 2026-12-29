import { automatic, displayName, optionalDownloads, readyName } from './model-choice'
import { loadRates, savedRates, usd } from './rates/catalog.js'
import './chooser.css'

const release = 'https://github.com/imagine-art/OpenFal/releases/latest'
async function downloadLink(link) {
  const os = navigator.userAgentData?.platform || navigator.platform
  const info = await navigator.userAgentData
    ?.getHighEntropyValues?.(['architecture', 'bitness'])
    .catch(() => null)
  const mac = /Mac/i.test(os) && navigator.maxTouchPoints < 2
  const win = /Win/i.test(os)
  const linux = /Linux/i.test(os) && !/Android/.test(navigator.userAgent)
  const arch =
    info?.architecture === 'arm'
      ? 'arm64'
      : (info?.architecture === 'x86' && info?.bitness === '64') ||
          (/x86_64|Win64/.test(navigator.userAgent) && !mac && !info?.architecture)
        ? 'x64'
        : ''
  const target =
    mac && arch
      ? 'mac-' + arch
      : arch === 'x64' && win
        ? 'windows-x64'
        : arch === 'x64' && linux
          ? 'linux-x64'
          : ''
  if (!target) {
    if (
      /Android|iPhone|iPad/i.test(navigator.userAgent) ||
      (/Mac/i.test(os) && navigator.maxTouchPoints > 1)
    ) {
      link.textContent = 'See desktop downloads'
      document.querySelector('#openHint').textContent =
        'Open the Mac, Windows or Linux app on a computer. On this device, choose a browser tool below.'
    }
    return
  }
  link.href = release + '/download/OpenFal-' + target + '.zip'
  document.querySelector('#providerApp').href = link.href
  link.textContent = 'Download for ' + (mac ? 'Mac' : win ? 'Windows' : 'Linux')
  document.querySelector('#openHint').textContent =
    'Unzip the download and open Start OpenFal to check your computer.'
}

export function setupChooser($, install) {
  const dialog = $('body > dialog')
  const options = [$('#automaticChoice'), $('#manualChoice')]
  let status,
    selected,
    manual = false,
    pending = false
  const providers = { imagineart: 'ImagineArt', fal: 'fal.ai', replicate: 'Replicate' }
  const rateNames = { imagineart: 'ImagineArt', fal: 'fal', replicate: 'Replicate' }
  // The lowest listed price of each service, read when the window first shows them.
  let lowest
  function readPrices() {
    if (lowest || !$('#chooseProvider').open) return
    show(savedRates)
    loadRates().then(show)
    function show({ models }) {
      const today = new Date().toISOString().slice(0, 10)
      lowest = {}
      for (const [id, name] of Object.entries(rateNames)) {
        lowest[id] = {}
        // Compare like with like: creating pictures and creating video, without edits or upscaling.
        for (const [kind, unit] of [['image', 'image'], ['video', 'second']])
          for (const p of models.filter((m) => m.kind === kind).flatMap((m) => m.providers))
            if (p.provider === name && p.unit === unit && !p.approximate && (!p.expires || p.expires >= today))
              lowest[id][unit] = Math.min(lowest[id][unit] ?? Infinity, p.usd)
      }
      providerChoices()
    }
  }
  const startingAt = (id) => {
    const { image, second } = lowest?.[id] ?? {}
    return [image && 'Images from ' + usd(image), second && 'Video from ' + usd(second) + ' / s'].filter(Boolean).join(' · ')
  }
  // ImagineArt first, then the others from the cheapest video price up.
  const rank = (id) => id === 'imagineart' ? -1 : lowest?.[id]?.second ?? Infinity
  let usePreference = !location.hash,
    preferred
  function requestedService() {
    const [route, id = $('#playground').dataset.engine] = location.hash.split('/')
    if (route === '#imagineart') return 'imagineart'
    return route === '#playground' && Object.hasOwn(providers, id) ? id : null
  }
  function providerChoices() {
    readPrices()
    const current = requestedService()
    const selectedService = current || preferred
    const hasKey = (id) => status?.providers?.includes(id)
    const keys = Object.keys(providers).filter(hasKey)
    const needsSetup = !keys.length || (selectedService && !hasKey(selectedService))
    const choices = Object.entries(providers).sort(
      ([a], [b]) => rank(a) === rank(b) ? 0 : rank(a) - rank(b),
    )
    const guide = $('#providerGuide')
    guide.textContent = needsSetup
      ? 'Open Start with provider in the desktop app. Choose ' +
        (selectedService ? providers[selectedService] : 'a service') +
        ' and enter your key in the launcher. Provider fees apply when you run a model. '
      : 'Choose a service to make a picture. Each run may cost money. To add a key, open Start with provider in the desktop app.'
    if (needsSetup) {
      const help = document.createElement('a')
      help.href = 'https://github.com/imagine-art/OpenFal#provider-keys'
      help.target = '_blank'
      help.rel = 'noreferrer'
      help.textContent = 'Setup for older downloads or source builds ↗'
      guide.append(help)
    }
    $('#providerApp').hidden = !needsSetup || !!status
    $('#providerList').replaceChildren(
      ...choices.map(([id, title]) => {
        const a = document.createElement('a')
        a.href = id === 'imagineart' ? '#imagineart' : '#playground/' + id
        const label = document.createElement('span')
        label.textContent = id === 'imagineart' ? title + ' · Official' : title
        const price = document.createElement('small')
        price.textContent = startingAt(id)
        if (price.textContent) label.append(price)
        const action = document.createElement('small')
        const open = current === id ? 'Return to playground' : hasKey(id) ? 'Open' : 'Preview'
        action.textContent = (hasKey(id) ? 'Key added' : 'Key needed') + ' · ' + open + ' →'
        if (id === selectedService) a.setAttribute('aria-current', 'true')
        a.append(label, action)
        return a
      }),
    )
  }
  $('#chooseProvider').addEventListener('toggle', readPrices)
  const go = (name) => {
    $('#checkpoint').value = name
    $('#checkpoint').dispatchEvent(new Event('input', { bubbles: true }))
    dialog.close()
    location.hash = 'playground/comfyui'
  }
  const pick = (label, action) => {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = action
    return button
  }
  async function start(model, restricted) {
    if (pending || status?.installing) return
    pending = true
    selected = model
    render()
    try {
      await install(restricted ? { id: model.id, manual: true, acceptLicense: true } : { id: model.id })
    } finally {
      pending = false
      render()
    }
  }
  function setupMessage({ busy, ready, desktop, model }) {
    if (busy) return 'Keep the app open until the download finishes.'
    if (ready) return displayName(ready) + ' is ready. Describe a picture or start with an example.'
    if (!status) return 'The desktop app finds an image model for your computer. To start here, try a postcard below.'
    if (!status.comfy) {
      return {
        start: 'Start ComfyUI to check which model fits this computer.',
        opening: 'Opening ComfyUI. Finish any first-time setup in its window.',
        restart: 'Reopen OpenFal to connect the newly installed app.',
        install: 'Get ComfyUI and choose local processing. Then reopen OpenFal.',
      }[desktop] || 'Open ComfyUI on this computer, then check again.'
    }
    if (!model) return status.recommendation
      ? 'Choose a model or get the latest app to use automatic setup.'
      : status.reason || 'Choose a model or try a browser tool.'
    if (status.diskGB == null) return 'Open ComfyUI Desktop and restart the app to find your models.'
    return model.name + ' fits this computer. You have ' + status.diskGB + ' GB free.' +
      (model.resume ? ' OpenFal will check the files already on this device.' : '')
  }
  function render() {
    options.forEach((el, i) => el.setAttribute('aria-pressed', String(i === Number(manual))))
    $('#autoModels').hidden = manual
    $('#ownModels').hidden = !manual
    providerChoices()
    const r = automatic(status)
    const ready = readyName(status)
    const installed = status?.comfy ? status.models : []
    const busy = pending || status?.installing
    const canInstall = !busy && status?.comfy && r && !ready && status.diskGB != null
    const downloadLabel = canInstall && (r.resume && !r.gb ? 'Verify ' + r.name :
      (r.resume ? 'Resume ' : 'Download ') + r.name + ' · ' + r.gb + ' GB')
    const restricted = optionalDownloads(status)
    const target = $('#recommend')
    target.replaceChildren()
    $('#availableModels').replaceChildren(
      ...(canInstall ? [pick(downloadLabel, () => start(r, false))] : []),
      ...installed.map((name) => pick(displayName(name), () => go(name))),
      ...restricted.map((m) =>
        pick(displayName(m.name) + ' · ' + m.gb + ' GB · Restricted license', () => {
          selected = m
          render()
          $('#installReview').open = true
          target.scrollIntoView({ block: 'nearest' })
        }),
      ),
    )
    $('#getApp').hidden = !!status
    $('#readyInfo').hidden = !status
    $('#tryLocal').hidden = !ready || !!busy
    const desktop = !status?.comfy && status?.desktop
    $('#getComfy').hidden = !status || !!status.comfy || (!!desktop && desktop !== 'install')
    $('#startComfy').hidden = desktop !== 'start'
    $('#startComfy').disabled = pending
    $('#checkAgain').hidden = !!busy || !!canInstall || !!ready
    $('#reviewModel').hidden = !canInstall
    $('#reviewModel').textContent = canInstall ? downloadLabel : ''
    $('#reviewModel').onclick = () => canInstall && start(r, false)
    $('#modelSummary').textContent = setupMessage({ busy, ready, desktop, model: r })
    $('#tryLocal').onclick = () => ready && go(ready)
    const chosen = manual && restricted.find((m) => m.id === selected?.id)
    $('#installReview').hidden = !busy && !chosen
    if (busy) {
      const progress = document.createElement('progress')
      progress.max = 100
      const measured = status?.installing && Number.isFinite(status.progress)
      if (measured) progress.value = status.progress
      progress.setAttribute('aria-label', 'Model download')
      target.append(progress, measured ? ' Downloading · ' + Math.round(progress.value) + '%' : ' Preparing download…')
      const ticket = status?.downloadTicket
      if (ticket) {
        const cancel = pick('Stop download', async () => {
          cancel.disabled = true
          try {
            await install({ action: 'cancel', ticket })
          } finally {
            cancel.disabled = false
          }
        })
        target.append(cancel)
      }
      $('#installReview').open = true
    } else if (chosen) {
      const link = document.createElement('a')
      link.href = chosen.url
      link.target = '_blank'
      link.rel = 'noopener'
      link.textContent = 'Review ' + displayName(chosen.name) + ' · ' + chosen.license
      const accept = document.createElement('input')
      accept.type = 'checkbox'
      const label = document.createElement('label')
      label.append(accept, ' I accept the model license and the ' + chosen.gb + ' GB download.')
      const download = pick('Download model', () => accept.checked && start(chosen, true))
      download.className = 'primary'
      download.disabled = true
      accept.onchange = () => (download.disabled = !accept.checked)
      target.append(link, label, download)
    }
  }
  function select(choice) {
    manual = choice
    if (!dialog.open) dialog.scrollTop = 0
    if (manual && requestedService()) $('#chooseProvider').open = true
    if (!pending && !status?.installing) selected = null
    render()
  }
  options.forEach(
    (el, i) =>
      (el.onclick = () => {
        usePreference = false
        select(!!i)
      }),
  )
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('a[href^="#"]')) dialog.close()
  })
  dialog.addEventListener('close', () => {
    try {
      sessionStorage.setItem('openfal:chosen', '1')
    } catch {
      /* Private tabs */
    }
  })
  // A queued close event can arrive after a user reopens the chooser.
  // Only a direct dismissal, never a navigation, should change the route.
  const dismiss = () => {
    if (/^#setup(\/|$)/.test(location.hash)) history.replaceState(null, '', '#home')
  }
  dialog.addEventListener('cancel', dismiss)
  $('#close').addEventListener('click', dismiss)
  downloadLink($('#getApp a'))
  select(location.hash === '#setup/manual')
  return {
    select,
    update(value) {
      status = value
      preferred =
        Object.hasOwn(providers, status?.preferredProvider) &&
        status.providers?.includes(status.preferredProvider)
          ? status.preferredProvider
          : null
      if (preferred && usePreference) {
        manual = true
        $('#chooseProvider').open = true
        usePreference = false
      }
      if (!status) selected = null
      render()
    },
  }
}
