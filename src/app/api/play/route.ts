import { NextResponse } from "next/server";
import { ensurePlayerToken } from "@/lib/player";
import { GameError, playWheel } from "@/lib/game";
import { winQrSvg } from "@/lib/winqr";

export const dynamic = "force-dynamic";

/**
 * Lance (ou reprend) un tirage. Idempotent : un même navigateur (mode direct) ou un même code
 * (mode comptoir) obtient toujours le résultat déjà fixé par le serveur.
 */
export async function POST(req: Request) {
  const token = await ensurePlayerToken();
  let code: string | null = null;
  try {
    const body = await req.json();
    code = typeof body?.code === "string" ? body.code : null;
  } catch {
    /* corps vide accepté */
  }
  try {
    const { play, resumed } = await playWheel({ browserToken: token, code });
    return NextResponse.json(
      { play: { ...play, qrSvg: await winQrSvg(play.redemptionCode) }, resumed },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof GameError) {
      const status = err.code === "closed" ? 409 : err.code === "code_used" ? 409 : 400;
      return NextResponse.json({ error: err.code, message: err.message }, { status });
    }
    console.error("Erreur de tirage", err);
    return NextResponse.json({ error: "server", message: "Une erreur est survenue. Réessayez." }, { status: 500 });
  }
}
