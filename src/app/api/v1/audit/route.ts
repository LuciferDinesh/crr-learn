import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { getRecentAuditEventsAsync } from "@/lib/audit";

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({ items: await getRecentAuditEventsAsync() });
}
