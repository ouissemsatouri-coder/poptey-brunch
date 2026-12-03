import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getCampaign } from "@/lib/campaigns";
import { query } from "@/lib/db";
import { getSettings, displayShortUrl } from "@/lib/settings";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Codes de participation", robots: { index: false } };

/** Planche de tickets à découper : codes de participation inutilisés. */
export default async function CodesPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRole("admin", `/admin/campagnes/${id}/codes`);
  const c = await getCampaign(id);
  if (!c) notFound();
  const settings = await getSettings();
  const codes = await query<{ code: string }>("SELECT code FROM entry_codes WHERE campaign_id = $1 AND used_at IS NULL ORDER BY created_at, code LIMIT 600", [id]);
  const url = displayShortUrl(settings);
  return (
    <main style={{ padding: 16, background: "#fff" }}>
      <style>{`@page { size: A4; margin: 10mm; } .tickets { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; }
        .ticket { border: 1px dashed #999; padding: 4mm; text-align: center; break-inside: avoid; font-size: 10pt; }
        .ticket .c { font: 800 15pt ui-monospace, monospace; letter-spacing: .08em; margin: 2mm 0; }`}</style>
      <div className="no-print" style={{ marginBottom: 12 }}>
        <PrintButton /> <span>{codes.length} code(s) inutilisé(s) – {c.name}</span>
      </div>
      <div className="tickets">
        {codes.map(({ code }) => (
          <div className="ticket" key={code}>
            <strong>{settings.establishment_name} · Roue Poptey</strong>
            <div className="c">{code}</div>
            <div>Jeu gratuit · {url}/roue</div>
          </div>
        ))}
      </div>
    </main>
  );
}
