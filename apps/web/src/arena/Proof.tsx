import { useState } from 'react'
import { ArrowRight, ArrowUpRight, Download } from 'lucide-react'
import first from '../../../../evidence/arena/network/2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL.receipt.json'
import second from '../../../../evidence/arena/network/FGcJijgNCuWxFaRXn2TZqCE6sPZxN583dtgxmJcJdXJe.receipt.json'
import {
  accountURL,
  txURL,
  compact,
  money,
  browserCodec,
} from '../../../../packages/arena-client/codec'
import { verifyChain } from '../../../../packages/arena-client/receipt'
import { NetworkClient } from '../../../../packages/arena-client/transport'
import { save } from './view'

function Round({ file, number }: { file: typeof first; number: number }) {
  const [busy, setBusy] = useState(false)
  const [result, set] = useState('')
  const seats = file.state.seats.filter((o) => o.action_id).sort((a, b) => a.seq - b.seq)
  const claim = file.transactions.find((t) => t.action === 'claim' && t.layer === 'base')
  async function verify() {
    setBusy(true)
    set('Checking the room, owner and transaction history…')
    try {
      const check = await verifyChain(JSON.stringify(file), new NetworkClient(await browserCodec()))
      set(check.status.toUpperCase() + ' · ' + check.message)
    } catch {
      set('Unavailable · Check your connection and retry.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel ar-proof">
      <div className="ar-row">
        <span className="eyebrow">Round 0{number}</span>
        <a href={accountURL(file.room)}>
          View room <ArrowUpRight />
        </a>
      </div>
      <h2>{number === 1 ? 'Original order' : 'Reverse order'}</h2>
      <p className="ar-note">
        Solana Devnet · Slot {file.slot} ·{' '}
        {new Date(file.state.settled_at * 1000).toISOString().slice(11, 19)} UTC
      </p>
      {seats.map((o) => (
        <div className="ar-seat" key={o.wallet}>
          <div>
            <b>
              #{o.rank} · {compact(o.wallet)}
            </b>
            <br />
            <small>
              Paid {money(BigInt(o.entry))} · Sold at {money(BigInt(o.exit))}
            </small>
          </div>
          <strong className={o.wallet === file.state.winner ? 'cool' : 'warm'}>
            {money(BigInt(o.net), true)}
          </strong>
        </div>
      ))}
      <div className="ar-actions">
        <a href={accountURL(file.state.asset)}>
          Core asset <ArrowUpRight />
        </a>
        {claim && (
          <a href={txURL(claim.signature)}>
            Claim <ArrowUpRight />
          </a>
        )}
      </div>
      <div className="ar-actions">
        <a className="primary" href={'#/arena/watch/' + file.room}>
          Watch replay <ArrowRight />
        </a>
        <button disabled={busy} onClick={verify}>
          Verify on chain
        </button>
      </div>
      <button
        className="ar-explain"
        onClick={() =>
          save(
            'round-' + number + '.json',
            new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }),
          )
        }
      >
        <Download /> Download recorded receipt
      </button>
      <p role="status">{result}</p>
    </section>
  )
}
export function Proof() {
  return (
    <>
      <div className="ar-heading">
        <div>
          <p className="eyebrow">MagicBlock · Recorded on Solana Devnet</p>
          <h1>Same wallets. Reversed order.</h1>
          <p>
            Two test wallets copied Flash after seven simulated buyers. Each time the first signed
            order took the last $100 unit. Both receipts below are recorded snapshots. Verify them
            against the network or open the live spectator view.
          </p>
        </div>
      </div>
      <div className="ar-game ar-pair">
        {[first, second].map((file, i) => (
          <Round file={file} key={file.room} number={i + 1} />
        ))}
      </div>
      <p className="ar-note">
        21 December 2026 · Simulated USD · Devnet trophies have no monetary value. A provider outage
        can prevent a fresh check. The first receipt was produced before the source commit and
        carries an unversioned label.
      </p>
    </>
  )
}
