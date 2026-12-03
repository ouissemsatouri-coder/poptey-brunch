import { NextResponse } from "next/server";
import { apiUser } from "@/lib/apiAuth";
import { lookupRedemption } from "@/lib/redeem";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await apiUser("staff");
  if (user instanceof NextResponse) return user;
  const body = await req.json().catch(() => ({}));
  return NextResponse.json(await lookupRedemption(String(body?.code ?? "")));
}
