import React from "react";
import { requirePortalAccess } from "@/lib/portal-guard";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await requirePortalAccess(["STUDENT"]);
  return <>{children}</>;
}
