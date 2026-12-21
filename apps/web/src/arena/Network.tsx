import { useState, useEffect, useRef, useMemo } from 'react'
import '../../../../packages/arena-client/runtime'
import { Keypair, PublicKey } from '@solana/web3.js'
import { Buffer } from 'buffer'
import { CopyLink, save } from './view'
import {
  type Seat,
  type Snapshot,
  type Room,
  type Input,
  MODES,
  PHASES,
  PROGRAM,
  GENESIS,
  ZERO,
  VALIDATOR,
  FEED,
  QUEUE,
  accountURL,
  txURL,
  compact,
  money,
  roomAddress,
  invite,
  browserCodec,
} from '../../../../packages/arena-client/codec'
import {
  NetworkClient,
  observe,
  failure,
  signer,
  type Collectible,
  type TxRef,
} from '../../../../packages/arena-client/transport'
import {
  connect,
  enableSession,
  prepareSeat,
  useSession as activeChoice,
  wallets,
  type Connected,
  type ChoiceSession,
} from '../../../../packages/arena-client/wallet'
import {
  audit,
  quoteAt,
  hypothetical,
  aggregates,
  before,
  picks,
  tickCount,
  fixture,
  standings,
  compareSeats,
} from '../../../../packages/arena-client/audit'
import {
  buildReceipt,
  verifyChain,
  maxFile,
  references,
  indexRooms,
} from '../../../../packages/arena-client/receipt'
import './network.css'
declare const __REVISION__: string

