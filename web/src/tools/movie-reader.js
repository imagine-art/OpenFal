// The browser decodes the same local file for the scrubber and for export.
// A separate element keeps rendering independent of playback and seeks.
export function waitFor(video, event, signal, start) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const controller = new AbortController()
    const options = { signal: controller.signal, once: true }
    const timeout = setTimeout(
      () => done(Error('Reading this frame took too long. Try another clip.')),
      20000,
    )
    function done(error) {
      clearTimeout(timeout)
      controller.abort()
      if (error) reject(error)
      else resolve()
    }
    signal.addEventListener('abort', () => done(signal.reason), options)
    video.addEventListener(event, () => done(), options)
    video.addEventListener(
      'error',
      () => done(Error('Your browser cannot play this codec. Try another video.')),
      options,
    )
    try {
      start()
    } catch (error) {
      done(error)
    }
  })
}

export async function readMovie(file, signal) {
  const video = document.createElement('video')
  const url = URL.createObjectURL(file)
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  function close() {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
  async function seek(time) {
    signal.throwIfAborted()
    if (video.currentTime !== time || video.seeking)
      await waitFor(video, 'seeked', signal, () => {
        video.currentTime = time
      })
    return video
  }
  try {
    await waitFor(video, 'loadeddata', signal, () => {
      video.src = url
    })
    if (!video.videoWidth) throw Error('Choose a clip with a video track.')
    // MediaRecorder WebM files can omit duration. Let the demuxer seek to EOF.
    if (!Number.isFinite(video.duration)) {
      await seek(Number.MAX_SAFE_INTEGER)
      await seek(0)
    }
    if (!(video.duration > 0 && Number.isFinite(video.duration)))
      throw Error('This video has no readable duration.')
    return { duration: video.duration, video, seek, close }
  } catch (e) {
    close()
    throw e
  }
}
