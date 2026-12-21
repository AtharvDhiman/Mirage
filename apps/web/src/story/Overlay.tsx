import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import type { State } from './renderer'
import { gsap } from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import {
  flash,
  harbor,
  returns,
  firstLoss,
  report,
  followerCount,
  crossing,
  atHundred,
} from './benchmark'
import { money } from '../shared'
import { arenaPath } from '../state'
import { DemoButton } from './DemoButton'
import './overlay.css'

gsap.registerPlugin(CustomEase)
const rise = CustomEase.create('mirageText', 'M0,0 C0.32,0.02 0,1 1,1')
const expo = gsap.parseEase('expo.out')
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const stops = [0, 1, 2, 3] as const
type Stop = (typeof stops)[number]
const labels = {
  0: 'The signal',
  1: 'Order book',
  2: 'Crossover',
  3: 'The crowd',
}
export type OverlayHandle = {
  setLoad: (fraction: number) => void
  frame: (state: State, lensProgress: number, introSeconds: number) => void
}
type Props = {
  ref: Ref<OverlayHandle>
  onNavigate: (index: Stop) => void
  onMenu: (open: boolean) => void
  still: boolean
}

// Each row specifies the camera, marker, fade in, fade out and hold in path units.
const cues = {
  landing: [0, 0, 0.1, 0.25, 0],
  baseline: [0, 0.3686, 0.15, 0.15, 0],
  depth: [1, 0.0818, 0.061, 0.13, 0.23],
  offers: [1, 0.59, 0.14, 0.1, 0.12],
  crossover: [2, 0.261, 0.19, 0.25, 0.17],
  rank: [2, 0.789, 0.15, 0.058, 0.066],
  crowd: [3, 0.61, 0.17, 0.07, 0.15],
  close: [3, 0.9287, 0.05, 0.01, 1],
} as const
type Cue = keyof typeof cues

function buildCue(block: HTMLElement, cue: Cue) {
  const tl = gsap.timeline({ paused: true })
  const inner = block.querySelector<HTMLElement>('.ms-inner')!
  const [section, marker, enter, exit, hold] = cues[cue]
  const lift = (selector: string, delay: number) => {
    const lines = inner.querySelectorAll(selector)
    if (!lines.length) return
    tl.fromTo(
      lines,
      { y: 30, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, stagger: 0.1, duration: 1, ease: rise },
      delay,
    )
  }
  if (cue === 'landing' || cue === 'baseline') {
    tl.fromTo(inner, { scale: 0.8 }, { scale: 1.1, duration: 1, ease: 'none' }, 0)
      .fromTo(inner, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.333, ease: 'none' }, 0)
      .to(inner, { autoAlpha: 0, duration: 0.333, ease: 'none' }, 0.666)
  } else {
    tl.fromTo(inner, { '--veil': 0 }, { '--veil': 1, duration: 1, ease: rise }, 0)
    lift('h2 span', 0)
    lift('.ms-subtitle', 0.6)
    lift('p', cue === 'depth' ? 0.7 : 0.2)
    const actions = inner.querySelector('.ms-actions')
    if (actions)
      tl.fromTo(
        actions,
        { autoAlpha: 0 },
        { autoAlpha: 1, duration: 0.2 },
        cue === 'depth' ? 0.8 : 0.4,
      )
    const half = tl.duration()
    tl.addLabel('half', half)
    if (cue === 'crossover') tl.to(inner, { yPercent: -100, duration: half, ease: 'sine.in' }, half)
    else tl.to(inner, { autoAlpha: 0, duration: half, ease: 'none' }, half)
  }
  let previous = -1
  return {
    timeline: tl,
    update(paths: number[], t: number, still: boolean) {
      const cam = paths[section]
      let f = (clamp((cam - marker + enter) / enter) + clamp((cam - marker - hold) / exit)) / 2
      if (cue === 'landing' && t < 3) {
        const intro = expo(clamp((t - 0.5) / 2.5)) / 2
        f = t < 2 ? intro : intro + f - 0.5
      }
      if (f === previous) return f
      previous = f
      const showing = f > 0 && f < (still ? (cue === 'crossover' ? 0.71 : 0.95) : 1)
      const interactive = showing && (still || (f > 0.24 && f < 0.95))
      if (!interactive && block.contains(document.activeElement)) {
        block
          .closest('.ms-overlay')
          ?.querySelector<HTMLElement>('.ms-burger')
          ?.focus({ preventScroll: true })
      }
      if (block.inert === interactive) block.inert = !interactive
      if (showing !== (block.style.opacity === '1')) {
        block.style.visibility = showing ? 'visible' : 'hidden'
        block.style.opacity = showing ? '1' : '0'
      }
      tl.progress(still && showing ? 0.5 : f, true)
      return f
    },
  }
}