type Props = {
  room?: string
  view: 'create' | 'join' | 'watch' | 'standings' | 'play'
  preset?: { mode: number; capacity: number }
}
type WalletOptions = Parameters<Parameters<typeof wallets>[0]>[0]
const root = '#/arena/'
const rematch = (r: Room) => root + 'create/' + r.mode + '-' + r.capacity
const storage = new Map<string, TxRef[]>()
const scenario = [
  'Every three seconds one simulated order enters Flash, then Harbor, before orders on that tick. Arrivals end at 57 seconds.',
  'Seven simulated Flash buyers start ahead of the two wallets. No new crowd arrivals. Only one $100 Flash unit remains.',
  'Sign your exit before time runs out. A fresh MagicBlock SOL/USD observation moves the modeled bids by at most 5%. Unclosed positions stay unresolved and prevent a trophy. No simulated arrivals.',
  'A single MagicBlock VRF result fixes Flash depth at 8, 4, 12 or 16 cheap units. One simulated order per lane every three seconds through second 57.',
]
const instant = () => Math.floor(Date.now() / 1000)
const when = (s: number) => new Date(s * 1000).toISOString().slice(11, 19) + ' UTC'
const side = (v: Seat) => ['No order', 'Flash', 'Harbor'][v.strategy]
function status(v: Seat) {
  return ['No action', 'Missed', 'Open', money(BigInt(v.net), true), 'Unresolved'][v.status]
}
function go(path: string) {
  location.hash = root + path
}
function Rules({ mode }: { mode: number }) {
  return (
    <div className="an-grid">
      <p>{scenario[mode]}</p>
      <div className="an-steps">
        <div>
          <strong>$10,000 each</strong>
          <small>Simulated equity</small>
        </div>
        <div>
          <strong>$101 cap</strong>
          <small>1 unit · zero trading fees</small>
        </div>
      </div>
      <p className="an-hint">
        A 60-second round closes early only after all seats finish.{' '}
        {mode === 2
          ? 'Sign a buy and then a sell.'
          : 'A single copy is binding. The one-hour simulated exit runs at settlement.'}{' '}
        Highest closed positive net wins after two wallets act. Ties go by acceptance order, then
        wallet address. No real trades.
      </p>
      <small>
        Solana Devnet charges test SOL for signatures and account rent. A trophy is a Devnet
        collectible with no monetary value. Use a dedicated test wallet.
      </small>
    </div>
  )
}
function Mode({ mode, set }: { mode: number; set: (n: number) => void }) {
  return (
    <label>
      Ruleset
      <select value={mode} onChange={(e) => set(Number(e.target.value))}>
        {MODES.map((m, i) => (
          <option key={m} value={i}>
            {m}
          </option>
        ))}
      </select>
    </label>
  )
}
function Join() {
  const [id, set] = useState('')
  const [error, warn] = useState('')
  function open(view: 'watch' | 'play') {
    try {
      go(view + '/' + invite(id))
    } catch (e) {
      warn(failure(e))
    }
  }
  return (
    <section className="panel an-grid">
      <h2>Open an invitation</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          open('play')
        }}
      >
        <label>
          Room ID or link
          <input
            spellCheck={false}
            value={id}
            onChange={(e) => {
              set(e.target.value)
              warn('')
            }}
            autoComplete="off"
            maxLength={1024}
          />
        </label>
        <div className="an-actions">
          <button className="primary">Review room</button>
          <button type="button" onClick={() => open('watch')}>
            Watch only
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      <p className="an-hint">
        Review the fixed rules before joining. Watching requires no wallet or signature.
      </p>
      <a href={root + 'create'}>Create a new room ↗</a>
    </section>
  )
}
function Importer({ client }: { client?: NetworkClient }) {
  const [result, set] = useState('')
  const [busy, wait] = useState(false)
  return (
    <section className="panel an-grid">
      <h2>Check a Devnet receipt</h2>
      <p className="an-hint">
        Replay locally, then check the finalized account and transaction history. Only public
        account and signature lookups leave your device.
      </p>
      <label>
        Receipt JSON · up to 128 KiB
        <input
          className="an-file"
          disabled={!client || busy}
          type="file"
          accept="application/json,.json"
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (!client || !f) return
            if (f.size > maxFile) {
              set('Receipt exceeds 128 KiB.')
              return
            }
            wait(true)
            set('Replaying and checking the network…')
            try {
              const r = await verifyChain(await f.text(), client)
              set(
                (r.local ? 'Local replay passed. ' : '') +
                  r.status.toUpperCase() +
                  ' · ' +
                  r.message +
                  (r.callback
                    ? ' VRF callback confirmed in ER slot ' +
                      r.callback.slot +
                      ' · ' +
                      r.callback.signature
                    : ''),
              )
            } catch (e) {
              set(failure(e))
            } finally {
              wait(false)
            }
          }}
        />
      </label>
      {result && (
        <p role="status" className="an-status">
          {result}
        </p>
      )}
      <a href={root + 'verify'}>Check a practice or local receipt</a>
    </section>
  )
}
function Board({ client }: { client: NetworkClient }) {
  const [list, set] = useState<Awaited<ReturnType<typeof indexRooms>>>()
  const [mode, pick] = useState(1),
    [month, time] = useState(''),
    [lookup, find] = useState(''),
    [requestedPage, turn] = useState(0)
  const [error, warn] = useState(''),
    [loading, loadingSet] = useState(false)
  const data = useMemo(
    () => standings(list?.results ?? [], mode, month || undefined),
    [list, mode, month],
  )
  const mine = data.rows.findIndex((v) => v.wallet === lookup.trim())
  const page = Math.max(0, Math.min(requestedPage, Math.ceil(data.rows.length / 8) - 1))
  async function load() {
    loadingSet(true)
    warn('')
    try {
      set(await indexRooms(client))
    } catch (e) {
      warn(failure(e))
    } finally {
      loadingSet(false)
    }
  }
  useEffect(() => {
    void load()
  }, [client])
  return (
    <section className="panel an-grid">
      <div className="an-strip">
        <h2>Finalized wallets</h2>
        <button disabled={loading} onClick={load}>
          {loading ? 'Refreshing…' : 'Refresh standings'}
        </button>
      </div>
      <p className="an-hint">
        One result per settled room. Closed net summed across wallets’ own orders. Ties use round
        wins, earliest settlement, then address. No solo, unresolved, local or simulated results.
        One wallet can represent more than one person.
      </p>
      <div className="an-steps">
        <Mode
          mode={mode}
          set={(v) => {
            pick(v)
            turn(0)
          }}
        />
        <label>
          Season · UTC
          <select
            value={month}
            onChange={(e) => {
              time(e.target.value)
              turn(0)
            }}
          >
            <option value="">All time</option>
            {Array.from(
              new Set([
                new Date().toISOString().slice(0, 7),
                ...(list?.results.map((v) =>
                  new Date(v.room.settled_at * 1000).toISOString().slice(0, 7),
                ) ?? []),
              ]),
            )
              .sort()
              .reverse()
              .map((m) => (
                <option key={m}>{m}</option>
              ))}
          </select>
        </label>
      </div>
      {month && <small>Month from 00:00 UTC on the first day until the next month starts.</small>}
      {error && (
        <p role="alert">
          {error} {list && 'Showing the previous snapshot.'}
        </p>
      )}
      {list && (
        <>
          <small>
            Finalized slot {list.slot} · {list.results.length} rooms checked ·{' '}
            {list.skipped + data.invalid} excluded{' '}
            {list.skipped + data.invalid > 0 ? '· partial index' : ''}
          </small>
          <label>
            Find my rank
            <input
              value={lookup}
              onChange={(e) => find(e.target.value)}
              maxLength={44}
              spellCheck={false}
            />
          </label>
          {lookup && (
            <p role="status">
              {mine < 0
                ? 'No eligible result for this wallet.'
                : '#' + (mine + 1) + ' · ' + money(data.rows[mine].profit, true)}
            </p>
          )}
          {!data.rows.length && <p>No eligible closed orders for this ruleset and season yet.</p>}
          {data.rows.slice(page * 8, page * 8 + 8).map((v, i) => (
            <details key={v.wallet}>
              <summary>
                #{page * 8 + i + 1} · {compact(v.wallet)} · {money(v.profit, true)}
              </summary>
              <address>{v.wallet}</address>
              <small>
                {v.wins} {v.wins === 1 ? 'round win' : 'round wins'} · {v.rooms.length}{' '}
                {v.rooms.length === 1 ? 'result' : 'results'}
              </small>
              {v.rooms.map((a) => (
                <div key={a}>
                  <a href={root + 'watch/' + a}>Watch {compact(a)} ↗</a>
                </div>
              ))}
            </details>
          ))}
          {data.rows.length > 8 && (
            <div className="an-actions">
              <button disabled={!page} onClick={() => turn(page - 1)}>
                Previous
              </button>
              <button disabled={(page + 1) * 8 >= data.rows.length} onClick={() => turn(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
function Queue({
  r,
  now,
  choice,
  select,
  disabled,
}: {
  r: Room
  now: number
  choice: number
  select: (i: number) => void
  disabled: boolean
}) {
  const ticks = r.phase === 2 ? Math.max(0, tickCount(r, now) - r.ticks) : 0
  return (
    <div className="ar-lanes">
      {(['Flash', 'Harbor'] as const).map((name, i) => {
        const used = (i ? r.harbor : r.flash) + ticks
        const row = quoteAt(r, name, used + 1)
        const levels = fixture(r, name).entry.asks.slice(0, 2)
        let consumed = used
        return (
          <button
            key={name}
            className={'ar-lane ' + name + (choice === i + 1 ? ' selected' : '')}
            aria-pressed={choice === i + 1}
            disabled={disabled}
            onClick={() => select(i + 1)}
          >
            <span className="ar-row">
              <b>{name}</b>
              <span>Next #{used + 1}</span>
            </span>
            <span className="ar-depth">
              {levels.map((l, j) => {
                const count = Number(l.size),
                  gone = Math.min(consumed, count)
                consumed -= gone
                const marks = Math.min(20, count)
                return (
                  <span className="ar-level" style={{ flex: count }} key={l.price}>
                    <span className="ar-sticks" aria-hidden="true">
                      {Array.from({ length: marks }, (_, k) => (
                        <i
                          key={k}
                          className={
                            k < Math.ceil((gone * marks) / count)
                              ? 'gone'
                              : !i && !j && k === marks - 1
                                ? 'last'
                                : !i && j && !k
                                  ? 'jump'
                                  : ''
                          }
                        />
                      ))}
                    </span>
                    <span>
                      {money(BigInt(l.price))}
                      <small>
                        {count - gone} of {count} left
                      </small>
                    </span>
                  </span>
                )
              })}
            </span>
            <span className="ar-row ar-quote">
              <span>Estimated entry</span>
              <strong>{row.entry ? money(row.entry.gross) : 'Above cap'}</strong>
            </span>
          </button>
        )
      })}
      <small>
        Quotes include scheduled arrivals through the displayed second. The rollup decides execution
        order.
      </small>
    </div>
  )
}

function performanceCard(s: Snapshot, seat: Seat, finalized: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = 1320
  canvas.height = 780
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const fill = seat.strategy === 1 ? '#ffca96' : '#b8def3'
  ctx.fillStyle = '#202125'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = fill
  ctx.font = 'bold 26px Arial'
  ctx.fillText(
    'M I R A G E     /     A R E N A     •     ' + MODES[s.room.mode].toUpperCase(),
    64,
    77,
  )
  ctx.font = '62px Arial'
  ctx.fillStyle = '#f5f2ea'
  ctx.fillText(side(seat) + ' #' + seat.rank + '     ' + status(seat), 64, 180)
  const visible = Math.min(32, Math.max(12, seat.rank + 2))
  for (let i = 0; i < visible; i++) {
    ctx.fillStyle = i + 1 === seat.rank ? '#f5f2ea' : i + 1 < seat.rank ? fill : '#4c4b52'
    const lifted = i + 1 === seat.rank ? 34 : 0
    ctx.fillRect(64 + (i * 1188) / visible, 286 - lifted, 1188 / visible - 8, 100 + lifted)
  }
  ctx.fillStyle = '#f5f2ea'
  ctx.font = '26px Arial'
  ctx.fillText(
    'Devnet  /  ' +
      (finalized ? 'Finalized room' : 'Provisional room') +
      '  /  Paper USD  /  No monetary value',
    64,
    458,
  )
  ctx.fillText('Participant    ' + seat.wallet, 64, 530)
  ctx.fillText('Room             ' + s.address, 64, 580)
  ctx.fillText(
    'Order ' + seat.seq + ' accepted ' + new Date(seat.accepted_at * 1000).toISOString(),
    64,
    630,
  )
  ctx.fillStyle = fill
  ctx.font = '22px Arial'
  ctx.fillText(
    'Summary only. Check the public room and transaction history for verification.',
    64,
    714,
  )
  canvas.toBlob((blob) => {
    if (blob) save('mirage-devnet-performance.png', blob)
  })
}

function Results({
  s,
  wallet,
  client,
  finalized,
}: {
  s: Snapshot
  wallet: string
  client: NetworkClient
  finalized: boolean
}) {
  const r = s.room
  const rows = picks(r)
  const winningOrder = rows.findIndex((v) => v.wallet === r.winner)
  const winner = rows[winningOrder]
  const ownOrder = rows.findIndex((v) => v.wallet === wallet)
  const defaultOrder = ownOrder >= 0 ? ownOrder : Math.max(0, winningOrder)
  const [index, seek] = useState(defaultOrder)
  const seat = rows[index]
  const sale = seat && r.mode === 2 ? r.lab.sales[r.seats.indexOf(seat)] : undefined
  const tied = winner && rows.some((v) => v !== winner && v.status === 3 && v.net === winner.net)
  const alt = seat && hypothetical(r, seat)
  const { human, total, simulated } = aggregates(r)
  const [note, set] = useState(''),
    [busy, wait] = useState(false)
  async function exportData() {
    wait(true)
    set('Reading signature history…')
    try {
      let txs = storage.get(s.address) ?? []
      try {
        const recorded = await references(client, new PublicKey(s.address))
        if (recorded.length) txs = recorded
        set('Receipt exported with ' + txs.length + ' observed transaction references.')
      } catch {
        set('History unavailable. Exported only locally observed signatures.')
      }
      const receipt = buildReceipt(
        s,
        __REVISION__.match(/^[a-f0-9]{7,40}$/) ? __REVISION__ : 'unversioned',
        txs,
      )
      save(
        'mirage-devnet-' + s.address + '.json',
        new Blob([JSON.stringify(receipt, null, 2)], {
          type: 'application/json',
        }),
      )
    } catch (e) {
      set(failure(e))
    } finally {
      wait(false)
    }
  }
  return (
    <section className="panel an-grid">
      <span className="eyebrow">
        {finalized ? 'Settled' : 'Provisional'} · {MODES[r.mode]}
      </span>
      <h2>
        {r.winner === ZERO
          ? 'No eligible trophy'
          : compact(r.winner) + (finalized ? ' won' : ' leads')}
      </h2>
      {winner && (
        <p className="an-hint">
          {side(winner)} #{winner.rank} · {money(BigInt(winner.net), true)}.{' '}
          {tied
            ? 'The top scores tied. The earlier accepted order won.'
            : 'Highest realized gain among eligible wallets.'}
        </p>
      )}
      {r.winner === ZERO ? (
        <small>
          {rows.length < 2
            ? 'At least two wallets must submit orders to qualify.'
            : rows.some((v) => v.status === 4)
              ? 'An unresolved position prevents a trophy.'
              : 'No player closed with a positive result.'}
        </small>
      ) : r.asset === ZERO ? (
        <small>
          {finalized
            ? 'Collectible unclaimed. Only the winning wallet can claim it.'
            : 'Claims open after the round is finalized on Solana.'}
        </small>
      ) : null}
      {seat ? (
        <>
          <label>
            Order {index + 1} of {rows.length} · {compact(seat.wallet)}
            {seat.wallet === wallet ? ' · You' : ''}
            {seat === winner ? ' · Winner' : ''}
            <input
              aria-label="Replay accepted orders"
              aria-valuetext={`Order ${index + 1} of ${rows.length}, ${compact(seat.wallet)}, ${side(seat)} rank ${seat.rank}, ${status(seat)}`}
              type="range"
              min={0}
              max={Math.max(0, rows.length - 1)}
              value={index}
              disabled={rows.length === 1}
              onChange={(e) => seek(Number(e.target.value))}
            />
          </label>
          {rows.length > 1 && (
            <div className="an-actions">
              <button disabled={index === 0} onClick={() => seek(index - 1)}>
                Previous order
              </button>
              <button disabled={index + 1 >= rows.length} onClick={() => seek(index + 1)}>
                Next order
              </button>
            </div>
          )}
          <strong className="an-value">
            {side(seat)} #{seat.rank} · {status(seat)}
          </strong>
          <small>
            Sequence {seat.seq} · {when(seat.accepted_at)} · After this entry
          </small>
          {sale?.sequence ? (
            <small>
              Exit #{sale.sequence} · {when(sale.observed)} · {money(BigInt(seat.exit))} proceeds
            </small>
          ) : null}
          <div className="an-steps">
            {(['Flash', 'Harbor'] as const).map((name) => {
              const used = before(r, seat, name) + Number(side(seat) === name)
              const remaining =
                fixture(r, name)
                  .entry.asks.filter((l) => BigInt(l.price) <= 10100n)
                  .reduce((sum, l) => sum + Number(l.size), 0) - used
              return (
                <div key={name}>
                  <strong>{Math.max(0, remaining)} left</strong>
                  <small>
                    {name} · {used} orders within view
                  </small>
                </div>
              )
            })}
          </div>
          <p>
            {seat.status === 3
              ? (seat.strategy === 1 && seat.rank === 9 && r.mode === 1
                  ? 'Buyer eight took the last $100 unit. '
                  : '') +
                'Entry ' +
                money(BigInt(seat.entry)) +
                ', exit ' +
                money(BigInt(seat.exit)) +
                ', fees $0.00. Realized balance ' +
                money(1000000n + BigInt(seat.net)) +
                '.'
              : seat.status === 1
                ? 'No unit inside the cap. No realized result.'
                : 'Position unresolved. No realized profit.'}
          </p>
          {alt ? (
            <p className="an-hint">
              Hypothetical · choosing {alt.strategy} at that moment would give #{alt.result.rank},{' '}
              {alt.result.net === null ? 'no closed result' : money(alt.result.net, true)}. Later
              decisions stay fixed. The real score is unchanged.
            </p>
          ) : (
            <small>A hypothetical sell needs another signed price observation.</small>
          )}
        </>
      ) : (
        <p>No wallet submitted an order in time.</p>
      )}
      <span className="eyebrow">Whole round · all orders</span>
      <div className="an-steps">
        <div>
          {money(human.net, true)}
          <small>
            Wallet total · {human.count} closed · {human.miss} missed
          </small>
        </div>
        <div>
          {human.count ? money(human.net / BigInt(human.count), true) : '—'}
          <small>Per closed wallet · truncated to cents</small>
        </div>
        <div>
          {money(simulated, true)}
          <small>Simulated crowd net</small>
        </div>
        <div>
          {money(total, true)}
          <small>Combined realized net</small>
        </div>
      </div>
      <div className="an-actions">
        {seat && (
          <button onClick={() => performanceCard(s, seat, finalized)}>Performance card</button>
        )}
        <button disabled={busy} onClick={exportData}>
          Download Devnet receipt
        </button>
        <CopyLink hash={root + 'watch/' + s.address} label="Copy spectator link" />
        <a href={rematch(r)}>Rematch ↗</a>
      </div>
      {note && <small role="status">{note}</small>}
    </section>
  )
}
function Players({ r, wallet }: { r: Room; wallet: string }) {
  const list =
    r.phase === 3
      ? [...r.seats].sort((a, b) =>
          a.status === 3 && b.status === 3
            ? compareSeats(a, b)
            : Number(b.status === 3) - Number(a.status === 3),
        )
      : r.seats
  return (
    <div>
      <h2>
        {r.phase === 3 ? 'Room results' : 'Seats'} · {r.count}/{r.capacity}
      </h2>
      {list.map((v) => (
        <div key={v.wallet} className="an-entry">
          <span title={v.wallet}>
            {compact(v.wallet)}
            {wallet === v.wallet ? ' · You' : ''}
            <small>
              {v.wallet === r.host ? 'Host · ' : ''}
              {r.phase === 3
                ? v.wallet === r.winner
                  ? 'Winner'
                  : 'Participant'
                : r.phase === 4
                  ? 'Cancelled'
                  : v.ready
                    ? 'Ready'
                    : 'Waiting'}
            </small>
          </span>
          <strong>
            {v.action_id
              ? side(v) + ' #' + v.rank + ' · ' + status(v)
              : r.phase === 3
                ? 'No order'
                : '—'}
          </strong>
        </div>
      ))}
      {r.phase >= 2 && r.phase < 4 && (
        <>
          <small>
            {r.mode === 1 ? '7 Flash' : r.ticks + ' Flash + ' + r.ticks + ' Harbor'} simulated
            orders · {r.flash} Flash and {r.harbor} Harbor total
          </small>
          {picks(r).map((v) => (
            <div key={v.seq} className="an-entry">
              <small>
                #{v.seq} · {when(v.accepted_at)} · {compact(v.wallet)}
              </small>
              <small>
                {side(v)} #{v.rank} · {v.entry === '0' ? 'Miss' : money(BigInt(v.entry))}
              </small>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
function Extra({ r }: { r: Room }) {
  if (r.mode === 3)
    return (
      <div>
        <strong>
          {r.phase === 4
            ? 'Random round cancelled'
            : r.lab.scenario
              ? 'Draw ' +
                r.lab.scenario +
                ' · ' +
                [0, 8, 4, 12, 16][r.lab.scenario] +
                ' cheap Flash units'
              : r.lab.draw_at
                ? 'Waiting for the VRF callback'
                : 'Draw after all players are ready'}
        </strong>
        <details>
          <summary>VRF evidence</summary>
          <address>Queue · {QUEUE.toBase58()}</address>
          {r.lab.scenario > 0 && (
            <address>
              Randomness · {Buffer.from(r.lab.randomness).toString('hex')} · first byte modulo four
              + one
            </address>
          )}
        </details>
      </div>
    )
  if (r.mode !== 2) return null
  const show = (value: number) =>
    '$' + Math.trunc(value / 1e8) + '.' + String(value % 1e8).padStart(8, '0')
  // Observations are stored by seat. Each strategy consumes bids in accepted sale order.
  const exits = r.seats
    .map((seat, i) => ({ seat, observation: r.lab.sales[i] }))
    .filter(({ observation }) => observation.sequence > 0)
    .sort((a, b) => a.observation.sequence - b.observation.sequence)
  return (
    <div>
      <strong>
        MagicBlock SOL/USD ·{' '}
        {r.lab.opening.price
          ? 'Opened at ' + show(r.lab.opening.price)
          : r.phase === 4
            ? 'Round cancelled'
            : 'Awaiting opening sample'}
      </strong>
      {exits.length > 0 && (
        <div>
          <h3>Accepted exits</h3>
          {exits.map(({ seat, observation }) => (
            <div className="an-entry" key={observation.sequence}>
              <span>
                #{observation.sequence} · {compact(seat.wallet)} · {side(seat)}
                <small>Sold at {when(observation.observed)}</small>
              </span>
              <strong>{money(BigInt(seat.exit))}</strong>
            </div>
          ))}
        </div>
      )}
      <details>
        <summary>Oracle observations</summary>
        <address>{FEED.toBase58()}</address>
        {r.lab.opening.published > 0 && (
          <small>Open · published {when(r.lab.opening.published)}</small>
        )}
        {exits.map(({ observation: v }) => (
          <small key={v.sequence}>
            Sale #{v.sequence} · {show(v.price)} · published {when(v.published)}
          </small>
        ))}
        <small>
          Modeled bids step from $100.50 to $100 after one Flash exit and $100.20 to $99.95 after
          four Harbor exits. The SOL/USD move scales the bid by up to 5%.
        </small>
      </details>
    </div>
  )
}
export function Network({ room, view, preset }: Props) {
  const [client, init] = useState<NetworkClient>()
  const [state, show] = useState<Snapshot>()
  const [mode, pick] = useState(preset?.mode ?? 1),
    [capacity, count] = useState(preset?.capacity ?? 2),
    [choice, draft] = useState(1)
  const [busy, wait] = useState(false),
    [message, note] = useState(''),
    [error, warn] = useState(''),
    [stale, mark] = useState('')
  const [version, reload] = useState(0),
    [now, tick] = useState(instant)
  const [options, detected] = useState<WalletOptions>([]),
    [wallet, setWallet] = useState<Connected>()
  const [session, bind] = useState<ChoiceSession & { prepared?: true }>()
  const [walletName, setWalletName] = useState('')
  const connectionId = useRef(0)
  const running = useRef(false)
  const [refs, list] = useState<TxRef[]>(storage.get(room ?? '') ?? [])
  const [finalBytes, confirm] = useState(''),
    [ownerCheck, award] = useState<Collectible & { account: string }>()
  const verified = !!state && state.layer === 'base' && state.raw === finalBytes
  const trophy = verified && !stale && ownerCheck?.account === state.raw ? ownerCheck : undefined
  const [recovery, backup] = useState<{ owner: string; room: string }>()
  const refresh = useRef<() => void>(() => {})
  const active = useRef(true)
  const play = view === 'play',
    watch = view === 'watch',
    create = view === 'create'
  const address = wallet?.publicKey.toBase58() ?? ''
  const key = useMemo(() => {
    if (!room) return
    try {
      return new PublicKey(invite(room))
    } catch {
      return
    }
  }, [room])
  const r = state?.room
  const mine = r?.seats.find((v) => v.wallet === address)
  const token =
    mine && room && now < mine.expires
      ? activeChoice(session, address, room, mine.session, now)
      : undefined
  const preparing = r?.mode === 1 && r.phase === 0 && state?.layer === 'base'
  const prepared = session?.prepared && session.owner === address && session.room === room
  const phantom = !!wallet && walletName === 'Phantom'
  const localKeeper = !!prepared && !!mine && r?.mode === 1 && state?.layer === 'er'
  const lostSession =
    r?.mode === 1 && !!mine?.ready && !token && (prepared || (phantom && mine.session !== ZERO))
  const lobbyEnd = r
    ? Math.min(r.created_at + 300, r.lab.draw_at && !r.lab.scenario ? r.lab.draw_at + 60 : Infinity)
    : 0
  const seconds = Math.max(0, (preparing || r?.phase === 1 ? lobbyEnd : (r?.deadline ?? 0)) - now)
  const locked = !!r && r.count === r.capacity && r.seats.every((v) => v.ready)
  const allDone = !!r && r.seats.every((v) => v.action_id && (r.mode !== 2 || v.status !== 2))
  const allowed = !!client && !!wallet && !busy && !stale
  const awaitingReturn = 'Commit requested. Waiting for finalization on Solana.'
  const title = {
    create: 'Create a room.',
    join: 'Join or watch.',
    standings: 'Standings.',
    watch: 'Watching the queue.',
    play: 'Your table.',
  }[view]
  function resetWallet() {
    connectionId.current++
    wallet?.dispose()
    bind(undefined)
    setWallet(undefined)
    note('')
    warn('')
  }
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => () => wallet?.dispose(), [wallet])
  useEffect(() => {
    if (!play && !create) return
    return wallets(detected)
  }, [play, create])
  useEffect(() => {
    let dead = false
    warn('')
    mark('')
    init(undefined)
    browserCodec()
      .then((codec) => {
        if (!dead) init(new NetworkClient(codec))
      })
      .catch((e) => {
        if (!dead) warn(failure(e))
      })
    return () => {
      dead = true
    }
  }, [version])
  useEffect(() => {
    if (!client || !key) return
    let ended = false
    let finalRaw = '',
      checking = '',
      checkedAt = 0
    const sub = observe(
      client,
      key,
      (s) => {
        show(s)
        mark('')
        if (s.layer === 'base' && s.room.phase >= 3) {
          if (checking === s.raw || (s.raw === finalRaw && Date.now() - checkedAt < 30000)) return
          checking = s.raw
          client
            .read(key, true)
            .then(async (final) => {
              if (ended || s.raw !== final.raw) return
              if (final.room.phase === 3) audit(final)
              confirm(final.raw)
              if (final.room.asset !== ZERO) {
                const result = await client.collectible(final)
                if (!ended) award({ account: final.raw, ...result })
              }
              finalRaw = final.raw
              checkedAt = Date.now()
            })
            .catch((e) => {
              if (!ended) {
                confirm('')
                mark(failure(e))
              }
            })
            .finally(() => {
              if (checking === s.raw) checking = ''
            })
        }
      },
      (e) => mark(failure(e)),
    )
    refresh.current = sub.refresh
    const timer = setInterval(() => tick(instant()), 1000)
    return () => {
      ended = true
      sub.stop()
      clearInterval(timer)
    }
  }, [client, key])
  useEffect(() => {
    if (!client || !create) return
    let current = true
    client
      .cluster()
      .then(() => {
        if (current) mark('')
      })
      .catch((e) => {
        if (current) mark(failure(e))
      })
    return () => {
      current = false
    }
  }, [client, create])
  function remember(a: string) {
    return (ref: TxRef) => {
      const records = [...(storage.get(a) ?? []), ref]
      storage.set(a, records)
      list(records)
      note('Submitted ' + ref.action.replaceAll('_', ' ') + '. Waiting for confirmation…')
    }
  }
  async function run(job: () => Promise<string>, progress = '') {
    if (running.current) return
    running.current = true
    wait(true)
    warn('')
    note(progress)
    try {
      note(await job())
    } catch (e) {
      note('')
      warn(failure(e))
    } finally {
      running.current = false
      wait(false)
      refresh.current()
    }
  }
  async function open() {
    if (!client || !wallet) return 'Connect a Devnet wallet.'
    const id = crypto.getRandomValues(new Uint8Array(16))
    const key = roomAddress(id)
    try {
      await client.send(
        key,
        wallet,
        {
          name: 'create',
          args: { id: [...id], mode, capacity: mode === 1 ? 2 : capacity },
        },
        remember(key.toBase58()),
      )
    } catch (error) {
      // A lost RPC response may still mean the signed transaction landed.
      if (client.hasPending(key)) backup({ owner: address, room: key.toBase58() })
      throw error
    }
    if (active.current) go('play/' + key.toBase58())
    return mode === 1
      ? 'Room confirmed. Prepare both seats before delegation.'
      : 'Room confirmed. Delegate the room to enable play.'
  }
  function prepare() {
    if (!allowed || !client || !key || !wallet || !preparing || !seconds || prepared || mine?.ready)
      return
    const id = connectionId.current
    void run(async () => {
      const next = await prepareSeat(client, wallet, key, remember(key.toBase58()))
      if (!active.current || id !== connectionId.current) return ''
      bind({ ...next, prepared: true })
      return 'Seat prepared on Devnet. Stay in this tab for the round.'
    })
  }
  function act(command: Input) {
    if (!client || !key || !wallet || !r || !allowed) return
    const copy = command.name === 'copy_order' ? token : undefined
    if (command.name === 'copy_order' && lostSession) return
    // These public rollup transitions need no player authority. Each explicit
    // click uses a fresh signer, separate from the key for the player's order.
    const keeper = localKeeper && ['start', 'settle', 'finalize'].includes(command.name)
    void run(
      async () => {
        await client.send(
          key,
          keeper ? signer(Keypair.generate()) : (copy?.wallet ?? wallet),
          { ...command, token: copy?.token },
          remember(key.toBase58()),
        )
        if (command.name === 'revoke_session') bind(undefined)
        return command.name === 'finalize' ? awaitingReturn : 'Signature confirmed.'
      },
      keeper || copy ? 'Checking the room on MagicBlock…' : '',
    )
  }
  const walletPanel = (play || create) && (
    <div className="panel an-grid">
      <div className="an-strip">
        <span className="eyebrow">Devnet wallet</span>
        {wallet && (
          <button
            disabled={busy}
            onClick={() => {
              wallet.disconnect()
              resetWallet()
            }}
          >
            Disconnect
          </button>
        )}
      </div>
      {wallet ? (
        <address>{address}</address>
      ) : (
        <>
          {options.length ? (
            <div className="an-actions">
              {options.map((o, i) => (
                <button
                  key={i}
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const w = await connect(o, () => {
                        connectionId.current++
                        setWallet(undefined)
                        bind(undefined)
                        note('')
                        warn('Wallet changed. Reconnect to resume your seat.')
                      })
                      if (!active.current) {
                        w.dispose()
                        return ''
                      }
                      setWalletName(o.name)
                      setWallet(w)
                      return 'Connected on Devnet. Check each transaction before signing.'
                    })
                  }
                >
                  Connect {o.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="an-hint">
              No compatible wallet detected. Open this page in Phantom or Solflare with Devnet
              enabled, or install their official extension.
            </p>
          )}
          <small>
            Only choose an isolated test account. Returning players can reconnect to resume their
            seat.
          </small>
        </>
      )}
    </div>
  )
  return (
    <div className="an">
      <div className="an-strip">
        <div>
          <span className="eyebrow">MagicBlock · Solana Devnet</span>
          <h1>{r ? MODES[r.mode] : title}</h1>
        </div>
        <a href="#/arena">Arena home ↗</a>
      </div>
      {(watch || play) && !key && (
        <p role="alert">
          This room ID is invalid. <a href={root + 'join'}>Check invite</a>
        </p>
      )}
      {key && (
        <div className="an-strip">
          <address>{room}</address>
          <div className="an-actions">
            <CopyLink
              hash={root + (watch ? 'watch/' : 'play/') + room}
              label={watch ? 'Copy spectator link' : 'Copy invite'}
            />
            {play && <CopyLink hash={root + 'watch/' + room} label="Invite spectator" />}
            <button disabled={busy} onClick={() => refresh.current()}>
              Refresh
            </button>
          </div>
        </div>
      )}
      {message && !(message === awaitingReturn && verified) && (
        <p className="an-status" role="status">
          {message}
        </p>
      )}
      {(error || stale) && (
        <div className="an-strip">
          <p role="alert" className="an-status an-warn">
            {error || stale}
          </p>
          <button
            disabled={busy}
            onClick={() => {
              warn('')
              if (key && client) refresh.current()
              else reload((v) => v + 1)
            }}
          >
            Retry
          </button>
        </div>
      )}
      {busy && !message && <p role="status">Checking Devnet and waiting for your wallet…</p>}
      {view === 'join' && (
        <div className="an-layout">
          <Join />
          <Importer client={client} />
        </div>
      )}
      {view === 'standings' && client && <Board client={client} />}
      {create && (
        <div className="an-layout">
          <section className="panel an-grid">
            <span className="eyebrow">01 / Lock the rules</span>
            <Mode mode={mode} set={pick} />
            <label>
              Wallet seats
              <select
                value={mode === 1 ? 2 : capacity}
                onChange={(e) => count(Number(e.target.value))}
                disabled={mode === 1}
              >
                {Array.from({ length: 7 }, (_, i) => (
                  <option key={i}>{i + 2}</option>
                ))}
              </select>
            </label>
            <Rules mode={mode} />
          </section>
          <div className="an-grid">
            {walletPanel}
            <section className="panel an-grid">
              <span className="eyebrow">02 / Create on Solana</span>
              <p>
                {mode === 1
                  ? 'Create the room on Devnet, share the invite and prepare your seats before delegating to MagicBlock. The lobby closes five minutes after creation.'
                  : 'Sign once to create the room, then delegate it to the Asia rollup. Share the invite and reconnect to ready your seat. Anyone can start once all seats are ready.'}
              </p>
              <button className="primary" disabled={!allowed} onClick={() => run(open)}>
                Create Devnet room
              </button>
              {recovery?.owner === address && (
                <a href={root + 'play/' + recovery.room}>Check last room attempt ↗</a>
              )}
              <a href={root + 'practice'}>Try it without a wallet ↗</a>
            </section>
          </div>
        </div>
      )}
      {key && (!r || !state) && !stale && !error && (
        <p role="status">Reading the room and checking the current owner…</p>
      )}
      {key && r && state && client && (
        <div className="an-layout">
          <div className="an-grid">
            <section className="panel an-grid">
              <div className="an-strip">
                <span className="eyebrow">
                  {PHASES[r.phase]} · #{r.seq}
                </span>
                <strong className="an-value">
                  {r.phase === 2 && allDone
                    ? 'Ready to settle'
                    : preparing || r.phase === 1 || r.phase === 2
                      ? seconds + 's'
                      : r.phase === 0
                        ? 'Created'
                        : state.layer === 'base'
                          ? verified
                            ? 'Finalized'
                            : 'Confirming'
                          : 'Rollup'}
                </strong>
              </div>
              {preparing && (
                <div className="an-grid">
                  <strong>
                    {r.seats.filter((seat) => seat.ready).length} of {r.capacity} seats prepared
                  </strong>
                  {!seconds ? (
                    <a href={rematch(r)}>Lobby expired · create a new room</a>
                  ) : (
                    <>
                      <small>
                        Prepare before delegation. The lobby closes five minutes after creation.
                      </small>
                      {play &&
                        (!wallet ? (
                          <p>Connect your Devnet wallet to prepare a seat.</p>
                        ) : !mine && r.count >= r.capacity ? (
                          <a href={root + 'watch/' + room}>Room full · watch instead</a>
                        ) : mine?.ready || prepared ? (
                          <p className="an-status">
                            {mine?.ready ? 'Your seat is ready.' : 'Checking your seat…'}{' '}
                            {r.host === address
                              ? locked
                                ? 'Both seats are ready to delegate.'
                                : 'Share the invite and wait for the other player.'
                              : 'Wait for the host to delegate the room.'}
                          </p>
                        ) : (
                          <>
                            <p>
                              One Devnet approval joins this room, marks you ready and allows one
                              binding copy here for up to five minutes. You still choose Flash or
                              Harbor.
                            </p>
                            <small>
                              The session costs test SOL for rent and fees, with no top-up. It
                              cannot transfer funds or claim a trophy. Keep this tab open. Cancel if
                              your wallet cannot simulate the transaction or shows a warning.
                            </small>
                            <button className="primary" disabled={!allowed} onClick={prepare}>
                              Prepare my seat
                            </button>
                          </>
                        ))}
                    </>
                  )}
                </div>
              )}
              {play && token && mine && r.phase < 3 && !mine.action_id && (
                <small className="an-status">
                  Session expires {when(Math.min(mine.expires, token.expires))}. Keep this tab open.
                  Reloading or disconnecting discards the key.
                </small>
              )}
              {play && lostSession && !mine?.action_id && r.phase < 3 && !busy && (
                <p className="an-status an-warn">
                  {mine && mine.expires <= now
                    ? 'Your session expired. Start a new room to prepare again.'
                    : 'Use the original tab to copy. If you reloaded or disconnected, prepare a new room.'}
                </p>
              )}
              {play && localKeeper && r.phase >= 1 && (
                <small>
                  Anyone can start, settle and return the room. Each of those buttons uses a
                  separate, temporary signer on MagicBlock. Your wallet signs the trophy claim on
                  Devnet.
                </small>
              )}
              {r.phase <= 1 && <Rules mode={r.mode} />}
              {r.phase === 1 && (
                <small>
                  Lobby closes five minutes after creation. Unstarted rooms may then be cancelled by
                  any signer.
                </small>
              )}
              {play && phantom && !token && !prepared && (r.phase === 1 || r.phase === 2) && (
                <p className="an-status an-warn">
                  Phantom may be unable to simulate a MagicBlock action. Cancel any warning.
                  {r.mode === 1 && ' For a prepared seat, join a new room before delegation.'}
                </p>
              )}
              <Extra r={r} />
              {r.phase === 2 && (
                <>
                  {!seconds || allDone ? (
                    <p role="status">
                      {allDone ? 'All players finished.' : 'Time is up.'} A signer must settle the
                      round before results can be published.
                    </p>
                  ) : play && !mine ? (
                    <p role="status">
                      {wallet
                        ? 'This wallet has no seat in the active round.'
                        : 'Reconnect your seated wallet to play.'}{' '}
                      <a href={root + 'watch/' + room}>Watch instead</a>
                    </p>
                  ) : null}
                  <Queue
                    r={r}
                    now={now}
                    choice={mine?.strategy || choice}
                    select={draft}
                    disabled={
                      !play || !mine || !!mine.action_id || !allowed || !seconds || !!lostSession
                    }
                  />
                  {mine &&
                    play &&
                    (!mine.action_id ? (
                      seconds > 0 &&
                      !lostSession && (
                        <button
                          className="primary"
                          disabled={!allowed || !seconds}
                          onClick={() =>
                            act({
                              name: 'copy_order',
                              args: {
                                strategy: choice,
                                action_id: crypto.getRandomValues(new Uint32Array(1))[0] || 1,
                              },
                            })
                          }
                        >
                          {token ? 'Copy instantly' : 'Sign binding copy'} ·{' '}
                          {choice === 1 ? 'Flash' : 'Harbor'}
                        </button>
                      )
                    ) : (
                      <p role="status">
                        Your order · {side(mine)} #{mine.rank} · {status(mine)}
                      </p>
                    ))}
                  {mine && r.mode === 2 && mine.status === 2 && seconds > 0 && (
                    <button
                      className="primary"
                      disabled={!allowed || !seconds}
                      onClick={() => act({ name: 'sell' })}
                    >
                      Sign early exit
                    </button>
                  )}
                </>
              )}
              {play && (
                <>
                  {r.phase === 0 && (!preparing || (r.host === address && seconds > 0)) && (
                    <>
                      {preparing && !locked && (
                        <small>
                          Delegate once both seats are prepared. After delegation, joining and
                          readying a seat require direct rollup signatures.
                        </small>
                      )}
                      <button
                        className={!preparing || locked ? 'primary' : undefined}
                        disabled={!allowed || (preparing && phantom && !mine?.ready)}
                        onClick={() => act({ name: 'delegate' })}
                      >
                        Delegate room to MagicBlock
                      </button>
                    </>
                  )}
                  {r.phase === 1 &&
                    seconds > 0 &&
                    (!wallet ? (
                      <p>Connect your Devnet wallet to join or resume your seat.</p>
                    ) : !mine ? (
                      r.count < r.capacity ? (
                        <button
                          disabled={!allowed}
                          className="primary"
                          onClick={() => act({ name: 'join' })}
                        >
                          Sign to join
                        </button>
                      ) : (
                        <p>
                          Room full. <a href={root + 'watch/' + room}>Watch instead</a>
                        </p>
                      )
                    ) : !mine.ready ? (
                      <button
                        disabled={!allowed}
                        className="primary"
                        onClick={() => act({ name: 'ready' })}
                      >
                        Ready my seat
                      </button>
                    ) : !locked ? (
                      <p>Waiting for all seats to be ready.</p>
                    ) : r.mode === 3 && !r.lab.scenario ? (
                      <button
                        disabled={!allowed || !!r.lab.draw_at}
                        onClick={() => act({ name: 'draw' })}
                      >
                        Request one VRF draw
                      </button>
                    ) : (
                      <button
                        disabled={!allowed}
                        className="primary"
                        onClick={() => act({ name: 'start', feed: r.mode === 2 })}
                      >
                        Start 60 seconds
                      </button>
                    ))}
                  {((r.phase === 1 && !seconds) || (r.phase === 2 && (!seconds || allDone))) && (
                    <button
                      className="primary"
                      disabled={!allowed}
                      onClick={() => act({ name: 'settle' })}
                    >
                      {r.phase === 1 ? 'Cancel expired lobby' : 'Settle the round'}
                    </button>
                  )}
                  {r.phase >= 3 && state.layer === 'er' && (
                    <button
                      className="primary"
                      disabled={!allowed}
                      onClick={() => act({ name: 'finalize' })}
                    >
                      Commit and return to Solana
                    </button>
                  )}
                  {r.phase === 3 && r.asset === ZERO && r.winner === address && (
                    <>
                      <small>
                        Claim with the winning wallet after Solana finalizes the room. Review the
                        Devnet collectible rent and fee. Cancel any simulation warning.
                      </small>
                      <button
                        className="primary"
                        disabled={!allowed || !verified || state.layer !== 'base'}
                        onClick={() => act({ name: 'claim' })}
                      >
                        Claim Devnet collectible
                      </button>
                    </>
                  )}
                </>
              )}
              {r.phase === 4 && <a href={rematch(r)}>Lobby expired · create a new room</a>}
              {r.asset !== ZERO && (
                <div className="an-collectible">
                  {trophy?.image && (
                    <img src={trophy.image.src} alt={trophy.image.name} width="124" height="124" />
                  )}
                  <div className="an-grid">
                    <strong>
                      {trophy
                        ? trophy.matches
                          ? 'Core ownership confirmed'
                          : trophy.owner
                            ? 'Core owner differs from this winner'
                            : 'Could not verify Core ownership'
                        : 'Checking Core ownership'}
                    </strong>
                    <a href={accountURL(r.asset)}>Inspect Devnet collectible ↗</a>
                    <address>Asset · {r.asset}</address>
                    {trophy?.owner && <address>Owner · {trophy.owner}</address>}
                    {!trophy?.matches && <address>Winner · {r.winner}</address>}
                  </div>
                </div>
              )}
            </section>
            {r.phase === 3 && (
              <Results
                key={address}
                s={state}
                wallet={address}
                client={client}
                finalized={verified && !stale}
              />
            )}
          </div>
          <div className="an-grid">
            {walletPanel}
            {play &&
              mine &&
              !prepared &&
              !(phantom && r.mode === 1) &&
              r.phase >= 1 &&
              r.phase <= 2 &&
              (mine.session !== ZERO || (seconds > 0 && !mine.action_id)) && (
                <details className="panel">
                  <summary>One-click session {token ? '· active' : ''}</summary>
                  <div className="an-grid">
                    <p className="an-hint">
                      Authorize one binding copy in this room on Devnet for five minutes. First sign
                      the session token, then its room binding. No transfers, sells or claims. The
                      temporary key stays in memory. Reload to discard it. Direct wallet signing
                      remains available.
                    </p>
                    {mine.session !== ZERO && (
                      <small>
                        Room binding expires {when(mine.expires)}.{' '}
                        {token ? 'Instant copy enabled.' : 'Sign directly or reauthorize.'}
                      </small>
                    )}
                    <button
                      disabled={!allowed || !!mine.action_id || !seconds}
                      onClick={() =>
                        wallet &&
                        run(async () => {
                          const next = await enableSession(
                            client,
                            wallet,
                            key,
                            remember(state.address),
                          )
                          bind(next)
                          return 'Session authorized. Waiting for room confirmation.'
                        })
                      }
                    >
                      Authorize 5 minutes
                    </button>
                    {mine.session !== ZERO && (
                      <button disabled={!allowed} onClick={() => act({ name: 'revoke_session' })}>
                        Revoke room access
                      </button>
                    )}
                  </div>
                </details>
              )}
            <section className="panel an-grid">
              <Players r={r} wallet={address} />
            </section>
            <section className="panel an-grid">
              <span className="eyebrow">Why MagicBlock?</span>
              <p className="an-hint" role="status">
                {stale
                  ? 'Stale snapshot. Waiting for reconnect.'
                  : state.layer === 'er'
                    ? 'The shared room is delegated. The rollup serializes both books. Accepted orders change the next available unit.'
                    : r.phase === 0
                      ? 'Room created on Devnet. No orders until delegation.'
                      : verified
                        ? 'Room returned to Solana. Finalized account matches the replay.'
                        : 'Checking finalized return to Solana.'}
              </p>
              <small>
                {state.layer === 'base' ? 'Devnet' : 'MagicBlock Asia'} slot {state.slot} · sequence{' '}
                {r.seq}
              </small>
              <a href={accountURL(state.address)}>Room on Solana ↗</a>
              {refs.map((tx) =>
                tx.layer === 'base' ? (
                  <a key={tx.signature} href={txURL(tx.signature)}>
                    {tx.action} · {compact(tx.signature)} ↗
                  </a>
                ) : (
                  <details key={tx.signature}>
                    <summary>ER · {tx.action}</summary>
                    <address>{tx.signature}</address>
                  </details>
                ),
              )}
            </section>
          </div>
        </div>
      )}
      <details>
        <summary>Trusted network and program</summary>
        <address>Genesis · {GENESIS}</address>
        <address>Asia · {VALIDATOR.toBase58()}</address>
        <a href={accountURL(PROGRAM.toBase58())}>Program · {PROGRAM.toBase58()}</a>
      </details>
    </div>
  )
}
