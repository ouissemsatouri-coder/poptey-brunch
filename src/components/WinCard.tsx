import { formatDateTime } from "@/lib/time";

export type WinCardData = {
  id: string;
  prizeName: string;
  prizeDescription?: string;
  redemptionCode: string | null;
  expiresAt: string | null;
  redeemedAt: string | null;
  redemptionConditions: string;
  qrSvg?: string | null;
};

/** Gain à présenter au comptoir : nom du lot, code + QR de retrait, date d'expiration, conditions. */
export function WinCard({ win, showPermalink = true }: { win: WinCardData; showPermalink?: boolean }) {
  const expired = win.expiresAt ? new Date(win.expiresAt) <= new Date() : false;
  return (
    <div className="card result-card" data-testid="win-card">
      <p style={{ margin: 0 }}>
        {win.redeemedAt ? (
          <span className="badge badge-muted">Lot déjà retiré le {formatDateTime(win.redeemedAt)}</span>
        ) : expired ? (
          <span className="badge badge-bad">Gain expiré</span>
        ) : (
          <span className="badge badge-ok">Gain à retirer au comptoir</span>
        )}
      </p>
      <h2 style={{ marginTop: 10 }}>{win.prizeName}</h2>
      {win.prizeDescription ? <p className="fine">{win.prizeDescription}</p> : null}
      {win.qrSvg ? (
        <div className="win-qr" role="img" aria-label={`QR code de retrait ${win.redemptionCode}`} dangerouslySetInnerHTML={{ __html: win.qrSvg }} />
      ) : null}
      <p className="fine" style={{ marginTop: 4 }}>Code de retrait</p>
      <p className="win-code" data-testid="redemption-code">{win.redemptionCode}</p>
      {win.expiresAt ? (
        <p style={{ margin: "8px 0" }}>
          <strong>À retirer avant le {formatDateTime(win.expiresAt)}</strong>
        </p>
      ) : null}
      {win.redemptionConditions ? <p className="fine" style={{ whiteSpace: "pre-line" }}>{win.redemptionConditions}</p> : null}
      <p className="fine" style={{ marginTop: 10 }}>
        📸 Faites une capture d’écran pour conserver votre gain. Vous le retrouverez aussi en revenant sur cette page.
      </p>
      {showPermalink ? (
        <p style={{ margin: "8px 0 0" }}>
          <a className="small-link" href={`/gain/${win.id}`}>
            Ouvrir mon gain en plein écran
          </a>
        </p>
      ) : null}
    </div>
  );
}
