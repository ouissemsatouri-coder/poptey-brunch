import { qrSvg } from "@/lib/qr";
import { publicHomeUrl } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** QR code public (page d'accueil), en SVG vectoriel pour l'imprimeur. */
export async function GET() {
  return new Response(await qrSvg(publicHomeUrl()), {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" },
  });
}
