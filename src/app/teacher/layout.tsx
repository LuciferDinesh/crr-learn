import React from "react";
import { requirePortalAccess } from "@/lib/portal-guard";

export const dynamic = "force-dynamic";

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  await requirePortalAccess(["TEACHER", "COORDINATOR"]);
  return <>{children}</>;
}
