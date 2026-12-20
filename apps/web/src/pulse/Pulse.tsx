import { useRef, useState, useEffect, useLayoutEffect } from 'react'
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

type State = 'ready' | 'waiting' | 'playing' | 'lost' | 'done' | 'stopped' | 'cancelled'
const local = location.origin === 'http://127.0.0.1:4179'
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const money = (v: number) => (v < 0 ? '−' : v > 0 ? '+' : '') + '$' + Math.abs(v).toFixed(2)
const preview = round(8)
const options = new URLSearchParams(location.search)
const teach = options.get('learn') === '1'
const ttl = 3000
const sessionLimit = 90_000
const limitMessage = 'The camera session reached its time limit.'

function SessionTime({ start }: { start: number }) {
  const elapsed = () => Math.min(90, Math.floor((performance.now() - start) / 1000))
  const [seconds, setSeconds] = useState(elapsed)
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(elapsed()), 1000)
    return () => window.clearInterval(timer)
  }, [start])
  return (
    <div className="pulse-time" role="timer">
      <span>Session time</span>
      <span>{seconds}s / 90s</span>
      <div className="pulse-line">
        <div style={{ transform: 'scaleX(' + seconds / 90 + ')' }} />
      </div>
    </div>
  )
}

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
  const [number, setNumber] = useState(preview.first - 1)
  const [lesson, setLesson] = useState(teach ? 1 : 0)
  const [guess, call] = useState<number | null>(null)
  const [live, setLive] = useState(local && !teach && options.get('mode') === 'live')
  const [bpm, showRate] = useState<number | null>(null)
  const [message, notify] = useState('')
  const [reason, setReason] = useState('')
  const [started, setStarted] = useState(0)
  const previous = useRef<number | null>(null)
  const [consent, agree] = useState(false)
  const [quiet, silence] = useState(reduced.matches)
  const [speed, setSpeed] = useState(72)
  const [rounds, setRounds] = useState(0)
  const [hits, setHits] = useState(0)
  const phase = useRef(0)
  const pressedAt = useRef<number | null>(null)
  const release = useRef<(() => void) | null>(null)
  const finish = useRef<((n: number | null) => void) | null>(null)
  const running = stage === 'playing'
  const engaged = running || stage === 'lost' || stage === 'waiting'
  const action = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLElement>(null)
  const reveal = () => root.current?.scrollIntoView({ block: 'start', behavior: 'instant' })

  useLayoutEffect(() => {
    const change = () => silence(reduced.matches)
    const end = () => {
      if (!release.current) return
      stop('The page was hidden. Keep this tab visible throughout the next round.', true)
    }
    const leave = () => {
      // The router can defer unmount until the view transition starts.
      if (location.hash !== '#/pulse' && release.current) stop('You left the round.', true)
    }
    const hide = () => {
      if (document.hidden) end()
    }
    window.addEventListener('pagehide', end)
    window.addEventListener('hashchange', leave)
    document.addEventListener('visibilitychange', hide)
    reduced.addEventListener('change', change)
    return () => {
      window.removeEventListener('pagehide', end)
      window.removeEventListener('hashchange', leave)
      document.removeEventListener('visibilitychange', hide)
      reduced.removeEventListener('change', change)
      release.current?.()
    }
  }, [])
  useLayoutEffect(() => {
    if (!running) return
    const press = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.defaultPrevented ||
        (e.target !== document.body && e.target !== action.current)
      )
        return
      e.preventDefault()
      finish.current?.(number)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [running, number])
  function stop(text: string, cancelled = false) {
    release.current?.()
    showRate(null)
    agree(false)
    if (cancelled) notify('')
    setStage(cancelled ? 'cancelled' : 'stopped')
    setReason(text)
    if (location.hash === '#/pulse') requestAnimationFrame(reveal)
  }
  function start() {
    if (
      release.current ||
      document.hidden ||
      location.hash !== '#/pulse' ||
      (live && (!local || !consent))
    )
      return
    const last = previous.current
    const pick = 5 + Math.floor(Math.random() * (last === null ? 8 : 7))
    const challenge = round(last !== null && pick >= last ? pick + 1 : pick)
    setGame(challenge)
    call(null)
    setNumber(live ? 0 : 1)
    setReason('')
    notify('')
    agree(false)
    let socket: WebSocket | undefined,
      frame = 0,
      expiry = 0,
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
      pressedAt.current = null
      window.clearTimeout(expiry)
      cancelAnimationFrame(frame)
      if (socket) {
        socket.onopen = socket.onclose = socket.onmessage = socket.onerror = null
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'stop' }))
        socket.close()
      }
      rate = 0
      release.current = finish.current = null
    }
    function pauseIfStale(now: number) {
      if (!live || now - seen <= ttl) return false
      paused = true
      pressedAt.current = null
      cancelAnimationFrame(frame)
      setStage('lost')
      showRate(null)
      return true
    }
    release.current = close
    finish.current = (n) => {
      if (paused || closed || pauseIfStale(performance.now())) return
      close()
      showRate(null)
      call(n)
      setStage('done')
      setNumber(challenge.first)
      setRounds((v) => v + 1)
      if (n === challenge.first) setHits((v) => v + 1)
    }
    const resume = () => {
      previous.current = challenge.cheap
      setNumber(current)
      prev = performance.now()
      paused = false
      setStage('playing')
      notify('')
      frame = requestAnimationFrame(tick)
      requestAnimationFrame(() => {
        if (!closed) {
          reveal()
          action.current?.focus({ preventScroll: true })
        }
      })
    }
    function tick(now: number) {
      if (closed || pauseIfStale(now)) return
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
    reveal()
    if (!live) {
      showRate(rate)
      resume()
      return
    }
    setStage('waiting')
    const startTime = performance.now()
    setStarted(startTime)
    // The local bridge owns camera shutdown. Independently retire the UI
    // if the connection stalls without sending a close or stopped event.
    expiry = window.setTimeout(() => stop(limitMessage), sessionLimit)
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
          notify(msg.message)
          return
        }
        if (msg?.type === 'error')
          return stop(typeof msg.message === 'string' ? msg.message : 'Sensor error. Try again.')
        if (msg?.type === 'stopped')
          return stop(
            performance.now() - startTime >= 88_000
              ? limitMessage
              : 'The local camera session ended.',
          )
        if (
          msg?.type !== 'pulse' ||
          msg.stable === false ||
          !Number.isFinite(msg.bpm) ||
          msg.bpm <= 0 ||
          !Number.isFinite(msg.confidence) ||
          msg.confidence < 70 ||
          msg.confidence > 100
        )
          return
        seen = performance.now()
        notify('')
        rate = msg.bpm
        showRate(Math.round(rate))
        if (paused) resume()
      }
      ws.onclose = ws.onerror = () =>
        stop('Local sensor disconnected. Reopen the Windows launcher to reconnect.')
    } catch {
      stop('Start the local SmartSpectra server first.')
    }
  }
  const done = stage === 'done'
  const stopped = stage === 'stopped' || stage === 'cancelled'
  const multipleFaces = stopped && reason.startsWith('More than one face detected.')
  const waiting = stage === 'waiting' || stage === 'lost'
  const showSignal = !lesson && (stopped || waiting || (live && stage === 'ready'))
  const switchMode = (want: boolean) => {
    if (engaged) return
    setLesson(0)
    setLive(want)
    agree(false)
    notify('')
    setStage('ready')
    setNumber(preview.first - 1)
    setGame(preview)
    if (lesson || done || stopped) requestAnimationFrame(reveal)
  }
  const explain = () => {
    if (engaged) return
    setGame(preview)
    setNumber(preview.first - 1)
    setLesson(1)
    agree(false)
    notify('')
    requestAnimationFrame(reveal)
  }
  const filled = number / LIMIT
  const gap = game.harbor[number] - game.flash[number]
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
              Tap once when blue Harbor first earns more than orange Flash. Each tick adds one
              follower.
              {!engaged && !done && !lesson && (
                <button className="pulse-learn" onClick={explain}>
                  How to play
                </button>
              )}
            </p>
          </div>
          <div className="pulse-layout">
            {showSignal ? (
              <div className="pulse-board pulse-signal" data-scanning={waiting && !quiet}>
                <div className="pulse-scanner" aria-hidden="true">
                  {stopped ? <CircleStop /> : <Camera />}
                </div>
                <div role="status">
                  <span className="pulse-kicker">
                    {stopped
                      ? 'Session ended · No score'
                      : waiting
                        ? 'SmartSpectra · Live setup'
                        : 'Camera off'}
                  </span>
                  <h2>
                    {stopped
                      ? multipleFaces
                        ? 'More than one face detected'
                        : live && !number && stage !== 'cancelled'
                          ? 'No stable pulse received'
                          : 'Round ended early'
                      : stage === 'lost'
                        ? 'Clock paused'
                        : waiting
                          ? 'Finding a pulse…'
                          : local
                            ? 'Get ready for live play'
                            : 'Local camera required'}
                  </h2>
                  {stopped && (
                    <p>{multipleFaces ? reason.slice(reason.indexOf('. ') + 2) : reason}</p>
                  )}
                  {message && !multipleFaces && message !== reason && (
                    <p>
                      {stopped && <b>Last update · </b>}
                      {stopped ? message.split(/(?<=\.) /, 1)[0] : message}
                    </p>
                  )}
                </div>
                {waiting && <SessionTime start={started} />}
                <p className="pulse-guidance">
                  {stopped
                    ? live
                      ? 'You can play Practice without a camera or credits.'
                      : 'Start practice again when you’re ready.'
                    : stage === 'lost'
                      ? 'Paused at follower ' +
                        number +
                        '. The game resumes automatically when the signal stabilizes.'
                      : waiting
                        ? 'Keep your face centered in even light. The game starts only with a stable pulse estimate.'
                        : local
                          ? 'Frame your whole face and shoulders in even light. The Windows launcher has a camera check. Close other camera apps and keep this tab visible.'
                          : 'Use the local setup to play to your pulse, or try Practice here.'}
                </p>
                {stopped && live && (
                  <button className="pulse-stop" onClick={() => switchMode(false)}>
                    Try practice instead <Play size={14} />
                  </button>
                )}
              </div>
            ) : (
              <div className="pulse-board">
                <div className="pulse-stats">
                  <div>
                    Flash <strong>{money(game.flash[number])}</strong>
                  </div>
                  <div>
                    {engaged || lesson ? 'Followers' : done ? 'First lead' : 'Example'}{' '}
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
                  <span>
                    {done
                      ? (guess === null ? 'No call' : 'Your call ' + guess) +
                        ' · Flip ' +
                        game.first
                      : 'Group net · simulated USD'}
                  </span>
                  <span>20</span>
                </div>
              </div>
            )}
            <div className="pulse-deck" data-setup={live && !lesson && !engaged && !done}>
              {lesson ? (
                <div className="pulse-live pulse-lesson">
                  <span className="pulse-kicker">Walkthrough · {lesson} of 3 · No camera</span>
                  <div role="status">
                    {lesson === 1 ? (
                      <>
                        <h2>Wait. Flash leads.</h2>
                        <p>
                          At 11 followers, Flash has $2.50 and Harbor has $2.20. Wait while orange
                          is ahead or the two are tied.
                        </p>
                      </>
                    ) : lesson === 2 ? (
                      <>
                        <h2>Now tap!</h2>
                        <p>
                          Blue Harbor just reached $2.40. Orange Flash fell to $2.00. This is the
                          first blue lead.
                        </p>
                      </>
                    ) : (
                      <>
                        <h2>You caught the flip.</h2>
                        <p>
                          It happened at 12 here. The crossing changes each round. Watch the
                          amounts, then tap once. Practice lets you choose the speed.
                        </p>
                      </>
                    )}
                  </div>
                  <button
                    className="pulse-go"
                    onClick={() => {
                      if (lesson === 3) return switchMode(false)
                      setNumber(preview.first)
                      setLesson(lesson + 1)
                    }}
                  >
                    {lesson === 1
                      ? 'Add one follower'
                      : lesson === 2
                        ? 'Call the flip'
                        : 'Try practice'}
                    <ArrowUpRight size={17} />
                  </button>
                  <button className="pulse-stop" onClick={() => switchMode(live)}>
                    Back to {live ? 'Live pulse' : 'Practice'}
                  </button>
                </div>
              ) : engaged || done ? (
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
                        {guess !== null ? 'You called ' + guess + '. ' : ''}
                        Harbor took the lead at {game.first}. Flash ran out of its cheaper offers
                        after {game.cheap} fills.
                      </p>
                      <p>
                        At the flip, Harbor had {money(game.harbor[game.first])} against Flash’s{' '}
                        {money(game.flash[game.first])}.
                      </p>
                    </div>
                  ) : (
                    <>
                      {waiting && (
                        <div>
                          <h2>{stage === 'lost' ? 'Hold your tap' : 'Watch for blue'}</h2>
                          <p>
                            Keep this tab visible. When the graph moves, wait while orange Flash
                            leads or the totals are tied.
                          </p>
                          <p>
                            As soon as blue Harbor earns more, tap the button once or press Space.
                            Your pulse sets the pace.
                          </p>
                        </div>
                      )}
                      {running && (
                        <>
                          <h2>{bpm + ' ' + (live ? 'BPM' : 'ticks/min')}</h2>
                          <p className="pulse-lead" aria-live="polite">
                            {gap > 0 ? (
                              <strong>Blue Harbor leads.</strong>
                            ) : gap < 0 ? (
                              <span>Orange Flash leads.</span>
                            ) : (
                              'Tied. Wait for blue.'
                            )}
                          </p>
                          <button
                            key="call"
                            className="pulse-go"
                            ref={action}
                            onPointerDown={(event) => {
                              // A tap can span a tick. Score what was on screen
                              // at contact, but allow a drag away to cancel it.
                              if (event.isPrimary && event.button === 0) pressedAt.current = number
                            }}
                            onPointerCancel={() => {
                              pressedAt.current = null
                            }}
                            onClick={(event) =>
                              finish.current?.(
                                event.detail ? (pressedAt.current ?? number) : number,
                              )
                            }
                          >
                            Call the flip <span>Space</span>
                          </button>
                        </>
                      )}
                      <button
                        className="pulse-stop"
                        onClick={() =>
                          stop(
                            live ? 'You stopped the camera session.' : 'You ended practice.',
                            true,
                          )
                        }
                      >
                        <CircleStop size={17} />
                        {live ? 'Stop camera' : 'End practice'}
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="pulse-toggle" role="group" aria-label="Game clock">
                    <button aria-pressed={!live} onClick={() => live && switchMode(false)}>
                      <Play size={14} />
                      Practice
                    </button>
                    <button aria-pressed={live} onClick={() => !live && switchMode(true)}>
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
                          On Windows, OpenCV or SmartSpectra opens the camera locally. Your pulse
                          rate sets the pace. The clock pauses after three seconds without a
                          reliable reading.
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
                  {rounds && !showSignal
                    ? hits + ' perfect / ' + rounds + (rounds === 1 ? ' round' : ' rounds')
                    : 'One tap per round'}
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
