import { createRoot } from "react-dom/client";
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  CircleHelp,
  Clock3,
  MoveRight,
  ScanLine,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/manrope/index.css";
import {
  crowd,
  money,
  practice,
  quote,
  sequence,
  type Mode,
} from "../../../../packages/arena";
import {
  arenaRoute,
  practiceUrl,
  verifyReceipt,
  type Recipe,
} from "../../../../packages/arena/receipt";
import { Lanes, Outcome, Rules } from "./view";
import "./arena.css";

const Lab = lazy(() => import("./Lab").then((m) => ({ default: m.Lab })));
const Network = lazy(() =>
  import("./Network").then((m) => ({ default: m.Network })),
);
const Local = lazy(() => import("./Local").then((m) => ({ default: m.Local })));
const Proof = lazy(() => import("./Proof").then((m) => ({ default: m.Proof })));
const legacy = document.documentElement.hasAttribute("data-isolated")
  ? "../"
  : "./";
const loopback = location.hostname === "127.0.0.1";
const routes = [
  ["Ninth follower", "practice"],
  ["Devnet rooms", "create"],
  ["Join or watch", "join"],
  ...(loopback ? [["Signed local table", "local"]] : []),
  ["Standings", "standings"],
  ["Devnet proof", "proof"],
  ["Verify a receipt", "verify"],
  ["Timed market", "market"],
  ["Random scenarios", "random"],
  ["Hidden choices", "sealed"],
  ["Strategy lab", "ai"],
  ["Historical replay", "history"],
];
function Deck({
  rank,
  focus,
}: {
  rank: number;
  focus: (rank: number) => void;
}) {
  const order = practice("Flash", rank === 8 ? "early" : "late").find(
    (o) => !o.simulated,
  )!;
  const cost = order.fill.entry!.gross;
  return (
    <div className="ar-deck">
      <svg viewBox="0 0 540 330" aria-hidden="true">
        <defs>
          <linearGradient id="warm" x2=".8" y2="1">
            <stop stopColor="#ffdfbd" />
            <stop offset="1" stopColor="#bf8451" />
          </linearGradient>
          <linearGradient id="cold" x2="1" y2="1">
            <stop stopColor="#d3efff" />
            <stop offset="1" stopColor="#668ca9" />
          </linearGradient>
          <linearGradient id="sheen" x2=".3" y2="1">
            <stop stopColor="#fff" stopOpacity=".36" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g stroke="#bde1ff" strokeOpacity=".12" fill="none">
          {Array.from({ length: 15 }, (_, i) => (
            <path
              key={i}
              d={
                "M" +
                (-290 + i * 60) +
                " 325l480 -249 M" +
                i * 65 +
                " 338l-480 -249"
              }
            />
          ))}
        </g>
        {Array.from({ length: 12 }, (_, i) => 12 - i).map((n) => {
          const x = 28 + (n - 1) * 39,
            y = 206 - (n - 1) * 14 - (n >= 9 ? 36 : 0);
          const active = n === rank;
          const accent = n >= 9 ? "#bbe0fa" : "#fac996";
          return (
            <g key={n} transform={"translate(" + x + " " + y + ")"}>
              <path
                d="M-23 66l60 33 67-36 -63-33z"
                fill="#090a0b"
                opacity=".35"
              />
              <g className={active ? "ar-up" : ""}>
                <path
                  d="M-12 17l57 29v50l-57-31z"
                  fill={
                    active
                      ? "url(#" + (n >= 9 ? "cold" : "warm") + ")"
                      : "#34353a"
                  }
                  stroke={accent}
                  strokeOpacity=".64"
                />
                <path
                  d="M45 46l48-24v47L45 96z"
                  fill={active ? (n >= 9 ? "#56728a" : "#916140") : "#1e1e22"}
                  stroke={accent}
                  strokeOpacity=".45"
                />
                <path
                  d="M-12 17L38 -8l55 30-48 24z"
                  fill={active ? accent : "#414145"}
                  stroke={accent}
                />
                <path d="M-12 17L38 -8l55 30-48 24z" fill="url(#sheen)" />
                <text
                  x="39"
                  y="24"
                  textAnchor="middle"
                  fill={active ? "#19191c" : accent}
                  fontSize="15"
                  fontWeight="600"
                >
                  {n}
                </text>
                {active && (
                  <path
                    d="M35 -19v-33m-4 4 4-4 4 4"
                    fill="none"
                    stroke={accent}
                    strokeWidth="1.8"
                  />
                )}
              </g>
            </g>
          );
        })}
      </svg>
      <div className="ar-row">
        <div className="ar-options">
          {[8, 9].map((n) => (
            <button key={n} aria-pressed={rank === n} onClick={() => focus(n)}>
              #{n}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          <small>BUY {money(cost)}</small>{" "}
          <strong className={rank === 8 ? "warm" : "cool"}>
            {money(order.fill.net, true)}
          </strong>
        </div>
      </div>
    </div>
  );
}
function Home() {
  const [rank, focus] = useState(9);
  return (
    <>
      <section className="ar-hero">
        <div>
          <p className="eyebrow">
            <span className="ar-dot" /> Mirage Arena · Paper market
          </p>
          <h1>
            Same signal.
            <br />
            <em>Different result.</em>
          </h1>
          <p>
            Seven buyers are ahead of you. One $100 unit remains. Take it before
            the next player or switch books.
          </p>
          <div className="ar-actions">
            <a
              className="primary"
              href={practiceUrl(
                {
                  mode: "ninth",
                  strategy: "Flash",
                  position: rank === 8 ? "early" : "late",
                },
                "practice",
              )}
            >
              Try in 30 seconds <ArrowRight />
            </a>
            <a className="outline" href="#/arena/create">
              Create room
            </a>
          </div>
          <div className="ar-actions ar-quick">
            <a className="ar-text" href="#/arena/join">
              Join or watch <ArrowUpRight />
            </a>
            <a className="ar-text warm" href="#/arena/proof">
              See both Devnet rounds <ArrowUpRight />
            </a>
          </div>
        </div>
        <Deck rank={rank} focus={focus} />
      </section>
      <div className="ar-tiles">
        <a href={loopback ? "#/arena/local" : "#/arena/create"}>
          <span className="eyebrow">
            01 / {loopback ? "Local multiplayer" : "Solana Devnet"}
          </span>
          <strong>
            Race a friend <ArrowUpRight />
          </strong>
          <span>
            {loopback
              ? "Two browser profiles. One signed order each."
              : "Two test wallets. One signed decision each."}
          </span>
        </a>
        <a href="#/arena/ai">
          <span className="eyebrow">02 / Strategy lab</span>
          <strong>
            Read the depth <ArrowUpRight />
          </strong>
          <span>Inspect a model’s choice before the outcome.</span>
        </a>
        <a href="#/arena/verify">
          <span className="eyebrow">03 / Receipts</span>
          <strong>
            Replay the math <ArrowUpRight />
          </strong>
          <span>Check the prices behind a result.</span>
        </a>
      </div>
    </>
  );
}
function Practice({ preset, replay }: { preset?: Recipe; replay: boolean }) {
  const play = replay ? preset : undefined;
  const [mode, rule] = useState<Mode>(preset?.mode ?? "ninth");
  const [position, place] = useState<Recipe["position"]>(
    preset?.position ?? "late",
  );
  const [strategy, choose] = useState<Recipe["strategy"]>(
    preset?.strategy ?? "Flash",
  );
  const [explain, more] = useState(false);
  const at = mode === "ninth" ? 1 : 27000;
  const before = sequence([
    ...crowd(mode, 0, at),
    ...(position === "late"
      ? [{ player: "Pace", simulated: true, strategy: "Flash" as const, at }]
      : []),
  ]);
  const next = quote(before, strategy).next;
  if (play)
    return (
      <Outcome
        orders={practice(play.strategy, play.position, play.mode)}
        player="You"
        play={play}
        retry={() => {
          const nextPosition = play.position === "late" ? "early" : "late";
          location.hash = practiceUrl(
            { ...play, position: nextPosition },
            "practice",
          );
        }}
      />
    );
  return (
    <>
      <div className="ar-heading">
        <div>
          <p className="eyebrow">Practice · Scripted opponent · No rewards</p>
          <h1>Pick your queue.</h1>
        </div>
        <div className="ar-options">
          {(["ninth", "classic"] as Mode[]).map((m) => (
            <button key={m} aria-pressed={m === mode} onClick={() => rule(m)}>
              {m === "ninth" ? "Ninth follower" : "Classic"}
            </button>
          ))}
        </div>
      </div>
      <div className="ar-game">
        <section className="panel ar-book">
          <div className="ar-row">
            <h2>Shared liquidity</h2>
            <span className="eyebrow">
              <Clock3 />
              {mode === "ninth" ? "60" : "33"}s · Paused
            </span>
          </div>
          <p className="ar-note">
            Select Flash or Harbor, choose who acts first, then copy one unit.
          </p>
          <Lanes orders={before} selection={strategy} onPick={choose} />
          <button
            className="ar-explain"
            onClick={() => more(!explain)}
            aria-expanded={explain}
          >
            <CircleHelp /> Why does the last cheap unit matter?
          </button>
          {explain && (
            <p>
              Flash has eight $100 units. The next unit costs $101. Both sell at
              $100.50, so buyer eight earns 50¢ and buyer nine loses 50¢. Harbor
              has its own queue.
            </p>
          )}
        </section>
        <section className="panel ar-control">
          <p className="eyebrow">Your arrival</p>
          <h2>
            {mode === "ninth" ? "Seven Flash buyers" : "Nine buyers per book"}
          </h2>
          <p>
            Pace always picks Flash. Try to earn more than Pace.{" "}
            {strategy === "Harbor"
              ? "Harbor has its own queue, so changing who goes first won’t change either price."
              : mode === "ninth"
                ? "Whoever goes first gets the last $100 unit."
                : "The $100 units sold out before either of you arrived."}
          </p>
          <div className="ar-options">
            <button
              aria-pressed={position === "early"}
              onClick={() => place("early")}
            >
              You first
            </button>
            <button
              aria-pressed={position === "late"}
              onClick={() => place("late")}
            >
              Pace first
            </button>
          </div>
          <div className="ar-row ar-cost" aria-live="polite">
            <span>
              {strategy} #{next.rank}
            </span>
            <strong>{money(next.entry!.gross)}</strong>
          </div>
          <button
            className="primary"
            onClick={() => {
              const decision = { strategy, position, mode };
              // Back restores the actual decision. Refresh replays it from the rules.
              history.replaceState(
                history.state,
                "",
                practiceUrl(decision, "practice"),
              );
              location.hash = practiceUrl(decision);
            }}
          >
            Copy {strategy} <ArrowRight />
          </button>
          <p className="ar-note">
            One simulated unit · $10,000 paper equity. The clock stays paused
            until you choose. Both fills exit immediately in this walkthrough.
          </p>
        </section>
      </div>
      <Rules mode={mode} />
    </>
  );
}
function Verify() {
  const [result, set] = useState<Awaited<ReturnType<typeof verifyReceipt>>>();
  const request = useRef(0);
  const [msg, warn] = useState("");
  return (
    <>
      <div className="ar-heading">
        <h1>Check a replay.</h1>
      </div>
      <div className="panel">
        <label>
          Local or practice receipt · JSON up to 100 kB
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const token = ++request.current;
              set(undefined);
              warn("Checking the receipt…");
              try {
                if (file.size > 100000) throw Error();
                const checked = await verifyReceipt(await file.text());
                if (token !== request.current) return;
                set(checked);
                warn("");
              } catch {
                if (token !== request.current) return;
                warn(
                  "Receipt mismatch or invalid file. Local Arena receipts only.",
                );
              }
            }}
          />
        </label>
        <p role="status">
          {msg ||
            (result &&
              "Local replay only. " +
                result.detail +
                " No chain verification.")}
        </p>
        <a href="#/arena/join">
          Inspect a Devnet room <ArrowUpRight />
        </a>
      </div>
      {result && (
        <Outcome
          key={request.current}
          orders={result.orders}
          play={result.play}
          player={"entries" in result.play ? undefined : "You"}
          source={result.source}
        />
      )}
    </>
  );
}
function Screen({ hash }: { hash: string }) {
  const route = arenaRoute(hash);
  if (!route)
    return (
      <section className="panel">
        <h1>Invalid invite.</h1>
        <p>Use a full room link from the host.</p>
        <a href="#/arena">Return to Arena</a>
      </section>
    );
  const { name, id } = route;
  switch (name) {
    case "home":
      return <Home />;
    case "proof":
      return <Proof />;
    case "verify":
      return <Verify />;
    case "practice":
    case "replay":
      return <Practice preset={route.play} replay={name === "replay"} />;
    case "local":
    case "room":
    case "spectate":
      return <Local id={id} watch={name === "spectate"} />;
    case "ai":
    case "market":
    case "random":
    case "sealed":
    case "history":
      return <Lab mode={name} />;
    case "create":
    case "join":
    case "watch":
    case "play":
    case "standings":
      return <Network view={name} room={id} preset={route.preset} />;
  }
}
class Recover extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  render() {
    return this.state.bad ? (
      <section className="panel" role="alert">
        This view could not load. Check your connection.{" "}
        <button onClick={() => location.reload()}>Retry</button>
        <a href="#/arena">Return home</a>
      </section>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const [hash, route] = useState(() => location.hash || "#/arena");
  useEffect(() => {
    const nav = () => {
      if (location.hash && !location.hash.startsWith("#/arena")) {
        location.replace(legacy + location.hash);
        return;
      }
      route(location.hash || "#/arena");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", nav);
    return () => window.removeEventListener("hashchange", nav);
  }, []);
  useEffect(() => {
    document
      .querySelector<HTMLElement>(".ar-screen")
      ?.focus({ preventScroll: true });
  }, [hash]);
  return (
    <main className="arena">
      <header className="ar-row">
        <a className="ar-brand" href="#/arena">
          <svg
            viewBox="0 0 42 36"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
          >
            <path d="M1 30L13 5l8 16L29 5l12 25M6 31l7-15 8 16 8-16 7 15M11 33l2-5 4 7m8 0 4-7 2 5" />
          </svg>
          Mirage <span>Arena</span>
        </a>
        <nav>
          <a href="#/arena/practice">Practice</a>
          <a href="#/arena/standings">Standings</a>
          <a href={legacy + "#/lens"}>
            <ScanLine />
            Lens
          </a>
          <details
            key={hash}
            onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}
          >
            <summary>
              Menu <ArrowDownRight />
            </summary>
            <div
              onClick={(event) => {
                if ((event.target as Element).closest("a")) {
                  const menu = event.currentTarget.closest("details");
                  if (menu) menu.open = false;
                }
              }}
            >
              {routes.map(([text, path]) => (
                <a key={path} href={"#/arena/" + path}>
                  {text}
                  <ChevronRight />
                </a>
              ))}
            </div>
          </details>
        </nav>
      </header>
      <div className="ar-screen" key={hash} tabIndex={-1}>
        <Recover>
          <Suspense fallback={<p role="status">Opening this mode…</p>}>
            <Screen hash={hash} />
          </Suspense>
        </Recover>
      </div>
      <details className="ar-why">
        <summary>
          Why MagicBlock? <MoveRight />
        </summary>
        <p>
          A ranked room delegates one shared queue to a MagicBlock Ephemeral
          Rollup. The order accepted there decides who gets a scarce unit. A
          returned, finalized Solana result determines eligibility for a Devnet
          collectible. Open a room to inspect its status. Practice and local
          tables never delegate or mint.
        </p>
      </details>
      <footer>
        <a href={legacy + "#/mirage"}>Mirage story</a>
        <a href={legacy + "#/compare"}>Compare</a>
        <a href="https://github.com/AtharvDhiman/Mirage/tree/magicblock-arena">
          Source
        </a>
        <a href="./ARENA-NOTICES.txt">Licenses</a>
        {routes
          .filter(
            ([, path]) =>
              !["practice", "create", "join", "local"].includes(path),
          )
          .map(([text, path]) => (
            <a key={path} href={"#/arena/" + path}>
              {text}
            </a>
          ))}
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
