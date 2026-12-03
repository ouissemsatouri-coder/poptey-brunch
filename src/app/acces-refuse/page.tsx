import Link from "next/link";

export const metadata = { title: "Accès refusé", robots: { index: false } };

export default function Forbidden() {
  return (
    <main className="public" style={{ justifyContent: "center" }}>
      <div className="public-inner card result-card" data-testid="forbidden">
        <h1 style={{ fontSize: "1.4rem" }}>Accès réservé à l’administrateur</h1>
        <p>Votre compte « personnel » permet uniquement la validation des gains.</p>
        <Link className="btn btn-primary" href="/personnel">
          Valider un gain
        </Link>
      </div>
    </main>
  );
}
