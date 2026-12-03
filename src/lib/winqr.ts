import { qrSvg } from "./qr";
import { publicBaseUrl } from "./settings";

/**
 * QR code du gain : il contient l'adresse de la page de validation de l'équipe avec le code.
 * Scanné par l'appareil photo d'un membre de l'équipe connecté, il ouvre directement la fiche du gain.
 */
export function winQrUrl(code: string) {
  return `${publicBaseUrl()}/personnel?code=${encodeURIComponent(code)}`;
}

export async function winQrSvg(code: string | null | undefined): Promise<string | null> {
  if (!code) return null;
  return qrSvg(winQrUrl(code));
}
