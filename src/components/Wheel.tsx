"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WinCard } from "./WinCard";

export type Segment = { id: string; name: string; color: string; isLosing: boolean };

export type PlayPayload = {
  id: string;
  prizeId: string;
  prizeName: string;
  prizeDescription: string;
  isWin: boolean;
  redemptionCode: string | null;
  expiresAt: string | null;
  redeemedAt: string | null;
  redemptionConditions: string;
  qrSvg?: string | null;
};

type Props = {
  segments: Segment[];
  entryMode: "direct" | "code";
  initialPlay: PlayPayload | null;
  /** Mode aperçu administrateur : tirage simulé côté navigateur, rien n'est enregistré. */
  preview?: { weights: Record<string, number> };
};

const SPIN_MS = 4800;

function polar(angleDeg: number, r: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return [50 + r * Math.cos(a), 50 + r * Math.sin(a)] as const;
}

function segmentPath(i: number, n: number) {
  const start = (360 / n) * i;
  const end = start + 360 / n;
  const [x1, y1] = polar(start, 48);
  const [x2, y2] = polar(end, 48);
  const large = end - start > 180 ? 1 : 0;
  return `M50 50 L${x1} ${y1} A48 48 0 ${large} 1 ${x2} ${y2} Z`;
}

function label(name: string, n: number) {
  const max = n > 8 ? 11 : 15;
  return name.length > max ? name.slice(0, max - 1) + "…" : name;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function Wheel({ segments: initialSegments, entryMode, initialPlay, preview }: Props) {
  const [segments, setSegments] = useState<Segment[]>(initialSegments);
  const [rotation, setRotation] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [phase, setPhase] = useState<"idle" | "pending" | "spinning" | "done">(initialPlay ? "done" : "idle");
  const [result, setResult] = useState<PlayPayload | null>(initialPlay);
  const [resumed, setResumed] = useState<boolean>(!!initialPlay);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [code, setCode] = useState("");
  const busy = useRef(false);
  const reduced = usePrefersReducedMotion();
  const rotor = useRef<SVGGElement>(null);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const n = Math.max(segments.length, 1);
  const segAngle = 360 / n;

  const angleFor = useCallback(
    (prizeId: string, segs: Segment[], current: number, jitter: boolean) => {
      const idx = Math.max(0, segs.findIndex((s) => s.id === prizeId));
      const a = 360 / Math.max(segs.length, 1);
      const offset = jitter ? (Math.random() - 0.5) * a * 0.6 : 0;
      const target = idx * a + a / 2 + offset; // angle du segment dans la roue
      const desired = (((360 - target) % 360) + 360) % 360; // rotation pour l'amener sous le pointeur
      const base = current - (((current % 360) + 360) % 360);
      return base + 360 * 6 + desired;
    },
    [],
  );

  // Au chargement avec un résultat existant : roue directement positionnée, sans animation.
  useEffect(() => {
    if (initialPlay) {
      const segs = segments.some((s) => s.id === initialPlay.prizeId)
        ? segments
        : [...segments, { id: initialPlay.prizeId, name: initialPlay.prizeName, color: "#E7DCCF", isLosing: !initialPlay.isWin }];
      if (segs !== segments) setSegments(segs);
      setAnimate(false);
      setRotation(angleFor(initialPlay.prizeId, segs, 0, false) - 360 * 6);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    if (doneTimer.current) clearTimeout(doneTimer.current);
  }, []);

  const finish = useCallback(() => {
    if (doneTimer.current) clearTimeout(doneTimer.current);
    doneTimer.current = null;
    setPhase("done");
    busy.current = false;
  }, []);

  const reveal = useCallback(
    (play: PlayPayload, wasResumed: boolean) => {
      let segs = segments;
      if (!segs.some((s) => s.id === play.prizeId)) {
        segs = [...segs, { id: play.prizeId, name: play.prizeName, color: "#E7DCCF", isLosing: !play.isWin }];
        setSegments(segs);
      }
      setResult(play);
      setResumed(wasResumed);
      const target = angleFor(play.prizeId, segs, rotation, !wasResumed);
      if (reduced || wasResumed) {
        setAnimate(false);
        setRotation(target);
        finish();
      } else {
        setAnimate(true);
        setPhase("spinning");
        // double rAF : s'assure que la transition est appliquée
        requestAnimationFrame(() => requestAnimationFrame(() => setRotation(target)));
        doneTimer.current = setTimeout(finish, SPIN_MS + 400);
      }
    },
    [segments, rotation, reduced, angleFor, finish],
  );

  async function spin() {
    if (busy.current) return; // bloque les doubles clics
    busy.current = true;
    setError(null);
    setCanRetry(false);
    setPhase("pending");

    if (preview) {
      const total = segments.reduce((s, seg) => s + (preview.weights[seg.id] ?? 0), 0);
      let r = Math.random() * total;
      let chosen = segments.find((s) => s.isLosing) ?? segments[0];
      for (const s of segments) {
        const w = preview.weights[s.id] ?? 0;
        if (r < w) { chosen = s; break; }
        r -= w;
      }
      reveal(
        {
          id: "apercu",
          prizeId: chosen.id,
          prizeName: chosen.name,
          prizeDescription: "",
          isWin: !chosen.isLosing,
          redemptionCode: chosen.isLosing ? null : "POP-APER-CU00",
          expiresAt: null,
          redeemedAt: null,
          redemptionConditions: "Aperçu : aucun tirage n’est enregistré.",
        },
        false,
      );
      return;
    }

    let lastErr = "La connexion a été interrompue.";
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch("/api/play", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: entryMode === "code" ? code : null }),
          cache: "no-store",
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.play) {
          reveal(data.play as PlayPayload, !!data.resumed);
          return;
        }
        if (res.status >= 400 && res.status < 500 && data?.message) {
          setError(data.message);
          setPhase(result ? "done" : "idle");
          busy.current = false;
          return;
        }
        lastErr = "Le serveur n’a pas répondu correctement.";
      } catch {
        lastErr = "La connexion a été interrompue.";
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
    setError(`${lastErr} Si la roue a déjà été tirée, votre résultat est conservé : appuyez sur « Réessayer » pour l’afficher.`);
    setCanRetry(true);
    setPhase(result ? "done" : "idle");
    busy.current = false;
  }

  function playAnotherCode() {
    setResult(null);
    setResumed(false);
    setCode("");
    setPhase("idle");
    setError(null);
  }

  const ariaDesc = useMemo(() => segments.map((s) => s.name).join(", "), [segments]);
  const showResult = phase === "done" && result;
  const canSpin = phase === "idle" && !(entryMode === "direct" && result);

  return (
    <>
      <div className="wheel-wrap">
        <div className="wheel-pointer" aria-hidden="true" />
        <svg className="wheel-svg" viewBox="0 0 100 100" role="img" aria-label={`Roue Poptey. Cases : ${ariaDesc}.`}>
          <g
            ref={rotor}
            className="wheel-rotor"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: animate ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.65, 0.12, 1)` : "none",
            }}
            onTransitionEnd={() => phase === "spinning" && finish()}
          >
            <circle cx="50" cy="50" r="49.5" fill="#2B1A12" />
            {segments.length <= 1 ? (
              <circle cx="50" cy="50" r="48" fill={segments[0]?.color ?? "#FFC83D"} />
            ) : (
              segments.map((s, i) => <path key={s.id} d={segmentPath(i, n)} fill={s.color} stroke="#2B1A12" strokeWidth="0.6" />)
            )}
            {segments.map((s, i) => {
              const mid = segAngle * i + segAngle / 2;
              return (
                <text
                  key={`t-${s.id}`}
                  x="50"
                  y="50"
                  transform={`rotate(${mid - 90} 50 50) translate(${n > 1 ? 30 : 0} 0)`}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={n > 8 ? 3.4 : n > 5 ? 3.9 : 4.3}
                  fontWeight="800"
                  fill="#2B1A12"
                >
                  {label(s.name, n)}
                </text>
              );
            })}
          </g>
          <circle cx="50" cy="50" r="8" fill="#FFF6EC" stroke="#2B1A12" strokeWidth="1.2" />
          <text x="50" y="50.5" textAnchor="middle" dominantBaseline="middle" fontSize="7" fontWeight="900" fill="#2B1A12">
            P
          </text>
        </svg>
      </div>

      {entryMode === "code" && !showResult && (
        <form
          className="code-form"
          onSubmit={(e) => {
            e.preventDefault();
            void spin();
          }}
        >
          <label htmlFor="entry-code" style={{ fontWeight: 800 }}>
            Votre code de participation
          </label>
          <input
            id="entry-code"
            className="input code-input"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="XXXX-XXXX"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={12}
            required
          />
          <button className="btn btn-accent" type="submit" disabled={phase !== "idle" || code.trim().length < 8}>
            {phase === "pending" ? "Tirage en cours…" : phase === "spinning" ? "La roue tourne…" : "Valider et lancer la roue"}
          </button>
          <p className="fine">Codes remis gratuitement au comptoir, sans obligation d’achat.</p>
        </form>
      )}

      {entryMode === "direct" && !result && (
        <button className="btn btn-accent" type="button" onClick={() => void spin()} disabled={!canSpin} data-testid="spin">
          {phase === "pending" ? "Tirage en cours…" : phase === "spinning" ? "La roue tourne…" : "Tourner la roue"}
        </button>
      )}

      {error && (
        <div className="notice notice-error" role="alert">
          {error}
          {canRetry && (
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-ghost btn-small" type="button" onClick={() => void spin()}>
                Réessayer
              </button>
            </div>
          )}
        </div>
      )}

      <div aria-live="polite" aria-atomic="true" style={{ width: "100%" }} data-testid="result">
        {phase === "spinning" && <p className="sr-only">La roue tourne…</p>}
        {showResult && (
          <>
            {resumed && !preview && (
              <p className="fine" style={{ marginBottom: 8 }}>
                {entryMode === "direct"
                  ? "Vous avez déjà participé depuis ce navigateur. Voici votre résultat."
                  : "Voici le résultat de votre dernier code."}
              </p>
            )}
            {result.isWin ? (
              <>
                <p style={{ fontSize: "1.4rem", fontWeight: 900, margin: "4px 0 10px" }}>🎉 Bravo, vous avez gagné !</p>
                <WinCard win={result} showPermalink={!preview} />
              </>
            ) : (
              <div className="card result-card">
                <h2>{result.prizeName}</h2>
                <p style={{ margin: 0 }}>Merci d’avoir joué, et à bientôt chez Poptey !</p>
              </div>
            )}
            {entryMode === "code" && (
              <button className="btn btn-ghost btn-small" style={{ marginTop: 14 }} type="button" onClick={playAnotherCode}>
                Jouer avec un autre code
              </button>
            )}
            {preview && (
              <button
                className="btn btn-ghost btn-small"
                style={{ marginTop: 14 }}
                type="button"
                onClick={() => {
                  setResult(null);
                  setPhase("idle");
                }}
              >
                Relancer l’aperçu
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}
