import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings().catch(() => null);
  const name = s?.establishment_name || "Poptey Brunch";
  return { title: name, description: `${name} : donnez votre avis et jouez à la roue Poptey.` };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fff6ec",
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings().catch(() => null);
  const style = {
    "--brand": s && HEX.test(s.brand_primary) ? s.brand_primary : undefined,
    "--accent": s && HEX.test(s.brand_accent) ? s.brand_accent : undefined,
  } as React.CSSProperties;
  return (
    <html lang="fr">
      <body style={style}>{children}</body>
    </html>
  );
}
