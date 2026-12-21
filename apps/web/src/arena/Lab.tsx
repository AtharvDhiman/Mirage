import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ArrowRight,
  RefreshCw,
  LockKeyhole,
  FileDown,
  ShieldCheck,
} from "lucide-react";
import completed from "../../../../evidence/arena/private.json";
import timedOut from "../../../../evidence/arena/private-timeout.json";
import {
  forecast,
  historicalMove,
  history,
  model,
  infer,
  scenario,
  scoreDecision,
  type Decision,
} from "../../../../packages/arena-lab/challenges";
import {
  source,
  hex,
  getQuote,
  paperSigner,
  replayMarket,
  sellValue,
  type PaperOrder,
  type Quote,
} from "../../../../packages/arena-lab/market";
import {
  newRound,
  commit,
  lock,
  verifyPicks,
  expires,
  type Commitment,
  type Reveal,
} from "../../../../packages/arena-lab/sealed";
import type { Strategy } from "../../../../packages/engine";
import { save } from "./view";
import "./lab.css";

const copy = {
  market: [
    "Manual exit",
    "Buy one virtual unit. Decide when to sell as a live SOL/USD reference moves the simulated bids.",
  ],
  random: [
    "Draw the depth",
    "How many Flash buyers can take the $100 price? Play a new draw with four possible books.",
  ],
  sealed: [
    "Hidden picks",
    "Lock two choices before either is revealed. If both take Flash, seat A gets the last $100 unit.",
  ],
  ai: [
    "Strategy lab",
    "Give a trained decision tree the remaining depth on each book. See what it selects before revealing the result.",
  ],
  history: [
    "One week in June",
    "Replay five daily EUR/USD reference rates from the European Central Bank against a simulated bid ladder.",
  ],
} as const;
type Mode = keyof typeof copy;
const strategies: Strategy[] = ["Flash", "Harbor"];
const usd = (c: bigint | null) =>
  c === null
    ? "—"
    : (c < 0n ? "−" : "") +
      "$" +
      String((c < 0n ? -c : c) / 100n) +
      "." +
      String((c < 0n ? -c : c) % 100n).padStart(2, "0");
const clock = () => Math.floor(Date.now() / 1000);
const utc = (sec: number) =>
  new Date(sec * 1000).toISOString().slice(11, 19) + " UTC";
