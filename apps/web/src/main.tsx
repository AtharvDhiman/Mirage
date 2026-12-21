import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUp,
  BookOpen,
  BookMarked,
  FlaskConical,
  ChartSpline,
  History as Clock,
  FileText,
  Link2,
  Check,
  Database,
  RotateCcw,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'
import './motion.css'
import { leader, replay } from '../../../packages/engine/index.ts'
import { sample, type Receipt } from '../../../packages/data/index.ts'
import { switchScene, useNavMarker, usePageMotion } from './navigation'
import { FlowScene, useMotionPreference } from './FlowScene'
import { Compare } from './Compare.tsx'
import { Lab, History, Method } from './Pages.tsx'
import { createRecord, Evidence } from './Evidence.tsx'
import { arenaPath, link, readHash, routes, start, type Go, type View } from './state.ts'
import { safeError, scenarios } from './shared.tsx'

import { Casebook, caseHash, caseAtHash, caseOf } from './Casebook'
import './ledger.css'
import { SceneMotion } from './explore/Explorer'
import { useDepth } from './depth'
import './depth.css'
import { Story } from './story/Story'
import { Lens } from './lens/Lens'
const experience = (): 'Lens' | null => (location.hash === '#/lens' ? 'Lens' : null)

const isStory = () => ['', '#/', '#/mirage', '#/northline'].includes(location.hash)
const arena = arenaPath()

