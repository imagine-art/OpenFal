import { html, nothing, render } from 'lit-html'

// Saved pictures and projects live only in this browser. Unless the site is
// granted persistent storage, the browser may clear them without asking when
// the device runs low on space.
export function fileSize(bytes) {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB']
  const unit = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log(bytes) / Math.log(1024))))
  return +(bytes / 1024 ** unit).toFixed(unit > 1 ? 1 : 0) + ' ' + units[unit]
}

export async function storageStatus(host, { signal, storage = globalThis.navigator?.storage } = {}) {
  if (!storage?.persisted || !storage.persist) return
  let kept = false, declined = false, asking = false, usage = ''
  async function measure() {
    try {
      const { usage: used, quota } = await storage.estimate()
      if (used >= 0 && quota > 0) usage = `This site uses ${fileSize(used)} of about ${fileSize(quota)} available. `
    } catch {
      // The size is only extra information.
    }
  }
  function show() {
    if (signal?.aborted) return
    render(
      html`<p role="status">
          ${usage}${kept
            ? 'Your browser will not clear this library to free up space. Clearing site data still removes it.'
            : declined
              ? 'Your browser did not allow protection. Download a ZIP of the pictures you want to keep.'
              : 'Your browser may clear this library if the device runs low on space.'}
        </p>
        ${kept || declined ? nothing : html`<button ?disabled=${asking} @click=${protect}>Protect my library</button>`}`,
      host,
    )
  }
  async function protect() {
    asking = true
    show()
    try {
      kept = await storage.persist()
    } catch {
      kept = false
    }
    declined = !kept
    asking = false
    show()
  }
  try {
    kept = await storage.persisted()
  } catch {
    return
  }
  await measure()
  show()
}
