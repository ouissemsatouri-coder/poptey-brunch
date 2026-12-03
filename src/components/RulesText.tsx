import type { Campaign } from "@/lib/campaigns";
import { formatDateTime } from "@/lib/time";

/** Variables utilisables dans le règlement en texte libre, remplacées automatiquement. */
export const RULES_VARIABLES: Record<string, string> = {
  "{debut}": "date et heure de début de la campagne (heure de Paris)",
  "{fin}": "date et heure de fin de la campagne (heure de Paris)",
  "{validite}": "durée de validité des gains, en jours",
  "{max_participations}": "plafond de participations",
};

export function fillRulesVariables(text: string, c: Campaign): string {
  return text
    .replaceAll("{debut}", formatDateTime(c.starts_at))
    .replaceAll("{fin}", formatDateTime(c.ends_at))
    .replaceAll("{validite}", String(c.prize_validity_days))
    .replaceAll("{max_participations}", c.max_plays ? c.max_plays.toLocaleString("fr-FR") : "[plafond non défini]");
}

/**
 * Affiche le règlement saisi en texte libre :
 * - une ligne commençant par « Article » devient un intertitre ;
 * - des lignes consécutives contenant des tabulations deviennent un tableau ;
 * - le reste est découpé en paragraphes.
 */
export function RulesText({ campaign }: { campaign: Campaign }) {
  const text = fillRulesVariables(campaign.rules_text, campaign).replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let para: string[] = [];
  let table: string[][] = [];
  const flushPara = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`}>{para.join("\n")}</p>);
    para = [];
  };
  const flushTable = () => {
    if (table.length) {
      const [head, ...rows] = table;
      blocks.push(
        <div className="table-scroll" key={`t${blocks.length}`}>
          <table>
            <thead>
              <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>{r.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    }
    table = [];
  };
  let first = true;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.includes("\t")) {
      flushPara();
      table.push(line.split("\t").map((c) => c.trim()));
      continue;
    }
    flushTable();
    if (!line.trim()) {
      flushPara();
      continue;
    }
    if (first && !/^article\b/i.test(line)) {
      blocks.push(<h1 key="h1">{line}</h1>);
      first = false;
      continue;
    }
    first = false;
    if (/^article\b/i.test(line.trim())) {
      flushPara();
      blocks.push(<h2 key={`h${blocks.length}`}>{line.trim()}</h2>);
      continue;
    }
    para.push(line.trim());
  }
  flushPara();
  flushTable();
  return <article data-testid="rules-text">{blocks}</article>;
}