function motion(root: HTMLDivElement, still: boolean) {
  const get = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!
  const loader = get<HTMLButtonElement>('.ms-loader')
  const ring = get('.ms-load-ring')
  const arc = get<SVGCircleElement>('.ms-load-arc')
  const value = get('.ms-load-value')
  const contents = get('.ms-contents')
  const readout = get<HTMLAnchorElement>('.ms-readout')
  const count = get('.ms-readout strong')
  const flashTotal = get('.ms-flash b'),
    harborTotal = get('.ms-harbor b')
  const nav = Array.from(root.querySelectorAll('.ms-nav button'))
  let lastCount = 0,
    lastChapter = -1
  const prompt = get('.ms-prompt')
  const anchor = get('.ms-lens-anchor')
  const lens = get('.ms-lens')
  const layers = Array.from(root.querySelectorAll<HTMLElement>('.ms-layer'))
  const ranges = [0.6, 0.82, 1, 0.99]
  const loading = gsap
    .timeline({ paused: true, defaults: { ease: 'power3.inOut' } })
    .fromTo(ring, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.8 }, 0)
    .fromTo(ring, { scale: 1 }, { scale: 0.98, duration: 0.9 }, 0)
    .fromTo(loader, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.75 }, 0.2)
  const glass = gsap
    .timeline({ paused: true })
    .fromTo(lens, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.1 }, 0)
    .fromTo(
      get('.ms-crosshair'),
      { scale: 0, svgOrigin: '150 150' },
      { scale: 1, duration: 0.3 },
      0,
    )
    .fromTo(
      get('.ms-ring-one'),
      { rotation: 33, scale: 0, svgOrigin: '150 150' },
      { rotation: 0, scale: 1, duration: 0.35 },
      0,
    )
    .fromTo(
      get('.ms-ring-two'),
      { rotation: -33, scale: 0, svgOrigin: '150 150' },
      { rotation: 0, scale: 1, duration: 0.35 },
      0.05,
    )
    .fromTo(get('.ms-lens-label'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.1 }, 0.2)
    .to(get('.ms-lens-label'), { autoAlpha: 0, duration: 0.05 }, 0.5)
    .to(lens, { autoAlpha: 0, duration: 0.1 }, 0.5)
    .fromTo(lens, { scale: 1 }, { scale: 2, duration: 0.15, ease: 'sine.in' }, 0.5)

  // Cue transforms use relative positions or constant pixel offsets. Reusing
  // them avoids reverting and rebuilding eight timelines on toolbar movement.
  const blocks = (Object.keys(cues) as Cue[]).map((cue) =>
    buildCue(get('[data-story-block="' + cue + '"]'), cue),
  )
  let ox = 0.5,
    oy = 0.5
  let dirty = true,
    alive = true
  const previousPaths = [-1, -1, -1, -1]
  let previousLens = -1,
    previousIntro = -1
  let previousPrompt = -1,
    previousPercent = -1
  const resize = () => {
    dirty = true
  }
  function measure(width: number, height: number) {
    const box = anchor.getBoundingClientRect()
    ox = box.x / width
    oy = 1 - box.y / height
    dirty = false
  }
  contents.inert = true
  window.addEventListener('resize', resize)
  document.fonts.ready.then(() => {
    if (alive) resize()
  })
  document.fonts.addEventListener('loadingdone', resize)

  return {
    setLoad(fraction: number) {
      const f = clamp(fraction)
      arc.style.strokeDashoffset = String(301.6 * (1 - f))
      const percent = Math.round(f * 100)
      if (percent === previousPercent) return
      previousPercent = percent
      value.textContent = percent + '%'
      ring.setAttribute('aria-valuenow', String(percent))
    },
    frame({ paths, origin, width, height }: State, lensProgress: number, introSeconds: number) {
      if (
        !dirty &&
        previousIntro === introSeconds &&
        previousLens === lensProgress &&
        previousPaths.every((v, i) => v === paths[i])
      )
        return
      if (dirty) measure(width, height)
      previousIntro = introSeconds
      previousLens = lensProgress
      for (let i = 0; i < paths.length; i++) previousPaths[i] = paths[i]
      origin.set(ox, oy)
      const t = still && introSeconds >= 0 ? 5 : introSeconds
      loading.time(Math.max(0, t + 0.2), true)
      const blocked = t < 0.5
      if (blocked !== contents.inert) {
        const restore = document.activeElement === loader
        contents.inert = blocked
        loader.inert = !blocked
        loader.style.pointerEvents = blocked ? 'auto' : 'none'
        if (restore && !blocked) get('.ms-burger').focus({ preventScroll: true })
      }
      for (const [i, layer] of layers.entries()) {
        const progress = paths[i] / ranges[i]
        const visible = (i === 0 || progress >= 0.001) && (i === 3 || progress < 0.999)
        if (layer.inert === visible) {
          layer.inert = !visible
          layer.style.opacity = visible ? '1' : '0'
        }
      }
      const n = followerCount(paths)
      if (n !== lastCount) {
        const item = returns[n - 1]
        const group = n + (n === 1 ? ' follower' : ' followers')
        count.textContent = group + ' · Group net'
        flashTotal.textContent = item.flash
        harborTotal.textContent = item.harbor
        readout.href = item.url
        readout.setAttribute(
          'aria-label',
          'Compare ' + group + '. Flash ' + item.flash + ', Harbor ' + item.harbor,
        )
        lastCount = n
      }
      const section = paths[3] > 0.16 ? 3 : paths[2] > 0.045 ? 2 : paths[1] > 0.035 ? 1 : 0
      if (section !== lastChapter) {
        nav.forEach((el, i) => {
          if (i === section) el.setAttribute('aria-current', 'step')
          else el.removeAttribute('aria-current')
        })
        lastChapter = section
      }
      let hero = 0
      for (const [i, block] of blocks.entries()) {
        const f = block.update(paths, t, still)
        if (!i) hero = f
      }
      const reveal = expo(clamp((t - 3) / 1.5))
      const promptAlpha = reveal * (1 - clamp((hero - 0.666) / 0.3))
      if (promptAlpha !== previousPrompt) {
        previousPrompt = promptAlpha
        prompt.style.opacity = String(promptAlpha)
        prompt.style.visibility = promptAlpha > 0 ? 'visible' : 'hidden'
        prompt.style.transform = 'translateY(' + (1 - reveal) * 4 + 'rem)'
      }
      const p = clamp(lensProgress)
      glass.time(still ? (p > 0 && p <= 0.55 ? 0.4 : 0) : p, true)
    },
    destroy() {
      alive = false
      window.removeEventListener('resize', resize)
      document.fonts.removeEventListener('loadingdone', resize)
      blocks.forEach(({ timeline }) => timeline.revert())
      loading.revert()
      glass.revert()
    },
  }
}

