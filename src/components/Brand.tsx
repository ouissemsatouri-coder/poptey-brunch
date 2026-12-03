import { assetUrl, type Settings } from "@/lib/settings";

/** Logo Poptey Brunch s'il a été téléversé, sinon le nom de l'établissement. */
export function Brand({ settings, as = "p" }: { settings: Settings; as?: "p" | "div" }) {
  const logo = assetUrl(settings.logo_asset_id);
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="brand-logo" src={logo} alt={settings.establishment_name} />;
  }
  const Tag = as;
  return <Tag className="brand-name">{settings.establishment_name}</Tag>;
}
