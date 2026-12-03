import { requireRole } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { Flash } from "@/components/Flash";
import { query } from "@/lib/db";
import { createUser, updateUser } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Équipe – Poptey", robots: { index: false } };

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const me = await requireRole("admin", "/admin/equipe");
  const { ok, err } = await searchParams;
  const users = await query<{ id: string; email: string; name: string; role: string; active: boolean }>(
    "SELECT id, email, name, role, active FROM users ORDER BY role, name",
  );
  return (
    <Shell user={me} current="/admin/equipe">
      <main className="container">
        <h1>Équipe</h1>
        <Flash ok={ok} err={err} />
        <p className="hint">
          <strong>Administrateur</strong> : accès complet. <strong>Personnel</strong> : uniquement la page « Valider un gain ».
        </p>
        <section className="panel table-scroll">
          <table>
            <thead>
              <tr>
                <th>Nom</th>
                <th>E-mail</th>
                <th>Rôle</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{u.email}</td>
                  <td>{u.role === "admin" ? "Administrateur" : "Personnel"}</td>
                  <td>{u.active ? "Actif" : "Désactivé"}</td>
                  <td>
                    <div className="row">
                      <form action={updateUser} className="row">
                        <input type="hidden" name="id" value={u.id} />
                        <input type="hidden" name="op" value="password" />
                        <input type="password" name="password" placeholder="Nouveau mot de passe" aria-label="Nouveau mot de passe" minLength={10} required style={{ minHeight: 36 }} />
                        <button className="btn-admin secondary" type="submit" style={{ minHeight: 36 }}>
                          Changer
                        </button>
                      </form>
                      {u.id !== me.id && (
                        <form action={updateUser}>
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="op" value="toggle" />
                          <button className="btn-admin secondary" type="submit" style={{ minHeight: 36 }}>
                            {u.active ? "Désactiver" : "Réactiver"}
                          </button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <h2>Ajouter un compte</h2>
          <form className="form" action={createUser}>
            <div className="two">
              <label>
                Nom
                <input type="text" name="name" required />
              </label>
              <label>
                E-mail
                <input type="email" name="email" required />
              </label>
              <label>
                Rôle
                <select name="role" defaultValue="staff">
                  <option value="staff">Personnel (validation des gains)</option>
                  <option value="admin">Administrateur</option>
                </select>
              </label>
              <label>
                Mot de passe (10 caractères min.)
                <input type="password" name="password" minLength={10} required />
              </label>
            </div>
            <button className="btn-admin" type="submit">
              Créer le compte
            </button>
          </form>
        </section>
      </main>
    </Shell>
  );
}