function wind() {
  const context = new AudioContext()
  const buffer = context.createBuffer(1, 8 * context.sampleRate, context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  // Pre-roll the loop tail through the integrator to keep the seam continuous.
  let brown = 0
  for (let i = -1200; i < samples.length; i++) {
    const white = samples[i < 0 ? samples.length + i : i]
    brown = (brown + 0.02 * white) / 1.02
    if (i >= 0) samples[i] = 3.5 * brown
  }
  const stream = context.createBufferSource()
  stream.buffer = buffer
  stream.loop = true
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 600
  const lfo = context.createOscillator()
  lfo.frequency.value = 0.07
  const drift = context.createGain()
  drift.gain.value = 260
  lfo.connect(drift).connect(filter.frequency)
  const volume = context.createGain()
  volume.gain.value = 0
  stream.connect(filter).connect(volume).connect(context.destination)
  lfo.start()
  stream.start()
  let suspend: number | undefined
  return {
    async play(on: boolean) {
      window.clearTimeout(suspend)
      const now = context.currentTime
      const level = volume.gain.value
      volume.gain.cancelScheduledValues(now)
      volume.gain.setValueAtTime(level, now)
      volume.gain.linearRampToValueAtTime(on ? 0.5 : 0, now + 0.8)
      if (on) await context.resume()
      else suspend = window.setTimeout(() => void context.suspend().catch(() => {}), 850)
    },
    dispose() {
      window.clearTimeout(suspend)
      void context.close().catch(() => {})
    },
  }
}

function Magnifier() {
  return (
    <div className="ms-lens-anchor" aria-hidden="true">
      <div className="ms-lens">
        <svg viewBox="0 0 300 300" fill="none" stroke="currentColor">
          <path className="ms-crosshair" d="M118 150h14m36 0h14M150 118v14m0 36v14" />
          <circle className="ms-ring-one" cx="150" cy="150" r="149" strokeDasharray="460 20 2 20" />
          <circle
            className="ms-ring-two"
            cx="150"
            cy="150"
            r="138"
            strokeDasharray="2 6"
            strokeWidth=".7"
            opacity=".6"
          />
        </svg>
        <div className="ms-lens-label">
          Rank 09<span>Flash</span>
        </div>
      </div>
    </div>
  )
}

export function Overlay({ ref, onNavigate, onMenu, still }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const animator = useRef<ReturnType<typeof motion> | null>(null)
  const sound = useRef<ReturnType<typeof wind> | null>(null)
  const menu = useRef<HTMLDialogElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const driver = motion(root.current!, still)
    animator.current = driver
    return () => {
      driver.destroy()
      animator.current = null
    }
  }, [still])
  useImperativeHandle(
    ref,
    () => ({
      setLoad: (fraction) => animator.current?.setLoad(fraction),
      frame: (...args) => animator.current?.frame(...args),
    }),
    [],
  )
  useLayoutEffect(
    () => () => {
      sound.current?.dispose()
      sound.current = null
    },
    [],
  )

  async function toggleAudio(on: boolean) {
    setFailed(false)
    setEnabled(on)
    try {
      sound.current ??= wind()
      await sound.current.play(on)
    } catch {
      sound.current?.dispose()
      sound.current = null
      setEnabled(false)
      setFailed(true)
    }
  }
  function toggleMenu(show: boolean) {
    setOpen(show)
    onMenu(show)
    if (show) menu.current?.showModal()
    else {
      menu.current?.close()
      menuButton.current?.focus({ preventScroll: true })
    }
  }
  function jump(i: Stop) {
    if (open) toggleMenu(false)
    onNavigate(i)
  }
  const arena = arenaPath()
  const links = stops.map((i) => (
    <button key={i} type="button" onClick={() => jump(i)}>
      {labels[i]}
    </button>
  ))
  return (
    <div className="ms-overlay" ref={root} data-still={still}>
      <button
        type="button"
        className="ms-loader"
        onClick={() => toggleAudio(true)}
        aria-label={enabled ? 'Ambient sound enabled' : 'Click anywhere to enable audio'}
      >
        <span className="ms-load-ring" role="progressbar" aria-label="Loading" aria-valuenow={0}>
          <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true">
            <circle cx="50" cy="50" r="48" opacity=".18" />
            <circle
              className="ms-load-arc"
              cx="50"
              cy="50"
              r="48"
              strokeDasharray="301.6"
              strokeDashoffset="301.6"
            />
          </svg>
          <span className="ms-load-value">0%</span>
        </span>
        <span className="ms-load-note">
          {enabled ? 'Ambient sound enabled' : 'Click anywhere to enable audio'}
        </span>
      </button>

      <div className="ms-contents">
        <header className="ms-header">
          <button
            className="ms-logo"
            aria-label="Mirage home"
            type="button"
            onClick={() => jump(0)}
          >
            <img src="./mirage.svg" alt="" />
            <span>Mirage</span>
          </button>
          <div className="ms-rule" />
          <nav className="ms-nav" aria-label="Mirage chapters">
            {links}
          </nav>
          <div className="ms-labs">
            <a className="ms-mirage" href="#/compare" aria-label="Open app">
              Open app ↗
            </a>
            <a
              className="ms-open-lens"
              href="#/lens"
              aria-label="Analyse screenshot with Mirage Lens"
            >
              <span>Analyse screenshot</span>
              <span>Lens ↗</span>
            </a>
          </div>
          <button
            ref={menuButton}
            type="button"
            className="ms-round ms-burger"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => toggleMenu(true)}
          >
            <span />
            <span />
            <span />
          </button>
          <button
            type="button"
            className="ms-round ms-audio"
            aria-pressed={enabled}
            aria-label={enabled ? 'Mute sound' : 'Enable sound'}
            onClick={() => toggleAudio(!enabled)}
          >
            <span />
            <span />
            <span />
            <span />
          </button>
          {failed && (
            <div className="ms-error" role="status">
              Audio unavailable
            </div>
          )}
        </header>

        <div className="ms-prompt" aria-hidden="true">
          Scroll to explore
          <span />
        </div>

        <div className="ms-layer">
          <div data-story-block="landing">
            <div className="ms-inner">
              <div className="ms-kicker">Synthetic market replay</div>
              <h1>
                One signal.
                <br />
                Who gets filled?
              </h1>
              <div className="ms-actions">
                <a className="ms-primary" href="#/lens">
                  Analyse screenshot <span aria-hidden="true">↗</span>
                </a>
                {arena && (
                  <a className="ms-play" href={arena}>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M3 2.5a1 1 0 0 1 1.5-.87l10 5.5a1 1 0 0 1 0 1.74l-10 5.5A1 1 0 0 1 3 13.5Z" />
                    </svg>
                    Play Arena
                  </a>
                )}
              </div>
              {location.protocol !== 'file:' && (
                <DemoButton
                  onOpenChange={(playing) => {
                    onMenu(playing)
                    if (enabled) void sound.current?.play(!playing).catch(() => setEnabled(false))
                  }}
                />
              )}
            </div>
          </div>
          <div data-story-block="baseline">
            <div className="ms-inner">
              <h2>
                Flash earns {money(flash.at(1).net)} for one follower. Harbor earns{' '}
                {money(harbor.at(1).net)}. What happens when a hundred people copy the trade?
              </h2>
            </div>
          </div>
        </div>
        <div className="ms-layer">
          <div data-story-block="depth">
            <div className="ms-inner">
              <h2>
                <span>One book </span>
                <span>per signal.</span>
              </h2>
              <div className="ms-subtitle">Drag to rotate the price levels</div>
              <p>
                Each follower tries to buy one unit. Every fill uses liquidity that the next
                follower can no longer buy.
              </p>
              <div className="ms-actions">
                <button type="button" onClick={() => jump(2)}>
                  See the crossover
                </button>
              </div>
            </div>
          </div>
          <div data-story-block="offers">
            <div className="ms-inner">
              <h2>
                <span>Only eight </span>
                <span>at $100.</span>
              </h2>
              <p>
                Flash runs out of $100 offers after eight fills. The next twelve cost $101 each.
                Harbor has sixty units at the first price.
              </p>
            </div>
          </div>
        </div>
        <div className="ms-layer">
          <div data-story-block="crossover">
            <div className="ms-inner">
              <h2>
                <span>At {crossing} followers, </span>
                <span>Harbor takes the lead.</span>
              </h2>
              <div className="ms-subtitle">
                Group net at {crossing} &nbsp; · &nbsp; Flash {returns[crossing - 1].flash} &nbsp; /
                &nbsp; Harbor {returns[crossing - 1].harbor}
              </div>
            </div>
          </div>
          <div data-story-block="rank">
            <div className="ms-inner">
              <h2>
                <span>The ninth </span>
                <span>follower.</span>
              </h2>
              <p>
                Flash buys at {money(firstLoss.entry!.gross)} and sells at{' '}
                {money(firstLoss.exit!.gross)}. The first eight followers made a profit. The ninth
                loses {money(-firstLoss.net!)}.
              </p>
              <div className="ms-actions">
                <a href={report(firstLoss.rank)}>Replay rank 9 ↗</a>
              </div>
            </div>
          </div>
          <Magnifier />
        </div>
        <div className="ms-layer">
          <div data-story-block="crowd">
            <div className="ms-inner">
              <h2>
                <span>100 followers. </span>
                <span>{atHundred.filled} Flash fills.</span>
              </h2>
              <p>
                The $101 cap blocks {atHundred.miss} orders. Flash loses {money(-atHundred.net)} in
                total. Harbor fills {harbor.at(100).filled} orders and earns{' '}
                {money(harbor.at(100).net)}.
              </p>
              <div className="ms-actions">
                <a href={report(100)}>Compare all 100 ↗</a>
              </div>
            </div>
          </div>
          <div data-story-block="close">
            <div className="ms-inner">
              <h2>
                <span>How far does </span>
                <span>your signal go?</span>
              </h2>
              <div className="ms-actions">
                <a className="ms-primary" href={report(100)}>
                  Open replay ↗
                </a>
                <a href="#/run-lab">Run lab</a>
                <a href="#/casebook/07">Casebook</a>
              </div>
            </div>
          </div>
        </div>
        <a href={report(1)} className="ms-readout" aria-label="Compare current follower count">
          <strong>1 follower</strong>
          <span className="ms-flash">
            Flash <b>{returns[0].flash}</b>
          </span>
          <span className="ms-harbor">
            Harbor <b>{returns[0].harbor}</b>
          </span>
        </a>
      </div>
      <dialog
        ref={menu}
        className="ms-menu"
        aria-label="Mirage menu"
        data-lenis-prevent=""
        onCancel={(e) => {
          e.preventDefault()
          toggleMenu(false)
        }}
        onClick={(e) => {
          if (e.target === menu.current) toggleMenu(false)
        }}
      >
        <button
          type="button"
          className="ms-round ms-close"
          aria-label="Close menu"
          onClick={() => toggleMenu(false)}
        >
          ✕
        </button>
        <div className="ms-directory">
          <nav aria-label="Mirage chapters" className="ms-chapters">
            <span className="ms-category">Story</span>
            {links}
          </nav>
          <div className="ms-destinations">
            <nav aria-label="Mirage tools">
              <span className="ms-category">Explore</span>
              <div className="ms-menu-routes">
                {['Lens', 'Compare', 'Casebook', 'Run lab', 'Evidence', 'History', 'Method'].map(
                  (name) => (
                    <a
                      key={name}
                      href={
                        name === 'Casebook'
                          ? '#/casebook/07'
                          : '#/' + name.toLowerCase().replace(' ', '-')
                      }
                      onClick={() => toggleMenu(false)}
                    >
                      {name}
                    </a>
                  ),
                )}
              </div>
            </nav>
            {arena && (
              <nav className="ms-arena" aria-label="Mirage Arena">
                <span className="ms-category">Play</span>
                <a className="ms-arena-title" href={arena}>
                  Mirage Arena <span aria-hidden="true">↗</span>
                </a>
                <p>Race for the last $100 unit. Practice without a wallet or play on Devnet.</p>
                <div className="ms-menu-routes">
                  <a href={arena + '#/arena/practice'}>Practice</a>
                  <a href={arena + '#/arena/create'}>Create room</a>
                  <a href={arena + '#/arena/join'}>Join or watch</a>
                  <a href={arena + '#/arena/standings'}>Standings</a>
                </div>
              </nav>
            )}
          </div>
        </div>
      </dialog>
    </div>
  )
}
