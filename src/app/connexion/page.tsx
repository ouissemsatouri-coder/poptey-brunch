import { getSettings } from "@/lib/settings";
import { Brand } from "@/components/Brand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connexion équipe", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erreur?: string; suite?: string }> }) {
  const { erreur, suite } = await searchParams;
  const settings = await getSettings();
  return (
    <main className="public" style={{ justifyContent: "center" }}>
      <div className="public-inner" style={{ gap: 16 }}>
        <Brand settings={settings} />
        <h1 style={{ fontSize: "1.5rem" }}>Espace équipe</h1>
        <form className="card form" method="post" action="/api/auth/login">
          {erreur && (
            <p className="flash flash-bad" role="alert">
              Identifiants incorrects.
            </p>
          )}
          <input type="hidden" name="suite" value={suite ?? ""} />
          <label>
            E-mail
            <input type="email" name="email" autoComplete="username" required />
          </label>
          <label>
            Mot de passe
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          <button className="btn btn-primary" type="submit">
            Se connecter
          </button>
        </form>
      </div>
    </main>
  );
}
