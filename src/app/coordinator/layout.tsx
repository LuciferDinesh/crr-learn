import React from "react";
import { requirePortalAccess } from "@/lib/portal-guard";

export const dynamic = "force-dynamic";

export default async function CoordinatorLayout({ children }: { children: React.ReactNode }) {
  await requirePortalAccess(["COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"]);
  return <>{children}</>;
}
