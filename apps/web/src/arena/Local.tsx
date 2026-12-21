import { useEffect, useRef, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import {
  bytes,
  hex,
  idSchema,
  money,
  quote,
  randomId,
  rules,
  short,
  state,
  type Command,
  type Mode,
  type Room,
  type Signed,
} from "../../../../packages/arena";
import { roomSchema } from "../../../../packages/arena/receipt";
import type { Strategy } from "../../../../packages/engine";
import { CopyLink, Lanes, Outcome, Rules } from "./view";

// A local browser profile can return to its own unranked seat. Only a
// non-exportable WebCrypto key handle lives in IndexedDB, never a Solana key.
async function identity() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const o = indexedDB.open("mirage-local-unranked-v1", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("device");
    o.onsuccess = () => resolve(o.result);
    o.onerror = () => reject(o.error);
  });
  const fresh = (await crypto.subtle.generateKey("Ed25519", false, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const key = await new Promise<CryptoKeyPair>((resolve, reject) => {
    const tx = db.transaction("device", "readwrite");
    const store = tx.objectStore("device");
    const read = store.get("identity");
    read.onsuccess = () => {
      if (!read.result) store.add(fresh, "identity");
    };
    tx.oncomplete = () => resolve(read.result ?? fresh);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  const player = hex(
    new Uint8Array(await crypto.subtle.exportKey("raw", key.publicKey)),
  );
  return {
    player,
    sign: async (command: Command) => ({
      command,
      signature: hex(
        new Uint8Array(
          await crypto.subtle.sign("Ed25519", key.privateKey, bytes(command)),
        ),
      ),
    }),
  };
}
async function request(id: string, entry?: Signed) {
  const url = new URL("./arena-api/" + id, location.href);
  const res = await fetch(url, {
    method: entry ? "POST" : "GET",
    headers: entry ? { "Content-Type": "application/json" } : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
    body: entry ? JSON.stringify(entry) : undefined,
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "Local rooms require the Arena preview server. Practice works on a static site.",
    );
  const json = await res.json();
  if (!res.ok) throw Error(json.error || "Room unavailable.");
  const room = roomSchema.parse(json);
  if (room.id !== id) throw Error("The server returned a different room.");
  state(room);
  return room;
}
export function Local({ id, watch }: { id?: string; watch: boolean }) {
  const [signer, setSigner] = useState<Awaited<ReturnType<typeof identity>>>();
  const [mode, setMode] = useState<Mode>("ninth");
  const [room, setRoom] = useState<Room>();
  const [error, warn] = useState("");
  const [lost, stale] = useState("");
  const [choice, select] = useState<Strategy>("Flash");
  const [busy, pending] = useState(false);
  const [link, input] = useState("");
  const [refresh, retry] = useState(0);
  const unresolved = useRef<Signed | null>(null);
  const round = room ? state(room) : null;
  const player = signer?.player;
  const seated = !!player && round?.seats.includes(player);
  const full =
    !!round && round.seats.length >= (room?.mode === "ninth" ? 2 : 8);
  const ready = !!player && round?.ready.includes(player);
  const accepted = new Map(
    round?.orders
      .filter((o) => !o.simulated)
      .map((o) => [o.player, o] as const),
  );
  const active = player ? accepted.get(player) : undefined;
  const api = location.hostname === "127.0.0.1";
  useEffect(() => {
    if (!watch && api)
      void identity()
        .then(setSigner)
        .catch(() =>
          warn(
            "This browser needs Ed25519 and local storage for device signing. Try a current browser.",
          ),
        );
  }, [watch, api]);
  function update(next: Room) {
    setRoom((old) =>
      old && (old.entries.length > next.entries.length || old.now > next.now)
        ? old
        : next,
    );
    if (
      next.entries.some(
        (item) => item.command.id === unresolved.current?.command.id,
      )
    ) {
      unresolved.current = null;
      warn("");
    }
    stale("");
  }
  useEffect(() => {
    if (!id || !api) return;
    let done = false,
      timer: number,
      fails = 0,
      running = false;
    async function poll() {
      if (done || !id || running) return;
      clearTimeout(timer);
      running = true;
      try {
        const next = await request(id);
        if (!done) update(next);
        fails = 0;
        if (["expired", "closed"].includes(state(next).status)) return;
      } catch (e) {
        if (!done)
          stale(e instanceof Error ? e.message : "Connection interrupted.");
        fails++;
      } finally {
        running = false;
      }
      if (!done)
        timer = window.setTimeout(poll, Math.min(6000, 650 * 2 ** fails));
    }
    void poll();
    window.addEventListener("focus", poll);
    return () => {
      done = true;
      clearTimeout(timer);
      window.removeEventListener("focus", poll);
    };
  }, [id, refresh, api]);
  async function send(action: Command["action"], preset = room?.mode ?? mode) {
    if (!signer || busy) return;
    pending(true);
    warn("");
    let signed = unresolved.current;
    try {
      const roomId = action === "create" ? randomId() : id!;
      if (!signed) {
        signed = await signer.sign({
          scope: rules,
          player: signer.player,
          id: randomId(),
          action,
          room: roomId,
          mode: preset,
        });
        unresolved.current = signed;
      }
      const next = await request(signed.command.room, signed);
      unresolved.current = null;
      if (signed.command.action === "create")
        location.hash = "#/arena/room/" + next.id;
      else update(next);
    } catch (e) {
      // Polling can confirm an accepted signature before a lost POST response times out.
      if (signed && !unresolved.current) return;
      if (!(e instanceof TypeError) && !(e instanceof DOMException))
        unresolved.current = null;
      warn(e instanceof Error ? e.message : "Room unavailable.");
    } finally {
      pending(false);
    }
  }
  const disabled = !signer || busy || !!lost || !!unresolved.current;
  const entry = (val: string, view: "room" | "spectate") => {
    let code = val.trim();
    try {
      const url = new URL(code);
      if (url.origin !== location.origin) throw Error();
      const invite = /^#\/arena\/(room|spectate)\/([a-f0-9]{32})$/.exec(
        url.hash,
      );
      if (invite?.[1] === "spectate") view = "spectate";
      code = invite?.[2] ?? "";
    } catch {
      /* An ID is also accepted. */
    }
    if (!idSchema.safeParse(code).success)
      return warn("Paste a complete local invite or its 32-character room ID.");
    location.hash = "#/arena/" + view + "/" + code;
  };
  if (!api)
    return (
      <div className="panel">
        <h1>Local table</h1>
        <p>
          Start the local preview server for signed browser rooms. Hosted Arena
          supports practice and a separate Devnet path.
        </p>
        <a href="#/arena/practice">Play practice</a>
      </div>
    );
  return (
    <>
      <div className="ar-row">
        <p className="eyebrow">
          {watch ? "Spectator" : "Device signature"} · Local only · No trophies
        </p>
        {id && (
          <button onClick={() => retry(refresh + 1)}>
            <RefreshCw /> Refresh
          </button>
        )}
      </div>
      {lost && <p role="alert">Disconnected · {lost} Retrying…</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          {unresolved.current && (
            <button onClick={() => send(unresolved.current!.command.action)}>
              Retry same action
            </button>
          )}
        </p>
      )}
      {!id ? (
        <>
          <div className="ar-heading">
            <h1>Share a table.</h1>
          </div>
          <div className="ar-game">
            <section className="panel">
              <h2>Create a signed local room</h2>
              <p>
                Play with two separate browser profiles on this computer. Each
                profile signs its own actions. Local matches are unranked.
              </p>
              <div className="ar-options">
                {(["ninth", "classic"] as Mode[]).map((m) => (
                  <button
                    key={m}
                    disabled={busy || !!unresolved.current}
                    aria-pressed={mode === m}
                    onClick={() => setMode(m)}
                  >
                    {m === "ninth" ? "Ninth follower · 2" : "Classic · 2–8"}
                  </button>
                ))}
              </div>
              <Rules mode={mode} />
              <button
                className="primary"
                disabled={disabled}
                onClick={() => send("create")}
              >
                Create local room <ArrowRight />
              </button>
            </section>
            <section className="panel">
              <h2>Have an invite?</h2>
              <label>
                Local link or ID
                <input value={link} onChange={(e) => input(e.target.value)} />
              </label>
              <div className="ar-actions">
                <button onClick={() => entry(link, "room")}>Open invite</button>
                <button onClick={() => entry(link, "spectate")}>Watch</button>
              </div>
            </section>
          </div>
        </>
      ) : !room || !round || (!watch && !signer && !error) ? (
        <p role="status">Opening table…</p>
      ) : round.status === "closed" ? (
        <>
          {seated && !active && (
            <p role="status">
              Time expired before your order was accepted. You have no score.
              The replay shows the orders that reached the queue.
            </p>
          )}
          <Outcome
            key={player}
            orders={round.orders}
            player={player}
            play={room}
            retry={
              watch || !seated || disabled ? undefined : () => send("create")
            }
          />
          <section className="panel">
            <h2>Local standings</h2>
            {!round.best && (
              <p>
                {accepted.size < 2
                  ? "No winner. At least two players must submit an order."
                  : "No winner. No player closed with a positive result."}
              </p>
            )}
            {round.seats.map((w) => {
              const o = accepted.get(w);
              return (
                <p key={w}>
                  {short(w)} {w === player ? "· You " : ""} ·{" "}
                  {o
                    ? o.fill.net === null
                      ? "Miss"
                      : money(o.fill.net, true)
                    : "No entry"}{" "}
                  {round.best?.player === w ? " · Highest eligible result" : ""}
                </p>
              );
            })}
            <p>No on-chain award. Spectators can replay the signed choices.</p>
          </section>
        </>
      ) : round.status === "expired" ? (
        <div className="panel">
          <h2>Lobby expired</h2>
          <p>This table did not start within five minutes. No result.</p>
          <a href="#/arena/local">Open a new table</a>
        </div>
      ) : (
        <>
          <div className="ar-heading">
            <h1>{room.mode === "ninth" ? "Ninth follower" : "Classic"}</h1>
            <strong>
              {round.start === null
                ? "Lobby"
                : Math.max(
                    0,
                    Math.ceil((round.start + 60000 - room.now) / 1000),
                  ) + "s left"}
            </strong>
          </div>
          <div className="ar-game">
            <section className="panel">
              <h2>{round.start === null ? "Seats" : "Shared queue"}</h2>
              {round.seats.map((w, i) => (
                <div className="ar-row ar-seat" key={w}>
                  <span>
                    Seat {i + 1} · {short(w)}
                    {player === w ? " · You" : ""}
                  </span>
                  <b>
                    {round.start !== null
                      ? accepted.has(w)
                        ? "Accepted"
                        : "Choosing"
                      : round.ready.includes(w)
                        ? "Ready"
                        : "Waiting"}
                  </b>
                </div>
              ))}
              {round.start !== null ? (
                <>
                  <Lanes
                    orders={round.orders}
                    selection={active?.strategy ?? choice}
                    onPick={
                      watch || active || !seated || disabled
                        ? undefined
                        : select
                    }
                  />
                  {!watch && seated && !active && (
                    <button
                      className="primary"
                      disabled={disabled}
                      onClick={() => send(choice)}
                    >
                      Sign copy · {choice} ·{" "}
                      {quote(round.orders, choice).next.entry
                        ? money(quote(round.orders, choice).next.entry!.gross)
                        : "No fill"}
                    </button>
                  )}
                  <p role="status">
                    {active
                      ? "Accepted · " +
                        active.strategy +
                        " #" +
                        active.fill.rank +
                        " · Waiting for close"
                      : watch || !seated
                        ? "Read-only feed"
                        : "Quotes are indicative until accepted."}
                  </p>
                  {!watch && !seated && (
                    <p>
                      This round has started.{" "}
                      <a href={"#/arena/spectate/" + id}>Watch instead</a>
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p>
                    $10,000 paper equity each. Highest positive closed net after
                    fees wins the local comparison. The round starts when every
                    seated player is ready, with at least two seats.
                  </p>
                  <Rules mode={room.mode} />
                  {!watch &&
                    (!seated && full ? (
                      <p role="status">
                        Room full.{" "}
                        <a href={"#/arena/spectate/" + id}>Watch instead</a>
                      </p>
                    ) : !seated && !signer ? (
                      <a href={"#/arena/spectate/" + id}>Watch instead</a>
                    ) : !seated ? (
                      <button
                        className="primary"
                        disabled={disabled}
                        onClick={() => send("join")}
                      >
                        Sign to join
                      </button>
                    ) : !ready ? (
                      <button
                        className="primary"
                        disabled={disabled}
                        onClick={() => send("ready")}
                      >
                        Ready
                      </button>
                    ) : (
                      <p role="status">
                        {round.seats.length < 2
                          ? "Waiting for another player to join."
                          : `${round.ready.length} of ${round.seats.length} players ready.`}
                      </p>
                    ))}
                </>
              )}
            </section>
            <section className="panel">
              <h2>
                {round.start === null
                  ? full
                    ? "Invite spectators"
                    : "Invite players"
                  : "Accepted orders"}
              </h2>
              <p className="ar-note" data-room-id={id}>
                {id}
              </p>
              <div className="ar-actions">
                {round.start === null && !full && (
                  <CopyLink hash={"#/arena/room/" + id} label="Copy invite" />
                )}
                <CopyLink hash={"#/arena/spectate/" + id} label="Watch link" />
              </div>
              {round.start === null && (
                <p>
                  {full
                    ? "All seats are taken. Share the watch link for a read-only view."
                    : "Open the invite in another browser profile."}{" "}
                  No host is needed to close the round. An abandoned lobby
                  expires in five minutes.
                </p>
              )}
              {round.orders
                .slice(-8)
                .reverse()
                .map((o) => (
                  <div key={o.seq} className="ar-seat ar-row">
                    <span>
                      {o.seq} · {o.simulated ? "Simulated" : short(o.player)}
                    </span>
                    <strong>
                      {o.strategy} #{o.fill.rank}
                    </strong>
                  </div>
                ))}
            </section>
          </div>
        </>
      )}
    </>
  );
}
