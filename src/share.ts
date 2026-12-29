/** A picture or a recording of the screen, for the messages of the channel. */
export const canShare = (): boolean => !!navigator.mediaDevices?.getDisplayMedia && !matchMedia('(pointer: coarse)').matches

const stop = (s: MediaStream): void => s.getTracks().forEach((x) => x.stop())
const named = (what: string, blob: Blob, end: string): File => new File([blob], `${what}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.${end}`, { type: blob.type.split(';')[0] })

/** Null when the person closes the window without choosing. */
const pick = (wish: DisplayMediaStreamOptions): Promise<MediaStream | null> => navigator.mediaDevices.getDisplayMedia(wish).catch(() => null)

export async function screenPicture(max: number): Promise<File | null> {
  const stream = await pick({ video: true })
  if (!stream) return null
  try {
    const video = document.createElement('video')
    video.muted = true
    video.srcObject = stream
    await video.play()
    // The window to choose from is still closing.
    await new Promise((r) => setTimeout(r, 500))
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')!.drawImage(video, 0, 0)
    const as = (type: string): Promise<Blob | null> => new Promise((r) => canvas.toBlob(r, type, 0.9))
    const png = await as('image/png')
    if (png && png.size <= max) return named('ecran', png, 'png')
    const jpg = await as('image/jpeg')
    return jpg && named('ecran', jpg, 'jpg')
  } finally {
    stop(stream)
  }
}

export interface Film {
  stop: () => void
  /** Once everything is sent. */
  done: Promise<void>
}

/** Seconds one file should hold. */
const PART = 60
/** Discord refuses files that are too big: a new one starts before that. */
const FULL = 0.85

/** Records the screen for as long as wanted, in files small enough to be sent one after the other. */
export async function screenFilm(max: number, send: (file: File) => Promise<unknown>): Promise<Film | null> {
  const stream = await pick({ video: { frameRate: 30, width: { max: 1280 }, height: { max: 720 } }, audio: true })
  if (!stream) return null
  const mimeType = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((x) => MediaRecorder.isTypeSupported(x))
  let over = false
  let film: MediaRecorder
  let sending: Promise<unknown> = Promise.resolve()
  const end = (): void => {
    over = true
    if (film.state !== 'inactive') film.stop()
  }
  const done = new Promise<void>((ok, no) => {
    const roll = (): void => {
      const parts: Blob[] = []
      let size = 0
      film = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 96_000, videoBitsPerSecond: Math.min(5_000_000, (max * 8 * FULL) / PART - 96_000) })
      const mine = film
      mine.ondataavailable = ({ data }) => {
        parts.push(data)
        size += data.size
        if (size > max * FULL && mine.state !== 'inactive') mine.stop()
      }
      mine.onstop = () => {
        const whole = new Blob(parts, { type: mine.mimeType })
        if (whole.size) sending = sending.then(() => send(named('clip', whole, mine.mimeType.includes('mp4') ? 'mp4' : 'webm')))
        if (over || stream.getVideoTracks()[0].readyState === 'ended') {
          stop(stream)
          sending.then(() => ok(), no)
        } else roll()
      }
      mine.start(1000)
    }
    roll()
  })
  stream.getVideoTracks()[0].addEventListener('ended', end)
  return { stop: end, done }
}
