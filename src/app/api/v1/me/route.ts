import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";

export async function GET() {
  const actor = await getServerActor();
  if (!actor.userId || actor.roles.length === 0) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ actor });
}
