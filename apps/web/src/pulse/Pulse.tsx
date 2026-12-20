import { useRef, useState, useEffect } from 'react'
import {
  Activity,
  ArrowUpRight,
  Camera,
  CircleStop,
  Play,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import { Arena } from './Arena'
import { LIMIT, nextPhase, result, round } from './game'
import './pulse.css'

type State = 'ready' | 'waiting' | 'playing' | 'lost' | 'done'
const local = location.origin === 'http://127.0.0.1:4179'
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const money = (v: number) => (v < 0 ? '−' : v > 0 ? '+' : '') + '$' + Math.abs(v).toFixed(2)
const preview = round(8)
const ttl = 3000

function Privacy() {
  return (
    <p>
      Video stays on this computer. Mirage keeps no readings after the round. SDK telemetry is off.
      Presage processes device and network data for access and automatically shares derived
      measurements with Anthropic for Insights. This cannot be turned off. Presage retains Insights
      requests and responses while the developer account is active and deletes them within 60 days
      of closure.{' '}
      <a href="https://presagetech.com/legal/privacy-policy#b" target="_blank" rel="noreferrer">
        Retention and deletion details
      </a>
    </p>
  )
}
export function Pulse() {
  const [game, setGame] = useState(preview)
  const [stage, setStage] = useState<State>('ready')
  const [number, setNumber] = useState(20)
  const [guess, call] = useState<number | null>(null)
  const [live, setLive] = useState(false)
  const [bpm, showRate] = useState<number | null>(null)
  const [message, notify] = useState('')
  const [consent, agree] = useState(false)
  const [quiet, silence] = useState(reduced.matches)
  const [speed, setSpeed] = useState(72)
  const [rounds, setRounds] = useState(0)
  const [hits, setHits] = useState(0)
  const phase = useRef(0)
  const release = useRef<(() => void) | null>(null)
  const finish = useRef<((n: number | null) => void) | null>(null)
  const running = stage === 'playing'
  const engaged = running || stage === 'lost' || stage === 'waiting'
  const action = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLElement>(null)

  useEffect(() => {
    const change = () => silence(reduced.matches)
    const end = () => {
      if (!release.current) return
      release.current()
      setStage('ready')
      agree(false)
      showRate(null)
      setNumber(LIMIT)
      notify('Round stopped. Start again when you’re ready.')
    }
    const hide = () => {
      if (document.hidden) end()
    }
    window.addEventListener('pagehide', end)
    document.addEventListener('visibilitychange', hide)
    reduced.addEventListener('change', change)
    return () => {
      window.removeEventListener('pagehide', end)
      document.removeEventListener('visibilitychange', hide)
      reduced.removeEventListener('change', change)
      release.current?.()
    }
  }, [])
  useEffect(() => {
    if (!running) return
    const press = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.target instanceof HTMLInputElement ||
        (e.target instanceof HTMLButtonElement && e.target !== action.current)
      )
        return
      e.preventDefault()
      finish.current?.(number)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [running, number])
  function stop(text: string) {
    release.current?.()
    showRate(null)
    agree(false)
    setNumber(LIMIT)
    setStage('ready')
    notify(text)
  }
  function start() {
    if (release.current || (live && (!local || !consent))) return
    const challenge = round(5 + Math.floor(Math.random() * 8))
    setGame(challenge)
    call(null)
    setNumber(1)
    notify('')
    agree(false)
    let socket: WebSocket | undefined,
      frame = 0,
      closed = false
    let rate = live ? 0 : speed,
      seen = 0,
      prev = 0,
      current = 1,
      paused = live
    phase.current = 0
    const close = () => {
      if (closed) return
      closed = true
      cancelAnimationFrame(frame)
      if (socket) {
        socket.onopen = socket.onclose = socket.onmessage = socket.onerror = null
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'stop' }))
        socket.close()
      }
      rate = 0
      release.current = finish.current = null
    }
    release.current = close
    finish.current = (n) => {
      if (paused || closed) return
      close()
      showRate(null)
      call(n)
      setStage('done')
      setNumber(LIMIT)
      setRounds((v) => v + 1)
      if (n === challenge.first) setHits((v) => v + 1)
    }
    const resume = () => {
      prev = performance.now()
      paused = false
      setStage('playing')
      notify('')
      frame = requestAnimationFrame(tick)
      requestAnimationFrame(() => {
        if (!closed) action.current?.focus({ preventScroll: true })
      })
    }
    function tick(now: number) {
      if (closed) return
      if (live && now - seen > ttl) {
        paused = true
        setStage('lost')
        showRate(null)
        notify('Clock paused. Waiting for a fresh, stable signal.')
        return
      }
      phase.current = nextPhase(phase.current, rate, now - prev)
      prev = now
      if (phase.current >= 1) {
        phase.current -= 1
        if (current === LIMIT) {
          finish.current?.(null)
          return
        }
        setNumber(++current)
      }
      frame = requestAnimationFrame(tick)
    }
    root.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    if (!live) {
      showRate(rate)
      resume()
      return
    }
    setStage('waiting')
    notify('Waiting for SmartSpectra. Face the camera in even light.')
    try {
      socket = new WebSocket('ws://127.0.0.1:4179/pulse')
      const ws = socket
      ws.onopen = () => ws.send(JSON.stringify({ type: 'start', consent: true }))
      ws.onmessage = (event) => {
        if (closed) return
        let msg
        try {
          msg = JSON.parse(event.data)
        } catch {
          return stop('Could not read the sensor. Camera session ended.')
        }
        if (msg?.type === 'status' && typeof msg.message === 'string') {
          if (paused) notify(msg.message)
          return
        }
        if (msg?.type === 'error')
          return stop(typeof msg.message === 'string' ? msg.message : 'Sensor error. Try again.')
        if (msg?.type === 'stopped') return stop('Camera session ended. You can start a new round.')
        if (
          msg?.type !== 'pulse' ||
          !Number.isFinite(msg.bpm) ||
          msg.bpm <= 0 ||
          !Number.isFinite(msg.confidence) ||
          msg.confidence < 70 ||
          msg.confidence > 100
        )
          return
        seen = performance.now()
        rate = msg.bpm
        showRate(Math.round(rate))
        if (paused) resume()
      }
      ws.onclose = ws.onerror = () => stop('Local sensor disconnected. The round has stopped.')
    } catch {
      stop('Start the local SmartSpectra server first.')
    }
  }
  const done = stage === 'done'
  const switchMode = (want: boolean) => {
    if (engaged) return
    setLive(want)
    agree(false)
    notify('')
    setStage('ready')
    setNumber(LIMIT)
    setGame(preview)
  }
  const filled = number / LIMIT
  return (
    <main className="pulse-page" data-experience="">
      <div className="pulse-wrap">
        <div className="pulse-top">
          <a className="pulse-logo" href="#/mirage">
            <img src="./mirage.svg" alt="" />
            Mirage
          </a>
          <div>
            <a href="#/compare">Compare</a>
            <a href="#/lens">
              Lens <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
        <section ref={root} className="pulse-main" aria-label="Pulse game">
          <div className="pulse-title">
            <div>
              <div className="pulse-kicker">
                <Activity size={17} /> Mirage Pulse <i /> 01 — 20
              </div>
              <h1>
                Catch the <em>flip.</em>
              </h1>
            </div>
            <p>
              Tap when Harbor’s blue line first moves above Flash. Each tick adds one follower to
              both queues.
            </p>
          </div>
          <div className="pulse-layout">
            <div className="pulse-board">
              <div className="pulse-stats">
                <div>
                  Flash <strong>{money(game.flash[number])}</strong>
                </div>
                <div>
                  {engaged ? 'Followers' : done ? 'Final' : 'Preview'}{' '}
                  <strong>
                    {number}
                    <small> / 20</small>
                  </strong>
                </div>
                <div>
                  Harbor <strong>{money(game.harbor[number])}</strong>
                </div>
              </div>
              <div className="pulse-arena">
                <Arena
                  flash={game.flash}
                  harbor={game.harbor}
                  count={number}
                  phase={phase}
                  active={running}
                  still={quiet}
                />
              </div>
              <div className="pulse-line" aria-hidden="true">
                <div style={{ transform: 'scaleX(' + filled + ')' }} />
              </div>
              <div className="pulse-axis">
                <span>01</span>
                <span>Group net · simulated USD</span>
                <span>20</span>
              </div>
            </div>
            <div className="pulse-deck">
              {engaged || done ? (
                <div className="pulse-live">
                  <span className="pulse-kicker">
                    <Activity size={17} />
                    {live
                      ? done
                        ? 'Live round ended'
                        : running
                          ? 'SmartSpectra · Live'
                          : 'Camera session'
                      : 'Practice · Simulated'}
                  </span>
                  {done ? (
                    <div role="status">
                      <h2>{result(game.first, guess)}</h2>
                      <p>
                        {guess !== null ? 'You called ' + guess + '. ' : ''}Harbor took the lead at{' '}
                        {game.first}. Flash ran out of its cheaper offers after {game.cheap} fills.
                      </p>
                      <p>
                        At the flip, Harbor had {money(game.harbor[game.first])} against Flash’s{' '}
                        {money(game.flash[game.first])}.
                      </p>
                    </div>
                  ) : (
                    <>
                      <h2>
                        {bpm === null
                          ? 'Finding a pulse…'
                          : bpm + ' ' + (live ? 'BPM' : 'ticks/min')}
                      </h2>
                      <p>{running ? 'Watch the gap. Call it on the first blue lead.' : message}</p>
                      {running && (
                        <button
                          className="pulse-go"
                          ref={action}
                          onClick={() => finish.current?.(number)}
                        >
                          Call the flip <span>Space</span>
                        </button>
                      )}
                      <button className="pulse-stop" onClick={() => stop('Round stopped.')}>
                        <CircleStop size={17} />
                        {live ? 'Stop camera' : 'End practice'}
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="pulse-toggle" role="group" aria-label="Game clock">
                    <button aria-pressed={!live} onClick={() => switchMode(false)}>
                      <Play size={14} />
                      Practice
                    </button>
                    <button aria-pressed={live} onClick={() => switchMode(true)}>
                      <Camera size={16} />
                      Live pulse
                    </button>
                  </div>
                  {!live ? (
                    <>
                      <div>
                        <h2>Pick your pace</h2>
                        <p>
                          Practice uses a simulated clock. The cheaper offers change every round.
                        </p>
                      </div>
                      <label className="pulse-speed">
                        Ticks per minute <b>{speed}</b>
                        <input
                          aria-label="Ticks per minute"
                          type="range"
                          min="40"
                          max="120"
                          step="4"
                          value={speed}
                          onChange={(e) => setSpeed(Number(e.target.value))}
                        />
                      </label>
                      <button className="pulse-go" onClick={start}>
                        Start practice <Play size={17} />
                      </button>
                    </>
                  ) : local ? (
                    <>
                      <div>
                        <h2>Play to your pulse</h2>
                        <p>
                          SmartSpectra uses the default camera and your pulse rate to set the pace.
                          Stay comfortable. After three seconds without a reliable reading, the
                          clock pauses.
                        </p>
                      </div>
                      <Privacy />
                      <p>
                        Stop anytime. Sessions last up to 90 seconds. Camera shutdown can take a few
                        seconds.{' '}
                        <a
                          href="https://presagetech.com/legal/terms-of-service"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Presage terms
                        </a>{' '}
                        ·{' '}
                        <a
                          href="https://github.com/AtharvDhiman/Mirage/blob/codex/source/docs/PULSE.md#terms-for-live-play"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Game terms
                        </a>
                      </p>
                      <label className="pulse-agree">
                        <input
                          type="checkbox"
                          checked={consent}
                          onChange={(e) => agree(e.target.checked)}
                        />
                        I’m 18 or older, alone in view and agree to the terms, camera use and
                        processing by Presage and Anthropic for this round.
                      </label>
                      <button className="pulse-go" disabled={!consent} onClick={start}>
                        Start camera <Camera size={17} />
                      </button>
                    </>
                  ) : (
                    <>
                      <h2>Play on your computer</h2>
                      <p>
                        Live mode needs the local Presage SmartSpectra SDK and a free developer key.
                        This page has no camera access.
                      </p>
                      <a
                        className="pulse-go"
                        href="https://github.com/AtharvDhiman/Mirage/blob/codex/source/docs/PULSE.md"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Local setup <ArrowUpRight size={18} />
                      </a>
                      <button className="pulse-stop" onClick={() => switchMode(false)}>
                        Try practice instead
                      </button>
                    </>
                  )}
                  {message && <p role="status">{message}</p>}
                </>
              )}
              {done && (
                <button className="pulse-go" onClick={() => (live ? switchMode(true) : start())}>
                  <RotateCcw size={17} />
                  {live ? 'Set up another round' : 'Play again'}
                </button>
              )}
              {done && (
                <button className="pulse-stop" onClick={() => switchMode(!live)}>
                  {live ? 'Try practice' : 'Try live pulse'}
                </button>
              )}
              <div className="pulse-foot">
                <span>
                  {rounds ? hits + ' perfect / ' + rounds + ' rounds' : 'One tap per round'}
                </span>
                <button aria-pressed={quiet} onClick={() => silence((v) => !v)}>
                  {quiet ? 'Motion off' : 'Motion on'}
                </button>
              </div>
            </div>
          </div>
        </section>
        <details className="pulse-info">
          <summary>
            <ShieldCheck size={17} />
            How it works & privacy
          </summary>
          <p>
            Flash starts ahead. When its cheaper offers run out, the next followers lose money while
            Harbor keeps gaining. The game changes how many cheap offers are available. The score
            depends only on which arrival you pick.
          </p>
          <p>
            In live mode, each fresh SmartSpectra pulse-rate estimate sets the tempo, bounded to
            36–150 ticks per minute. Ticks follow the estimated rate. The clock does not detect
            individual beats. You never need to change how you breathe or move.
          </p>
          <p>
            The local SDK uses your computer’s camera after you opt in. It connects to Presage for
            service access. Mirage does not use audio or save video. Leaving the page or switching
            tabs ends capture. Only your game score remains until you leave. This is a game with
            fictional orders. It makes no health assessment.
          </p>
          <Privacy />
        </details>
      </div>
    </main>
  )
}
