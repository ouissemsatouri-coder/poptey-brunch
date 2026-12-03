import { NextResponse } from "next/server";
import { apiUser } from "@/lib/apiAuth";
import { confirmRedemption } from "@/lib/redeem";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await apiUser("staff");
  if (user instanceof NextResponse) return user;
  const body = await req.json().catch(() => ({}));
  const result = await confirmRedemption(String(body?.code ?? ""), user.id);
  return NextResponse.json(result, { status: result.ok ? 200 : 409 });
}