function App() {
  const [extra, setExtra] = useState(experience)
  const [journal, showJournal] = useState(caseAtHash)
  const [story, showStory] = useState(isStory)
  const [v, update] = useState<View>(() => readHash() ?? start)
  // A pasted link or browser history entry can replace a dashboard in place.
  // Discard its old inspector, draft fields and file checks without remounting
  // the shared canvas or resetting panels on ordinary follower slider changes.
  const [visit, resetPanels] = useState(0)
  const dashboard = !extra && !story && journal === null
  const returning = usePageMotion(
    extra ?? (story ? 'Story' : journal !== null ? 'Casebook' : v.page),
  )
  const navRef = useNavMarker(v.page, dashboard)
  const motion = useMotionPreference()
  const depth = useDepth(dashboard ? v.page : null, motion.mode === 'running')
  useEffect(() => {
    const title =
      extra ?? (story ? 'One signal, many followers' : journal !== null ? 'Casebook' : v.page)
    document.title = 'Mirage · ' + title
    if (story && location.hash === '#/northline') history.replaceState(null, '', '#/mirage')
  }, [story, journal, v.page, extra])
  const [notice, noticeSet] = useState(() =>
    readHash() ? '' : 'Invalid or expired link. Showing the original comparison.',
  )
  const [privateRecord, load] = useState<Receipt | null>(null)
  const [shared, share] = useState('')
  const [offline, network] = useState(!navigator.onLine)
  useEffect(() => {
    const nav = () => {
      const landing = isStory(),
        book = caseAtHash(),
        view = readHash()
      switchScene(
        () => {
          setExtra(experience())
          showStory(landing)
          showJournal(book)
          update(view ?? start)
          resetPanels((value) => value + 1)
          load(null)
          noticeSet(view ? '' : 'Invalid or expired link. Showing the original comparison.')
          share('')
        },
        !dashboard || landing || book !== null || experience() !== null,
      )
    }
    const status = () => network(!navigator.onLine)
    window.addEventListener('hashchange', nav)
    window.addEventListener('online', status)
    window.addEventListener('offline', status)
    return () => {
      window.removeEventListener('hashchange', nav)
      window.removeEventListener('online', status)
      window.removeEventListener('offline', status)
    }
  }, [dashboard])
  const go: Go = (patch) => {
    const next = { ...v, ...patch }
    if (next.page !== v.page) {
      history.pushState(null, '', link(next))
    } else history.replaceState(null, '', link(next))
    update(next)
    load(null)
    noticeSet('')
    share('')
  }
  const { scenario, cap, lot, feeBps, n, strategy, page } = v
  const pair = useMemo(() => {
    try {
      return {
        a: replay(sample('Flash', scenario, { cap, lot, feeBps })),
        b: replay(sample('Harbor', scenario, { cap, lot, feeBps })),
      }
    } catch (err) {
      return { error: safeError(err) }
    }
  }, [scenario, cap, lot, feeBps])
  const configChanged =
    scenario !== 'crossing' || cap !== start.cap || lot !== start.lot || !!feeBps
  const mode = privateRecord
    ? 'Imported file'
    : pair.error && page === 'Compare'
      ? 'Incomplete observation'
      : 'Synthetic replay'
  const icons = [ChartSpline, FlaskConical, FileText, Clock, BookOpen]
  const current = strategy === 'Flash' ? pair.a : pair.b
  const record = useMemo(
    () =>
      page === 'Evidence' && current ? (privateRecord ?? createRecord(current.signal, n)) : null,
    [page, current, privateRecord, n],
  )
  const copy = async () => {
    if (location.protocol === 'file:') {
      share(link(v))
      return
    }
    const url = location.origin + location.pathname + link(v)
    try {
      await navigator.clipboard.writeText(url)
      share('Link copied')
      setTimeout(() => share(''), 2600)
    } catch {
      share(url)
    }
  }
  if (extra === 'Lens') return <Lens />
  if (story) return <Story returning={returning} />
  if (journal !== null)
    return (
      <Casebook
        key={journal}
        initial={journal}
        onOpen={(scenario, n) => {
          const next = { ...start, scenario, n }
          history.pushState(null, '', link(next))
          switchScene(() => {
            update(next)
            load(null)
            noticeSet('')
            share('')
            showJournal(null)
          })
        }}
      />
    )
  return (
    <div ref={depth} className="ledger" data-page={page} data-depth-motion={motion.mode}>
      <canvas className="depth-field" aria-hidden="true" />
      <div className="scroll-line" aria-hidden="true" />
      <header>
        <div className="shell top">
          <a href="#/mirage" className="brand" aria-label="Mirage home">
            <img src="./mirage.svg" alt="" />
            Mirage
          </a>
          <nav ref={navRef} aria-label="Main navigation">
            <span className="nav-line" aria-hidden="true" />
            {routes.map((route, i) => {
              const Icon = icons[i]
              return (
                <a
                  href={link({ ...v, page: route })}
                  key={route}
                  aria-current={page === route ? 'page' : undefined}
                  onClick={(e) => {
                    if (!e.ctrlKey && !e.metaKey) {
                      e.preventDefault()
                      if (route === page && privateRecord) resetPanels((value) => value + 1)
                      go({ page: route })
                    }
                  }}
                >
                  <Icon />
                  {route}
                </a>
              )
            })}
          </nav>
          <div className="inline right">
            <a
              className="journal-return"
              aria-label="Back to casebook"
              title="Back to casebook"
              href={caseHash(caseOf(scenario))}
            >
              <BookMarked />
              <span>Casebook</span>
            </a>
            <span className="chip">
              <Database />
              {mode}
            </span>
            <button
              className="share"
              onClick={copy}
              aria-label="Share link"
              disabled={!!privateRecord}
              title={privateRecord ? 'Imported files cannot be shared by URL' : 'Copy this view'}
            >
              {shared === 'Link copied' ? <Check /> : <Link2 />}
              <span>{shared === 'Link copied' ? shared : 'Share'}</span>
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="alerts">
          {notice && (
            <p className="warn" role="alert">
              {notice}
            </p>
          )}
          {offline && <small className="warn">Offline · Local replay remains available</small>}
          {shared && shared !== 'Link copied' && (
            <label>
              {location.protocol === 'file:'
                ? 'Copy this suffix after Mirage.html on another offline copy'
                : 'Copy this public fixture link'}
              <input readOnly value={shared} onFocus={(e) => e.target.select()} />
            </label>
          )}
          {configChanged && page === 'Compare' && (
            <div className="spread">
              <small>
                What-if · {scenarios[scenario]} · {feeBps} bps each side
              </small>
              <button className="link" onClick={() => go(start)}>
                <RotateCcw /> Reset demo
              </button>
            </div>
          )}
        </div>
        <FlowScene
          {...motion}
          page={page}
          count={privateRecord?.n ?? n}
          lead={!privateRecord && pair.a && pair.b ? leader(pair.a, pair.b, n) : 'unavailable'}
        />
        <SceneMotion.Provider key={visit} value={motion.mode === 'running'}>
          {page === 'Run lab' ? (
            <Lab
              key={scenario + strategy}
              v={v}
              go={go}
              load={(s) => {
                go({ ...start, n, page: 'Evidence' })
                load(createRecord(s, n))
              }}
            />
          ) : page === 'History' ? (
            <History go={go} />
          ) : page === 'Method' ? (
            <Method go={go} />
          ) : !current || !pair.a || !pair.b ? (
            <section className="hero flow-hero">
              <div className="flow-copy">
                <h1>Incomplete observation</h1>
                <p>{pair.error}</p>
                <button onClick={() => go(start)}>Reset demo</button>
              </div>
            </section>
          ) : record ? (
            <Evidence base={record} go={go} onImport={load} privateFile={!!privateRecord} />
          ) : (
            <Compare
              running={motion.mode === 'running'}
              key={scenario + ':' + cap + ':' + lot + ':' + feeBps}
              a={pair.a}
              b={pair.b}
              n={n}
              setN={(count) => go({ n: count })}
              open={(name) => go({ strategy: name, page: 'Evidence' })}
              lab={() => go({ page: 'Run lab' })}
            />
          )}
        </SceneMotion.Provider>
      </main>
      <footer className="shell depth-end">
        <div className="lab-links">
          <a href="#/mirage">Story</a>
          {arena && <a href={arena}>Arena</a>}
          <a href="#/lens">Lens</a>
        </div>
        <img src="./mirage.svg" alt="" />
        <span aria-hidden="true" />
        <button
          onClick={() => {
            depth.current?.querySelector<HTMLElement>('.brand')?.focus({ preventScroll: true })
            window.scrollTo({ top: 0, behavior: motion.mode === 'running' ? 'smooth' : 'instant' })
          }}
        >
          Back to top <ArrowUp />
        </button>
      </footer>
    </div>
  )
}
history.scrollRestoration = 'manual'
function openArena() {
  if (!arena || !/^#\/arena(?:\/|$)/.test(location.hash)) return false
  location.replace(arena + location.hash)
  return true
}
window.addEventListener('hashchange', (event) => {
  if (openArena()) event.stopImmediatePropagation()
})
if (!openArena()) createRoot(document.getElementById('root')!).render(<App />)
