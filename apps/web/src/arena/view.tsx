import { useState, useRef, useEffect } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Flag,
  MoveRight,
  RotateCcw,
} from "lucide-react";
import {
  alternate,
  balance,
  eligible,
  money,
  quote,
  results,
  short,
  strategies,
  type Order,
  type Mode,
  type Room,
} from "../../../../packages/arena";
import {
  practiceUrl,
  receipt,
  type Recipe,
} from "../../../../packages/arena/receipt";
import type { Strategy } from "../../../../packages/engine";
declare const __REVISION__: string;
export function save(name: string, data: Blob) {
  const anchor = document.createElement("a");
  anchor.download = name;
  anchor.href = URL.createObjectURL(data);
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 5000);
}
export function CopyLink({
  hash,
  label = "Copy link",
}: {
  hash: string;
  label?: string;
}) {
  const [msg, show] = useState("");
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => show(""), 6000);
    return () => clearTimeout(t);
  }, [msg]);
  const url = hash.startsWith("#")
    ? location.origin + location.pathname + hash
    : hash;
  return (
    <>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            show("Copied");
          } catch {
            show(url);
          }
        }}
      >
        {msg === "Copied" ? <Check /> : <Copy />}
        {msg === "Copied" ? msg : label}
      </button>
      {msg && msg !== "Copied" && (
        <input
          readOnly
          value={msg}
          aria-label="Copy manually"
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}
export function Rules({ mode }: { mode: Mode }) {
  return (
    <details className="ar-rules">
      <summary>How this round works</summary>
      <p>
        Start with $10,000 in paper equity. Commit to one unit on one book. The
        cap is $101.00, with zero fees. No real order is placed.{" "}
        {mode === "ninth"
          ? "Seven scripted Flash buyers enter first. No more crowd orders arrive."
          : "Every three seconds from second 3 to 57, one scripted Flash buyer and then one Harbor buyer enter before any player at the same instant."}
      </p>
      <p>
        The queue closes after 60 seconds or when everyone has copied. The
        one-hour exit is compressed into a single sale per fill in queue order.
        A miss has no realized score. Net equals sale proceeds less cost and
        fees.
      </p>
      <p>
        Ranked trophies require two distinct participating wallets and a closed
        positive net. Highest net wins. Ties follow accepted order, then wallet
        address. No trophy for local or simulated play.
      </p>
    </details>
  );
}
export function Lanes({
  orders,
  selection,
  onPick,
}: {
  orders: Order[];
  selection: Strategy;
  onPick?: (name: Strategy) => void;
}) {
  return (
    <div className="ar-lanes" aria-label="Finite price levels">
      {strategies.map((name) => {
        const q = quote(orders, name);
        const row = (
          <>
            <span className="ar-row">
              <b>{name}</b>
              <span>Next #{q.used + 1}</span>
            </span>
            <span className="ar-depth">
              {q.depth.map(({ price, units, remaining }, i) => (
                <span
                  className="ar-level"
                  key={String(price)}
                  style={{ flex: units }}
                >
                  <span className="ar-sticks" aria-hidden="true">
                    {Array.from({ length: Math.min(units, 20) }, (_, j) => (
                      <i
                        key={j}
                        className={
                          j <
                          Math.ceil(
                            ((units - remaining) * Math.min(units, 20)) / units,
                          )
                            ? "gone"
                            : i === 0 && name === "Flash" && j === 7
                              ? "last"
                              : i === 1 && name === "Flash" && j === 0
                                ? "jump"
                                : ""
                        }
                      />
                    ))}
                  </span>
                  <span>
                    {money(price)}
                    <small>
                      {remaining} / {units} left
                    </small>
                  </span>
                </span>
              ))}
            </span>
            <span className="ar-row ar-quote">
              <span>{q.available} units within cap</span>
              <strong>
                {q.next?.entry ? money(q.next.entry.gross) : "No fill"}
              </strong>
            </span>
          </>
        );
        const css = "ar-lane " + name + (name === selection ? " selected" : "");
        return onPick ? (
          <button
            className={css}
            key={name}
            onClick={() => onPick(name)}
            aria-pressed={selection === name}
          >
            {row}
          </button>
        ) : (
          <div key={name} className={css}>
            {row}
          </div>
        );
      })}
    </div>
  );
}

function description(o: Order) {
  const f = o.fill;
  if (!f.entry)
    return "The next full unit exceeded the cap. No position opened.";
  if (!f.exit)
    return "There was no complete exit. The open unit has no realized net.";
  const level = quote([], o.strategy).depth[0];
  return (
    (f.rank > level.units
      ? "Buyer " +
        level.units +
        " took the last " +
        money(level.price) +
        " unit. "
      : "") +
    "Rank " +
    f.rank +
    " paid " +
    money(f.entry.gross) +
    " and sold at " +
    money(f.exit.gross) +
    "."
  );
}
function card(orders: Order[], focus: Order, local: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#202226";
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = "#ffca96";
  ctx.font = "bold 28px Arial";
  ctx.fillText("M I R A G E    /    A R E N A", 68, 86);
  ctx.fillStyle = "#f5f2ea";
  ctx.font = "68px Arial";
  ctx.fillText(
    focus.strategy +
      "   #" +
      focus.fill.rank +
      "    " +
      (focus.fill.net === null ? "Miss" : money(focus.fill.net, true)),
    68,
    224,
  );
  orders.forEach((o, i) => {
    ctx.fillStyle =
      o === focus ? "#fff" : o.strategy === "Flash" ? "#ffca96" : "#b8def3";
    ctx.fillRect(
      68 + (i * 1140) / orders.length,
      350 - (o === focus ? 50 : 0),
      1120 / orders.length - 5,
      o === focus ? 152 : 102,
    );
  });
  ctx.font = "28px Arial";
  ctx.fillStyle = "#f5f2ea";
  ctx.fillText(description(focus), 68, 540, 1140);
  ctx.fillText(
    (local ? "Local signed round" : "Practice") +
      "   /   Simulated USD   /   No collectible",
    68,
    650,
  );
  canvas.toBlob((blob) => {
    if (blob) save("mirage-performance.png", blob);
  });
}
function Matchup({
  you,
  pace,
  select,
}: {
  you: Order;
  pace: Order;
  select: (seq: number) => void;
}) {
  const net = you.fill.net;
  const rivalNet = pace.fill.net;
  if (net === null || rivalNet === null) return null;
  const gap = net - rivalNet;
  return (
    <section className="ar-duel" aria-label="Practice comparison">
      <div>
        <strong>
          {gap === 0n
            ? "Even finish"
            : gap > 0n
              ? "You finished ahead by " + money(gap)
              : "Pace finished ahead by " + money(-gap)}
        </strong>
        <small>
          {you.strategy !== pace.strategy
            ? "Separate queues. Going first doesn’t change these prices."
            : you.fill.entry?.gross === pace.fill.entry?.gross
              ? "Both paid the same price. The last cheap unit was already gone."
              : "Only the first buyer got the last $100 unit."}
        </small>
      </div>
      {[you, pace].map((o) => (
        <button
          key={o.seq}
          onClick={() => select(o.seq)}
          className={o.strategy}
        >
          <span>
            {o.player} · {o.strategy} #{o.fill.rank}
          </span>
          <strong>{money(o.fill.net, true)}</strong>
        </button>
      ))}
    </section>
  );
}
export function Outcome({
  orders,
  player,
  play,
  retry,
  source = __REVISION__,
}: {
  orders: Order[];
  player?: string;
  play: Recipe | Room;
  retry?: () => void;
  source?: string;
}) {
  const self = orders.find((o) => o.player === player);
  const [index, set] = useState(
    () =>
      self?.seq ??
      eligible(orders)?.seq ??
      orders.find((o) => !o.simulated)?.seq ??
      orders.length,
  );
  const current = orders[index - 1];
  const room = "entries" in play;
  const pace = room ? undefined : orders.find((o) => o.player === "Pace");
  const alternative = alternate(orders, index);
  const [whatIf, open] = useState(false);
  const [tab, show] = useState<"All" | "Players" | "Scripted">("All");
  const group = results(
    orders.filter(
      (o) => tab === "All" || (tab === "Players" ? !o.simulated : o.simulated),
    ),
  );
  const timeline = useRef<HTMLDivElement>(null);
  function selectEntry(seq: number) {
    set(seq);
    open(false);
  }
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: "nearest" });
  }, []);
  useEffect(() => {
    const el = timeline.current?.querySelector<HTMLElement>(
      '[aria-current="step"]',
    );
    if (el && timeline.current)
      timeline.current.scrollLeft =
        el.offsetLeft - timeline.current.clientWidth / 2;
  }, [index]);
  const hash = room ? "#/arena/spectate/" + play.id : practiceUrl(play);
  const focus = self ?? (current.simulated ? undefined : current);
  return (
    <div className="ar-outcome">
      <div className="ar-heading">
        <div>
          <p className="eyebrow">
            <Flag /> {room ? "Local signed round" : "Practice"} · Final replay
          </p>
          <h1 ref={title} tabIndex={-1}>
            {self ? "Your result" : "Round replay"}{" "}
            <span className={(self?.fill.net ?? 0n) < 0n ? "warm" : "cool"}>
              {self?.fill.net != null
                ? money(self.fill.net, true)
                : self
                  ? "Miss"
                  : ""}
            </span>
          </h1>
          <p>
            {self
              ? description(self)
              : "Select an entry to follow the consumed liquidity."}
          </p>
        </div>
        {retry && (
          <button className="primary" onClick={retry}>
            <RotateCcw /> Rematch
          </button>
        )}
      </div>
      {self && pace && (
        <Matchup
          you={self}
          pace={pace}
          select={(seq) => {
            selectEntry(seq);
            timeline.current?.scrollIntoView({ block: "nearest" });
            timeline.current
              ?.querySelectorAll("button")
              [seq - 1]?.focus({ preventScroll: true });
          }}
        />
      )}
      <div className="ar-game">
        <section className="panel ar-book">
          <div className="ar-row">
            <h2>Order by order</h2>
            <span className="eyebrow">
              {index} / {orders.length}
            </span>
          </div>
          <div ref={timeline} className="ar-timeline">
            {orders.map((o) => (
              <button
                key={o.seq}
                className={o.strategy}
                aria-current={index === o.seq ? "step" : undefined}
                onClick={() => selectEntry(o.seq)}
                aria-label={
                  "Sequence " +
                  o.seq +
                  ", " +
                  short(o.player) +
                  ", " +
                  o.strategy +
                  " rank " +
                  o.fill.rank
                }
              >
                <b>{o.seq}</b>
                <small>
                  {o === self
                    ? "You"
                    : o === pace
                      ? "Pace"
                      : o.simulated
                        ? "Sim"
                        : "Seat"}
                </small>
              </button>
            ))}
          </div>
          <div
            className={"ar-result-line " + current.strategy}
            aria-live="polite"
          >
            <b>
              {current.strategy} #{current.fill.rank}
            </b>
            <span>{short(current.player)}</span>
            <small>
              {current.fill.net === null
                ? "No fill"
                : money(current.fill.net, true)}
            </small>
          </div>
          <input
            className="ar-scrub"
            aria-label="Replay sequence"
            type="range"
            min={1}
            max={orders.length}
            value={index}
            onChange={(e) => selectEntry(Number(e.target.value))}
          />
          <Lanes orders={orders.slice(0, index)} selection={current.strategy} />
          <p className="ar-note">
            Liquidity after entry {index}. The top quote on each book is for its
            next buyer.
          </p>
        </section>
        <section className="panel ar-facts" aria-live="polite">
          <p className="eyebrow">
            {current.simulated ? "Scripted" : "Participant"} ·{" "}
            {short(current.player)}
          </p>
          <h2>
            {current.strategy} #{current.fill.rank}{" "}
            <span className={(current.fill.net ?? 0n) < 0n ? "warm" : "cool"}>
              {current.fill.outcome === "win" ? "gain" : current.fill.outcome}
            </span>
          </h2>
          <dl>
            {[
              ["Cost", money(current.fill.entry?.gross ?? null)],
              ["Sale", money(current.fill.exit?.gross ?? null)],
              [
                "Fees",
                money(
                  (current.fill.entry?.fee ?? 0n) +
                    (current.fill.exit?.fee ?? 0n),
                ),
              ],
              [
                "Realized net",
                current.fill.net === null
                  ? "No result"
                  : money(current.fill.net, true),
              ],
              ["Paper equity", money(balance + (current.fill.net ?? 0n))],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {alternative && (
            <>
              <button onClick={() => open(!whatIf)} aria-expanded={whatIf}>
                What if {current === self ? "I" : "this player"} chose{" "}
                {alternative.strategy}? <MoveRight />
              </button>
              {whatIf && (
                <p className="ar-note">
                  Hypothetical {alternative.strategy} #{alternative.fill.rank} ·{" "}
                  {alternative.fill.net === null
                    ? "No fill"
                    : money(alternative.fill.net, true)}
                  . Replaces this order against the previous depth. Later
                  choices stay fixed.
                </p>
              )}
            </>
          )}
        </section>
      </div>
      <section className="panel ar-stats">
        <div className="ar-row">
          <h2>Crowd result</h2>
          <div className="ar-options">
            {(["All", "Players", "Scripted"] as const).map((t) => (
              <button key={t} onClick={() => show(t)} aria-pressed={tab === t}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="ar-numbers">
          {[
            ["Group net", money(group.net, true)],
            ["Per close", group.mean === null ? "—" : money(group.mean, true)],
            ["Closed", group.closed],
            ["Misses", group.misses],
            ["Fees", money(group.fees)],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <p className="ar-note">
          One unit per fill. Average uses only closed orders, rounded to cents.
          No ranked score or award.
        </p>
      </section>
      <div className="ar-actions">
        <button
          onClick={() =>
            save(
              "mirage-arena.json",
              new Blob([JSON.stringify(receipt(play, source), null, 2)], {
                type: "application/json",
              }),
            )
          }
        >
          <Download /> Receipt
        </button>
        <button
          disabled={!focus}
          onClick={() => focus && card(orders, focus, room)}
        >
          <Download /> Performance card
        </button>
        <CopyLink hash={hash} label="Share replay" />
        <a href="#/arena/verify">
          Verify receipt <ArrowUpRight />
        </a>
      </div>
    </div>
  );
}
