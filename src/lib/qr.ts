import QRCode from "qrcode";

/** QR code SVG (niveau de correction M, marge de 4 modules = zone de silence recommandée) */
export async function qrSvg(text: string, opts: { dark?: string; light?: string } = {}): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 4,
    color: { dark: opts.dark ?? "#1F120B", light: opts.light ?? "#FFFFFF" },
  });
}