function useNow(active: boolean, until?: number) {
  const [time, tick] = useState(clock);
  useEffect(() => {
    if (!active) return;
    const update = () => {
      const now = clock();
      tick(now);
      if (until !== undefined && now >= until) clearInterval(id);
    };
    const id = setInterval(update, 500);
    update();
    return () => clearInterval(id);
  }, [active, until]);
  return time;
}
function Export({ mode, data }: { mode: Mode; data: unknown }) {
  return (
    <button
      onClick={() =>
        save(
          "mirage-" + mode + ".json",
          new Blob(
            [
              JSON.stringify(
                { schema: "mirage.lab.v1", mode, ranked: false, data },
                (_k, v) => (typeof v === "bigint" ? v.toString() : v),
                2,
              ),
            ],
            { type: "application/json" },
          ),
        )
      }
    >
      <FileDown />
      Save round
    </button>
  );
}
function Frame({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="lab-layout">
      <section className="panel lab-pane">{left}</section>
      <section className="panel lab-pane">{right}</section>
    </div>
  );
}
function Choice({
  onPick,
  verb,
  disabled,
  selected,
}: {
  onPick: (s: Strategy) => void;
  verb: string;
  disabled?: boolean;
  selected?: Strategy | null;
}) {
  return (
    <div className="lab-row">
      {strategies.map((s) => (
        <button
          key={s}
          className={s === "Flash" ? "lab-warm" : "lab-cool"}
          disabled={disabled}
          aria-pressed={selected === undefined ? undefined : selected === s}
          onClick={() => onPick(s)}
        >
          {verb} {s}
        </button>
      ))}
    </div>
  );
}
function Result({
  entry,
  exit,
  net,
  rank,
  strategy,
}: {
  entry: bigint | null;
  exit: bigint | null;
  net: bigint | null;
  rank?: number;
  strategy?: Strategy | null;
}) {
  return (
    <div className="lab-result" role="status">
      <div>
        <span>
          {strategy && strategy + " · "}
          {rank ? "Rank " + rank + " · " : ""}Paper net
        </span>
        <b>{usd(net)}</b>
      </div>
      <span>
        Paid {usd(entry)} · Sold {usd(exit)} · Fees $0
      </span>
    </div>
  );
}
function Meter({ n, max, name }: { n: number; max: number; name: string }) {
  return (
    <div className="lab-meter">
      <div>
        {name}{" "}
        <b>
          {n} / {max}
        </b>
      </div>
      <span aria-hidden="true">
        {Array.from({ length: Math.min(max, 40) }, (_, i) => (
          <i
            key={i}
            data-active={i < Math.round((n / max) * Math.min(max, 40))}
          />
        ))}
      </span>
    </div>
  );
}
function Ranked({ mode }: { mode: 2 | 3 }) {
  return (
    <p>
      For signed decisions, play{" "}
      {mode === 2 ? "Timed market" : "Random scenario"} on Devnet.{" "}
      <a href={"#/arena/create/" + mode + "-2"}>Create room ↗</a>
    </p>
  );
}
function Tree() {
  const [inputs, set] = useState({ flashLeft: 12, harborLeft: 67 });
  const [decision, record] = useState<Decision | null>(null);
  const [done, reveal] = useState(false);
  const fill = done && decision ? scoreDecision(decision) : null;
  return (
    <Frame
      left={
        <>
          <div className="eyebrow">Depth before entry</div>
          {(["flashLeft", "harborLeft"] as const).map((k, i) => (
            <label key={k}>
              <Meter
                n={inputs[k]}
                max={i ? 80 : 20}
                name={strategies[i] + " units left"}
              />
              <input
                aria-label={strategies[i] + " units left"}
                type="range"
                min="0"
                max={i ? 80 : 20}
                value={inputs[k]}
                onChange={(e) => {
                  set({ ...inputs, [k]: Number(e.target.value) });
                  record(null);
                  reveal(false);
                }}
              />
            </label>
          ))}
          <button
            className="primary"
            onClick={() => {
              record(infer(inputs));
              reveal(false);
            }}
          >
            Run classifier <ArrowRight />
          </button>
        </>
      }
      right={
        <>
          <div className="eyebrow">{model}</div>
          {decision ? (
            <>
              <h2>
                {decision.choice === "Wait"
                  ? "Wait for another round"
                  : "Copy " + decision.choice}
              </h2>
              <p>
                Cutoff after {decision.cutoff} synthetic buys.{" "}
                {decision.reasons.join(" ")}
              </p>
              {done ? (
                <>
                  {fill ? (
                    <Result
                      entry={fill.entry?.gross ?? null}
                      exit={fill.exit?.gross ?? null}
                      net={fill.net}
                      rank={fill.rank}
                    />
                  ) : (
                    <p role="status">
                      No position was opened. The agent has no realized score.
                    </p>
                  )}
                  <Export mode="ai" data={{ decision, fill }} />
                </>
              ) : (
                <button onClick={() => reveal(true)}>Reveal outcome</button>
              )}
            </>
          ) : (
            <p>
              Drag either slider to change the crowd. The model can choose
              Flash, Harbor or wait. It only sees the two remaining quantities.
            </p>
          )}
          <p>
            Trained on all 1,701 positions in the synthetic crossing fixture.
            This is a simulation, with no evidence of performance on real
            markets.
          </p>
        </>
      }
    />
  );
}
function Historical() {
  const [start, setStart] = useState(0),
    [end, setEnd] = useState(4),
    [pick, setPick] = useState<Strategy | null>(null);
  const trade = pick ? historicalMove(start, end, pick) : null;
  const list = history.records;
  return (
    <Frame
      left={
        <>
          <div className="eyebrow">USD per EUR · 3–7 June 2024</div>
          <div className="lab-chart">
            {list.map(({ day, usd }, i) => (
              <div key={day} data-in={i >= start && i <= end}>
                <small>{usd}</small>
                <span
                  style={{ height: (Number(usd) - 1.081) * 11200 + "px" }}
                />
                <small>{day.slice(-2)} Jun</small>
              </div>
            ))}
          </div>
          <div className="lab-row">
            <label>
              Entry{" "}
              <select
                value={start}
                onChange={(e) => {
                  const i = Number(e.target.value);
                  setStart(i);
                  setEnd(Math.max(end, i + 1));
                  setPick(null);
                }}
              >
                {list.slice(0, 4).map((x, i) => (
                  <option key={x.day} value={i}>
                    {x.day.slice(-2)} June
                  </option>
                ))}
              </select>
            </label>
            <label>
              Exit{" "}
              <select
                value={end}
                onChange={(e) => {
                  setEnd(Number(e.target.value));
                  setPick(null);
                }}
              >
                {list.map((x, i) =>
                  i > start ? (
                    <option key={x.day} value={i}>
                      {x.day.slice(-2)} June
                    </option>
                  ) : null,
                )}
              </select>
            </label>
          </div>
          <p>
            Daily rates, Frankfurt dates. Bars start at 1.0810. Source ©{" "}
            <a href={history.url} target="_blank" rel="noreferrer">
              European Central Bank ↗
            </a>
            .
          </p>
        </>
      }
      right={
        <>
          <div className="eyebrow">Historical rates · simulated fills</div>
          <h2>What changes by {Number(list[end].day.slice(-2))} June?</h2>
          <p>
            Flash enters ninth at $101. Harbor enters first at $100. The exit
            bid moves in proportion to the reference rate, rounded down to
            cents. No actual orders or depth are inferred.
          </p>
          <Choice onPick={setPick} verb="Replay" selected={pick} />
          {trade && (
            <>
              <Result {...trade} strategy={pick} />
              <Export
                mode="history"
                data={{
                  source: history.url,
                  terms: history.terms,
                  strategy: pick,
                  trade,
                }}
              />
            </>
          )}
        </>
      }
    />
  );
}
function Draw() {
  const [random, setRandom] = useState<Uint8Array | null>(null),
    [pick, setPick] = useState<Strategy | null>(null);
  const chosen = random ? scenario(random) : null;
  const fill = pick && chosen ? forecast(pick, 8, chosen.depth) : null;
  return (
    <Frame
      left={
        <>
          <div className="eyebrow">Practice · browser randomness</div>
          {chosen && random ? (
            <>
              <h2>Book {chosen.id}</h2>
              <Meter
                n={chosen.depth}
                max={20}
                name="Initial $100 Flash units"
              />
              <p>
                Eight simulated orders entered each book.{" "}
                {pick ? "After your order" : "Before your order"}, Flash has{" "}
                {Math.max(0, chosen.depth - 8 - (pick === "Flash" ? 1 : 0))}{" "}
                units left at $100. Harbor has {pick === "Harbor" ? 51 : 52}.
              </p>
              <Choice
                onPick={setPick}
                verb="Copy"
                disabled={!!pick}
                selected={pick}
              />
              {fill && (
                <>
                  <Result
                    entry={fill.entry!.gross}
                    exit={fill.exit!.gross}
                    net={fill.net}
                    rank={fill.rank}
                    strategy={pick}
                  />
                  <div className="lab-row">
                    <button
                      onClick={() => {
                        setRandom(null);
                        setPick(null);
                      }}
                    >
                      New round <RefreshCw />
                    </button>
                    <Export
                      mode="random"
                      data={{
                        source: "Web Crypto",
                        raw: hex(random),
                        chosen,
                        pick,
                        fill,
                      }}
                    />
                  </div>
                </>
              )}
              <details>
                <summary>Inspect draw</summary>
                <code>{hex(random)}</code>
                <p>
                  First byte {random[0]} → Book {chosen.id}
                </p>
              </details>
            </>
          ) : (
            <>
              <h2>One draw per round.</h2>
              <p>
                Practice uses this device’s randomness. It has no VRF proof or
                award.
              </p>
              <button
                className="primary"
                onClick={() =>
                  setRandom(crypto.getRandomValues(new Uint8Array(32)))
                }
              >
                Draw practice book
              </button>
            </>
          )}
        </>
      }
      right={
        <>
          <div className="eyebrow">Devnet · MagicBlock VRF</div>
          <h2>How the draw works</h2>
          <p>
            The first byte modulo four picks a book. From book 1 to 4 there are
            8, 4, 12 or 16 Flash units at $100. The remaining units up to 20
            cost $101.
          </p>
          <p>
            In a ranked room all seats lock first. One authenticated callback
            must arrive within 60 seconds, or the room can be cancelled. There
            is no second draw.
          </p>
          <Ranked mode={3} />
        </>
      }
    />
  );
}
function Market() {
  const key = useRef<Awaited<ReturnType<typeof paperSigner>> | null>(null);
  const [open, setOpen] = useState<Quote | null>(null),
    [tick, setTick] = useState<Quote | null>(null);
  const [orders, setOrders] = useState<
    (PaperOrder & { proof?: { body: string; signature: string } })[]
  >([]);
  const [error, warn] = useState(""),
    [busy, waiting] = useState(false);
  const [strategy, select] = useState<Strategy>("Flash");
  // Practice finishes at the player's sale. A rival still holding a unit at that
  // instant stays open in the saved snapshot, even after the wall clock advances.
  const sale = orders.find((o) => o.actor !== "script" && o.side === "exit");
  const deadline = open ? open.observed + 60 : undefined;
  const time = useNow(!!open && !sale, deadline);
  const now =
    sale?.quote.observed ??
    Math.min(deadline ?? time, Math.max(time, tick?.observed ?? 0));
  const result = open ? replayMarket(open, orders, now) : null;
  const remaining = result ? Math.max(0, result.deadline - now) : 60;
  const seat = result?.positions.find((p) => p.actor === key.current?.actor);
  const ended = remaining === 0 || seat?.status === "closed";
  const rival = result?.positions.find((p) => p.actor === "script");
  const sold = result?.sold[strategy] ?? 0;
  const stale = !ended && !!tick && now - tick.published > 20;
  const fakeBid =
    tick && open && !ended && !stale
      ? sellValue(open.price, tick.price, strategy, sold)
      : null;
  async function act(step: "start" | "copy" | "exit" | "rival" | "refresh") {
    waiting(true);
    warn("");
    try {
      if (step === "start") key.current = await paperSigner();
      const quote = await getQuote();
      if (step === "start") {
        setOpen(quote);
        setOrders([]);
        setTick(quote);
        return;
      }
      if (!open || !key.current) return;
      if (quote.observed >= open.observed + 60) throw Error("Round closed.");
      if (tick && (quote.published < tick.published || quote.slot < tick.slot))
        throw Error("The reference quote moved backwards.");
      if (step === "refresh") {
        setTick(quote);
        return;
      }
      const actor = step === "rival" ? "script" : key.current.actor;
      const order: PaperOrder = {
        actor,
        side: step === "copy" ? "copy" : "exit",
        strategy,
        quote,
      };
      const proof =
        step === "rival"
          ? undefined
          : await key.current.sign(open, order, orders.length + 1);
      const next = [...orders, { ...order, proof }];
      if (step === "copy")
        next.push({
          actor: "script",
          side: "copy",
          strategy,
          quote,
          proof: undefined,
        });
      replayMarket(open, next, quote.observed);
      if (clock() >= open.observed + 60)
        throw Error("The signature arrived after the deadline.");
      setTick(quote);
      setOrders(next);
    } catch {
      warn(
        "Could not accept this action. Check the ER connection, price freshness and Ed25519 support. Retry before time runs out.",
      );
    } finally {
      waiting(false);
    }
  }
  const rate = (q: Quote) =>
    "$" +
    String(q.price / 100000000n) +
    "." +
    String(q.price % 100000000n).padStart(8, "0");
  return (
    <Frame
      left={
        <>
          <div className="eyebrow">MagicBlock Devnet US · SOL/USD · feed 6</div>
          <h2>{tick ? rate(tick) : "60 seconds"}</h2>
          {tick && open ? (
            <>
              <p>
                Opening reference {rate(open)}. Last sample published at{" "}
                {utc(tick.published)}.
                {!ended &&
                  (stale
                    ? " Price is stale. Update to see a bid."
                    : " Each action fetches a new observation.")}
              </p>
              <div className="lab-split">
                <b>
                  {sale
                    ? "Round finished"
                    : ended
                      ? "Time expired"
                      : remaining + "s left"}
                </b>
                {!ended && (
                  <button disabled={busy} onClick={() => void act("refresh")}>
                    Update price <RefreshCw />
                  </button>
                )}
              </div>
              <Meter
                n={8 - sold}
                max={8}
                name={strategy + " sell units left"}
              />
              {!ended && (
                <p>
                  Next modeled bid {usd(fakeBid)}.{" "}
                  {strategy === "Flash"
                    ? "Only the first sale has a $100.50 base. The rest start at $100."
                    : "First four sales start at $100.20, then $99.95."}
                </p>
              )}
            </>
          ) : (
            <>
              <p>
                Read a live price from MagicBlock. Sign a virtual $100 purchase
                and an early sale with a disposable key in this tab. No wallet
                access, tokens or real trade.
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void act("start")}
              >
                {busy ? "Checking feed…" : "Start timed practice"}
              </button>
            </>
          )}
          <details>
            <summary>Inspect reference feed</summary>
            <code>{source.feed}</code>
            <p>
              Scale 10⁻⁸ USD. Confidence{" "}
              {tick ? tick.confidence.toString() + " raw units" : "unavailable"}
              . Zero means no spread information. The RPC supplies price only.
              Mirage models every depth level.
            </p>
          </details>
          {error && !ended && <p role="alert">{error}</p>}
        </>
      }
      right={
        <>
          <div className="eyebrow">Paper account · $10,000</div>
          {seat ? (
            <>
              <h2>
                {seat.status === "closed"
                  ? "Position closed"
                  : seat.status === "unresolved"
                    ? "No exit recorded"
                    : strategy + " · one unit"}
              </h2>
              <Result
                entry={seat.entry}
                exit={seat.exit}
                net={seat.net}
                strategy={seat.strategy}
              />
              {rival?.status === "closed" ? (
                <p>The scripted rival sold first at {usd(rival.exit)}.</p>
              ) : sale ? (
                <p>
                  You sold first. The replay stops at your exit with the
                  scripted rival still holding.
                </p>
              ) : null}
              {!ended && (
                <>
                  {rival?.status === "open" && (
                    <p>
                      A scripted rival joined behind you. Sell first, or let the
                      rival take one bid and compare the next price.
                    </p>
                  )}
                  <div className="lab-row">
                    <button
                      disabled={busy}
                      className="primary"
                      onClick={() => void act("exit")}
                    >
                      Sign early exit
                    </button>
                    {rival?.status === "open" && (
                      <button disabled={busy} onClick={() => void act("rival")}>
                        Simulate rival sale
                      </button>
                    )}
                  </div>
                </>
              )}
              <ol>
                {orders.map((o, i) => (
                  <li key={i}>
                    {o.actor === "script" ? "Script" : "You · signed"} ·{" "}
                    {o.side} · {utc(o.quote.observed)}
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <p>
                Reference moves shift the bids by up to ±5%. Either strategy can
                enter once, for one unit. Fees are zero. No valid exit by the
                deadline means no score.
              </p>
              <div className="lab-row">
                {strategies.map((s) => (
                  <button
                    key={s}
                    disabled={busy || ended}
                    aria-pressed={s === strategy}
                    onClick={() => select(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {open && !ended && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void act("copy")}
                >
                  Sign {strategy} copy
                </button>
              )}
              {ended && <p role="status">Expired without an entry.</p>}
            </>
          )}
          {ended && (
            <div className="lab-row">
              <button
                disabled={busy}
                onClick={() => {
                  setOpen(null);
                  setOrders([]);
                  setTick(null);
                  select("Flash");
                  warn("");
                  key.current = null;
                }}
              >
                Reset
              </button>
              <Export
                mode="market"
                data={{ source, open, orders, result, snapshotAt: now }}
              />
            </div>
          )}
          <Ranked mode={2} />
        </>
      }
    />
  );
}

type Saved = Awaited<ReturnType<typeof commit>>;
const publicGuide =
  "https://github.com/AtharvDhiman/Mirage/blob/magicblock-arena/";
function PrivateReplay() {
  const [expired, change] = useState(false);
  const [state, mark] = useState<
    "idle" | "reading" | "match" | "unavailable" | "different"
  >("idle");
  const record = expired ? timedOut : completed;
  const name = expired ? "private-timeout.json" : "private.json";
  const busy = state === "reading";
  async function replay() {
    mark("reading");
    try {
      const { replayPublicRecord } = await import(
        "../../../../packages/arena-lab/privateRoom"
      );
      await replayPublicRecord(record);
      mark("match");
    } catch (error) {
      mark(
        error instanceof Error &&
          /public (outcome|room|seat)|replay|wrong network|different rooms/i.test(
            error.message,
          )
          ? "different"
          : "unavailable",
      );
    }
  }
  return (
    <Frame
      left={
        <>
          <div className="eyebrow">
            <LockKeyhole size={15} />
            MagicBlock · private ER
          </div>
          <h2>Before the reveal</h2>
          <p>
            Two test wallets signed into MagicBlock’s trusted execution
            environment. An independent spectator signed in to check what was
            visible.
          </p>
          <div
            className="lab-row"
            role="group"
            aria-label="Public Devnet records"
          >
            {[false, true].map((v) => (
              <button
                key={String(v)}
                aria-pressed={v === expired}
                disabled={busy}
                onClick={() => {
                  if (v !== expired) {
                    change(v);
                    mark("idle");
                  }
                }}
              >
                {v ? "Timeout" : "Completed match"}
              </button>
            ))}
          </div>
          <div className="lab-private-access">
            <div>
              <strong>Recorded access</strong>
              <span>Card A</span>
              <span>Card B</span>
            </div>
            {["Seat A", "Seat B", "Spectator"].map((role, i) => (
              <div key={role}>
                <span>{role}</span>
                {[0, 1].map((seat) => (
                  <span key={seat} data-visible={i === seat}>
                    {i === seat ? "Visible" : "Hidden"}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <p>
            {expired
              ? "Both cards were protected. No pick was accepted before the five-minute deadline."
              : "The same access held after both picks were locked. The spectator received neither pick instructions nor logs."}
          </p>
          <small>
            These observations came from the signed test. The public replay can
            only check what was released later.
          </small>
          <p>
            <a
              href={publicGuide + "evidence/arena/" + name}
              target="_blank"
              rel="noreferrer"
            >
              Test record ↗
            </a>{" "}
            ·{" "}
            <a
              href={publicGuide + "docs/arena/LAB.md#hidden-picks"}
              target="_blank"
              rel="noreferrer"
            >
              Signed CLI guide ↗
            </a>
          </p>
        </>
      }
      right={
        <>
          <div className="eyebrow">After publication · Solana Devnet</div>
          <h2>{expired ? "Neither seat scored." : "Both picked Harbor."}</h2>
          <p>
            {expired
              ? "The program cleared the cards and published an expired round."
              : "Harbor had room for both players at $100. Each exited at $100.20. The amounts are simulated."}
          </p>
          <div className="lab-private-pair">
            {record.cards.map((card, i) => {
              const result = record.pair.results[i];
              return (
                <div key={card}>
                  <a
                    href={
                      "https://explorer.solana.com/address/" +
                      card +
                      "?cluster=devnet"
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Card {i ? "B" : "A"} ↗
                  </a>
                  <strong>
                    {result ? "+" + usd(BigInt(result.net)) : "Void"}
                  </strong>
                  <small>
                    {result
                      ? result.strategy + " · rank " + result.rank
                      : "Expired"}
                  </small>
                </div>
              );
            })}
          </div>
          <p>
            Read both finalized cards directly from Devnet and check them
            against the recorded result. No wallet or signature required.
          </p>
          <div className="lab-row">
            <button
              className="primary"
              disabled={busy}
              onClick={() => void replay()}
            >
              <ShieldCheck />
              {busy
                ? "Reading Devnet…"
                : state === "match"
                  ? "Verify again"
                  : "Verify on Devnet"}
            </button>
            <button
              onClick={() =>
                save(
                  name,
                  new Blob([JSON.stringify(record, null, 2) + "\n"], {
                    type: "application/json",
                  }),
                )
              }
            >
              <FileDown />
              Save record
            </button>
          </div>
          <p role="status" className="lab-private-status" data-state={state}>
            {state === "match"
              ? expired
                ? "Verified on Devnet. Both cards expired with no picks or scores."
                : "Verified on Devnet. Both wallets, picks, ranks and simulated gains match the replay."
              : state === "reading"
                ? "Checking the network, account owners and room…"
                : state === "different"
                  ? "Verification failed. The outcome or room differs from the record."
                  : state === "unavailable"
                    ? "Could not verify both cards. Check your network and retry."
                    : "Saved test record · 21 Dec 2026 · awaiting a live check"}
          </p>
        </>
      }
    />
  );
}

function Sealed() {
  const [publicView, selectView] = useState(false);
  const [game, setGame] = useState<{
    room: string;
    seat: "A" | "B";
    solo: boolean;
  } | null>(null);
  const [code, edit] = useState(""),
    [msg, tell] = useState(""),
    [busy, wait] = useState(false);
  const [mine, remember] = useState<Commitment | null>(null);
  const [theirs, accept] = useState<Commitment | null>(null);
  const [picks, show] = useState<{ A: Strategy; B: Strategy } | null>(null);
  const [attestation, setStatus] = useState(""),
    [probing, setProbing] = useState(false);
  const own = useRef<Saved | null>(null),
    bot = useRef<Saved | null>(null);
  const now = useNow(!!game && !picks, game ? expires(game.room) : undefined);
  const expired = !!game && !picks && now >= expires(game.room);
  function reset() {
    setGame(null);
    edit("");
    tell("");
    remember(null);
    accept(null);
    show(null);
    own.current = null;
    bot.current = null;
  }
  async function begin(solo: boolean, join = false) {
    wait(true);
    tell("");
    try {
      const room = join ? code.trim() : newRound(clock());
      if (expires(room) <= clock() || expires(room) > clock() + 120)
        throw Error("Check the room code and time.");
      let other: Saved | null = null;
      if (solo)
        other = await commit(
          room,
          "B",
          crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? "Flash" : "Harbor",
          clock(),
        );
      bot.current = other;
      accept(other?.commitment ?? null);
      setGame({ room, seat: join ? "B" : "A", solo });
      edit("");
    } catch {
      tell("Use a current room code. The room may have expired.");
    } finally {
      wait(false);
    }
  }
  async function seal(strategy: Strategy) {
    if (!game || own.current) return;
    wait(true);
    tell("");
    try {
      const packet = await commit(game.room, game.seat, strategy, clock());
      own.current = packet;
      remember(packet.commitment);
    } catch {
      tell("Could not commit. Use HTTPS before the deadline.");
    } finally {
      wait(false);
    }
  }
  async function receive() {
    if (!game || !mine || !own.current) return;
    tell("");
    wait(true);
    try {
      const other = game.seat === "A" ? "B" : "A";
      if (!theirs) {
        const next = {
          room: game.room,
          seat: other,
          hash: code.trim(),
        } as Commitment;
        if (next.hash === mine.hash) {
          tell(
            "That is your own commitment. Paste the code from seat " +
              other +
              ".",
          );
          return;
        }
        if (game.seat === "A") lock(mine, next, clock());
        else lock(next, mine, clock());
        accept(next);
        edit("");
        return;
      }
      const [choice, salt, extra] = code.trim().split(".");
      if (extra !== undefined) throw Error();
      const theirReveal =
        bot.current?.reveal ??
        ({ room: game.room, seat: other, choice, salt } as Reveal);
      const a = game.seat === "A";
      const pair = a
        ? lock(mine, theirs, clock())
        : lock(theirs, mine, clock());
      show(
        await verifyPicks(
          pair,
          a ? own.current.reveal : theirReveal,
          a ? theirReveal : own.current.reveal,
          clock(),
        ),
      );
      edit("");
    } catch {
      tell(
        "Wrong code, changed pick or expired window. Check the other seat’s message.",
      );
    } finally {
      wait(false);
    }
  }
  async function probe() {
    setProbing(true);
    setStatus("Validating the TEE attestation…");
    try {
      const { attest, privateAvailable } = await import(
        "../../../../packages/arena-lab/private"
      );
      await attest();
      const ready = await privateAvailable().catch(() => null);
      setStatus(
        "TEE attestation and validator match. " +
          (ready === null
            ? "Program status unavailable."
            : ready
              ? "The private program is executable on Solana Devnet. Practice uses local commitments."
              : "The program is unavailable on Solana Devnet."),
      );
    } catch {
      setStatus(
        "TEE attestation unavailable. The local round remains independent.",
      );
    } finally {
      setProbing(false);
    }
  }
  return (
    <>
      {!game && (
        <div
          className="lab-row lab-private-nav"
          role="group"
          aria-label="Hidden picks mode"
        >
          <button
            disabled={busy}
            aria-pressed={!publicView}
            onClick={() => selectView(false)}
          >
            Play practice
          </button>
          <button
            disabled={busy}
            aria-pressed={publicView}
            onClick={() => selectView(true)}
          >
            <ShieldCheck />
            Replay Devnet match
          </button>
        </div>
      )}
      {publicView ? (
        <PrivateReplay />
      ) : (
        <Frame
          left={
            <>
              <div className="eyebrow">Commit and reveal · practice</div>
              {!game ? (
                <>
                  <h2>Two seats. One reveal.</h2>
                  <p>
                    Play a scripted seat or trade codes with another browser.
                    Both choices stay in memory until both commitments are
                    locked. You have 120 seconds to finish. A refresh discards
                    your pick.
                  </p>
                  <div className="lab-row">
                    <button
                      className="primary"
                      onClick={() => void begin(true)}
                      disabled={busy}
                    >
                      Play a bot
                    </button>
                    <button onClick={() => void begin(false)} disabled={busy}>
                      Host by code
                    </button>
                  </div>
                  <label>
                    Join by code
                    <input
                      maxLength={44}
                      value={code}
                      placeholder="Room code"
                      onChange={(e) => {
                        edit(e.target.value);
                        tell("");
                      }}
                    />
                  </label>
                  <button
                    disabled={busy || !code.trim()}
                    onClick={() => void begin(false, true)}
                  >
                    Join as B
                  </button>
                </>
              ) : (
                <>
                  <h2>
                    Seat {game.seat} ·{" "}
                    {picks
                      ? "Revealed"
                      : expired
                        ? "Timed out"
                        : expires(game.room) - now + "s"}
                  </h2>
                  {expired ? (
                    <p>No score. Both commitments and reveals are required.</p>
                  ) : picks ? (
                    <>
                      {!game.solo && own.current && (
                        <label>
                          Share your reveal with the other seat
                          <input
                            readOnly
                            value={
                              own.current.reveal.choice +
                              "." +
                              own.current.reveal.salt
                            }
                            onFocus={(e) => e.currentTarget.select()}
                          />
                          Keep this round open until the other seat has verified
                          your reveal.
                        </label>
                      )}
                      {(["A", "B"] as const).map((seat, i) => {
                        const choice = picks[seat];
                        const fill = forecast(
                          choice,
                          (choice === "Flash" ? 7 : 0) +
                            (i === 1 && picks.A === choice ? 1 : 0),
                        );
                        return (
                          <div key={seat}>
                            <h3>
                              Seat {seat} · {choice} ·{" "}
                              {game.seat === seat
                                ? "You"
                                : game.solo
                                  ? "Bot"
                                  : "Opponent"}
                            </h3>
                            <Result
                              entry={fill.entry!.gross}
                              exit={fill.exit!.gross}
                              net={fill.net}
                              rank={fill.rank}
                            />
                          </div>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      {!game.solo && (
                        <label>
                          Room code
                          <input
                            readOnly
                            value={game.room}
                            onFocus={(e) => e.currentTarget.select()}
                          />
                        </label>
                      )}
                      {!mine ? (
                        <Choice
                          onPick={(s) => void seal(s)}
                          disabled={busy}
                          verb="Lock"
                        />
                      ) : game.solo ? (
                        <button
                          className="primary"
                          onClick={() => void receive()}
                          disabled={busy}
                        >
                          Verify and reveal both
                        </button>
                      ) : (
                        <>
                          <label>
                            {theirs
                              ? "Share your reveal with the other seat"
                              : "Send your commitment to the other seat"}
                            <input
                              readOnly
                              value={
                                theirs && own.current
                                  ? own.current.reveal.choice +
                                    "." +
                                    own.current.reveal.salt
                                  : mine.hash
                              }
                              onFocus={(e) => e.currentTarget.select()}
                            />
                          </label>
                          <label>
                            {theirs ? "Other reveal" : "Other commitment"}
                            <input
                              maxLength={80}
                              value={code}
                              disabled={busy}
                              onChange={(e) => {
                                edit(e.target.value);
                                tell("");
                              }}
                            />
                          </label>
                          <button
                            className="primary"
                            disabled={busy || !code.trim()}
                            onClick={() => void receive()}
                          >
                            {theirs ? "Verify both" : "Bind commitments"}
                          </button>
                        </>
                      )}
                    </>
                  )}
                  <button disabled={busy} onClick={reset}>
                    {picks || expired ? "New round" : "Leave round"}
                  </button>
                </>
              )}
              {msg && !expired && <p role="alert">{msg}</p>}
            </>
          }
          right={
            <>
              <div className="eyebrow">Two salted commitments</div>
              <h2>Seven Flash orders are in.</h2>
              <p>
                One $100 unit remains. The next costs $101. Both sell at
                $100.50. Harbor starts empty and earns $0.20. Ties in strategy
                follow seat order A then B.
              </p>
              <p>
                The other player can withhold their reveal and void practice.
                Never send a reveal before receiving their commitment.
              </p>
              {theirs && (
                <>
                  <b>Other commitment</b>
                  <code>{theirs.hash}</code>
                </>
              )}
              {mine && (
                <>
                  <b>Your commitment</b>
                  <code>{mine.hash}</code>
                </>
              )}
              <p>
                Practice stays in your browser. The Devnet replay shows a
                separate signed match. You can also check MagicBlock’s trusted
                execution environment (TEE).
              </p>
              <button disabled={probing} onClick={() => void probe()}>
                <LockKeyhole />
                Check TEE
              </button>
              {attestation && <p role="status">{attestation}</p>}
            </>
          }
        />
      )}
    </>
  );
}

export function Lab({ mode }: { mode: Mode }) {
  return (
    <div className="lab">
      <div className="eyebrow">
        {mode === "sealed" ? "Unranked" : "Practice"} · no awards or real orders
      </div>
      <h1>{copy[mode][0]}</h1>
      <p className="lab-lede">{copy[mode][1]}</p>
      <nav aria-label="Practice labs">
        {(Object.keys(copy) as Mode[]).map((k) => (
          <a
            href={"#/arena/" + k}
            key={k}
            aria-current={k === mode ? "page" : undefined}
          >
            {copy[k][0]}
          </a>
        ))}
      </nav>
      {mode === "market" ? (
        <Market />
      ) : mode === "random" ? (
        <Draw />
      ) : mode === "sealed" ? (
        <Sealed />
      ) : mode === "ai" ? (
        <Tree />
      ) : (
        <Historical />
      )}
      <a href="#/arena">← Arena home</a>
    </div>
  );
}
