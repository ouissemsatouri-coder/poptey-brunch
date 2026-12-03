import Link from "next/link";
import type { SessionUser } from "@/lib/auth";

const ADMIN_LINKS = [
  { href: "/admin", label: "Tableau de bord" },
  { href: "/admin/campagnes", label: "Campagnes" },
  { href: "/admin/reglages", label: "Réglages" },
  { href: "/admin/supports", label: "Supports imprimables" },
  { href: "/admin/equipe", label: "Équipe" },
];

export function Shell({ user, current, children }: { user: SessionUser; current: string; children: React.ReactNode }) {
  const links = user.role === "admin" ? [...ADMIN_LINKS, { href: "/personnel", label: "Valider un gain" }] : [{ href: "/personnel", label: "Valider un gain" }];
  return (
    <div className="staff-shell">
      <nav className="topbar no-print" aria-label="Navigation équipe">
        <strong style={{ marginRight: 8 }}>Poptey · {user.role === "admin" ? "Admin" : "Équipe"}</strong>
        {links.map((l) => (
          <Link key={l.href} href={l.href} aria-current={current === l.href ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
        <span className="spacer" />
        <span className="who">{user.name}</span>
        <form method="post" action="/api/auth/logout">
          <button className="btn-admin secondary" style={{ minHeight: 34, padding: "4px 10px" }} type="submit">
            Déconnexion
          </button>
        </form>
      </nav>
      {children}
    </div>
  );
}
