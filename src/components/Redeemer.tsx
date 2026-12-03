"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

type Info = {
  status: "valid" | "redeemed" | "expired" | "unknown";
  code: string;
  prizeName?: string;
  campaignName?: string;
  wonAt?: string;
  expiresAt?: string;
  redeemedAt?: string | null;
  redeemedBy?: string | null;
  redemptionConditions?: string;
};

const LABELS: Record<Info["status"], string> = {
  valid: "Valide",
  redeemed: "Déjà retiré",
  expired: "Expiré",
  unknown: "Code inconnu",
};

const fmt = (d?: string | null) =>
  d ? new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long", timeStyle: "short" }).format(new Date(d)) : "";

export function Redeemer({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [info, setInfo] = useState<Info | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const confirmBusy = useRef(false);

  const lookup = useCallback(async (value: string) => {
    if (!value.trim()) return;
    setLoading(true);
    setError(null);
    setConfirmed(false);
    try {
      const res = await fetch("/api/staff/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
      });
      if (res.status === 401) {
        window.location.href = "/connexion?suite=/personnel";
        return;
      }
      setInfo(await res.json());
    } catch {
      setError("Connexion impossible. Réessayez.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) void lookup(initialCode);
  }, [initialCode, lookup]);

  const stopScan = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  useEffect(() => stopScan, [stopScan]);

  async function startScan() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      streamRef.current = stream;
      setScanning(true);
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const tick = () => {
          if (!streamRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const qr = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
            if (qr?.data) {
              stopScan();
              setCode(qr.data);
              void lookup(qr.data);
              return;
            }
          }
          requestAnimationFrame(tick);
        };
        tick();
      });
    } catch {
      setError("Caméra indisponible. Autorisez l’accès à la caméra ou saisissez le code à la main.");
      stopScan();
    }
  }

  async function confirm() {
    if (!info || confirmBusy.current) return;
    confirmBusy.current = true;
    setLoading(true);
    try {
      const res = await fetch("/api/staff/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: info.code }),
      });
      const data = await res.json();
      setInfo(data.info);
      setConfirmed(!!data.ok);
    } catch {
      setError("Connexion impossible. Vérifiez le statut avant de remettre le lot.");
    } finally {
      setLoading(false);
      confirmBusy.current = false;
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="panel scanner">
        {scanning ? (
          <>
            <video ref={videoRef} playsInline muted aria-label="Aperçu de la caméra" />
            <button className="btn-admin secondary" style={{ marginTop: 10 }} type="button" onClick={stopScan}>
              Arrêter le scan
            </button>
          </>
        ) : (
          <button className="btn btn-accent" style={{ width: "100%" }} type="button" onClick={startScan}>
            📷 Scanner le QR code du client
          </button>
        )}
        <form
          className="form"
          style={{ marginTop: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            void lookup(code);
          }}
        >
          <label>
            Ou saisir le code de retrait
            <input
              type="text"
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="POP-XXXX-XXXX"
              autoCapitalize="characters"
              autoComplete="off"
              data-testid="redeem-input"
            />
          </label>
          <button className="btn-admin" type="submit" disabled={loading}>
            Vérifier le code
          </button>
        </form>
      </div>

      {error && <p className="flash flash-bad" role="alert">{error}</p>}

      <div aria-live="polite">
        {info && (
          <div className={`redeem-status st-${info.status}`} data-testid="redeem-status" data-status={info.status}>
            <p className="big">{confirmed ? "Retrait confirmé ✔" : LABELS[info.status]}</p>
            <p style={{ margin: "6px 0", fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{info.code}</p>
            {info.prizeName && (
              <>
                <p style={{ fontSize: "1.3rem", fontWeight: 800, margin: "8px 0", color: "var(--ink)" }}>{info.prizeName}</p>
                <p style={{ color: "var(--ink)", margin: 0 }}>
                  Gagné le {fmt(info.wonAt)} · {info.status === "expired" ? "expiré le" : "valable jusqu’au"} {fmt(info.expiresAt)}
                </p>
                {info.redeemedAt && (
                  <p style={{ color: "var(--ink)", margin: "6px 0 0" }}>
                    Retiré le {fmt(info.redeemedAt)}
                    {info.redeemedBy ? ` par ${info.redeemedBy}` : ""}
                  </p>
                )}
              </>
            )}
            {info.status === "valid" && !confirmed && (
              <button className="btn-admin ok" style={{ marginTop: 14, fontSize: "1.1rem", minHeight: 52 }} type="button" onClick={confirm} disabled={loading} data-testid="confirm">
                Confirmer le retrait du lot
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
