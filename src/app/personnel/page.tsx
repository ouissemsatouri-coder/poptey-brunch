import { requireRole } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { Redeemer } from "@/components/Redeemer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Valider un gain", robots: { index: false } };

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const user = await requireRole("staff", code ? `/personnel?code=${encodeURIComponent(code)}` : "/personnel");
  return (
    <Shell user={user} current="/personnel">
      <main className="container narrow">
        <h1>Valider un gain</h1>
        <Redeemer initialCode={code ?? ""} />
      </main>
    </Shell>
  );
}
