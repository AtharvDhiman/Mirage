import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import './demo.css'

// Hosted on Pages separately from the app bundle, including on fresh source checkouts.
const film = 'https://atharvdhiman.github.io/Mirage/media/mirage-demo-v1'
const master =
  'https://github.com/AtharvDhiman/Mirage/releases/download/mirage-demo-v1/Mirage-Final-1080p60.mp4'

export function DemoButton({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)

  useLayoutEffect(() => {
    const player = video.current
    if (!player) return
    // Release a partially buffered file even if navigation unmounts the story.
    return () => {
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
  }, [open])

  function show() {
    // Mount only on demand, and keep play() in the original tap for mobile Safari.
    flushSync(() => {
      setFailed(false)
      setOpen(true)
    })
    dialog.current!.showModal()
    dialog.current!.querySelector('button')?.focus({ preventScroll: true })
    onOpenChange(true)
    // If the browser blocks autoplay the native play control remains available.
    void video.current!.play().catch(() => {})
  }

  function close() {
    setOpen(false)
    onOpenChange(false)
    trigger.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="ms-watch"
        aria-haspopup="dialog"
        onClick={show}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" />
          <path d="M10 7.8v8.4l6.5-4.2z" fill="currentColor" />
        </svg>
        Watch Demo
        <span aria-hidden="true">3:12</span>
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="mirage-film"
            aria-label="Mirage demo"
            data-lenis-prevent=""
            onClose={close}
            onClick={(event) => {
              if (event.target === event.currentTarget) dialog.current?.close()
            }}
          >
            <div className="film-bar">
              <img src="./mirage.svg" alt="" />
              <strong>Mirage</strong>
              <a href={master} download>
                Download HD <span aria-hidden="true">↓</span>
              </a>
              <button type="button" aria-label="Close demo" onClick={() => dialog.current?.close()}>
                <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="m5 5 14 14M19 5 5 19" />
                </svg>
              </button>
            </div>
            {failed ? (
              <div className="film-error" role="alert">
                <p>The video could not load.</p>
                <a href={master}>Download the demo from GitHub ↗</a>
              </div>
            ) : (
              <video
                ref={video}
                aria-label="Mirage demo with English narration"
                controls
                playsInline
                crossOrigin="anonymous"
                preload="none"
                poster={film + '.jpg'}
                src={film + '.mp4'}
                onError={() => setFailed(true)}
              >
                <track kind="captions" srcLang="en" label="English" src={film + '.en.vtt'} />
                <track
                  kind="subtitles"
                  srcLang="hi-Latn"
                  label="Hinglish"
                  src={film + '.hi-Latn.vtt'}
                />
              </video>
            )}
          </dialog>,
          document.body,
        )}
    </>
  )
}
