import { redirect } from "next/navigation";
import { getServerActor } from "./auth";
import { hasAnyRole, type Role } from "./rbac";

/**
 * Server Component route guard enforcing authenticated HMAC session and role access.
 */
export async function requirePortalAccess(allowedRoles: Role[]) {
  const actor = await getServerActor();
  if (!actor.userId || actor.roles.length === 0) {
    redirect("/");
  }
  if (!hasAnyRole(actor, allowedRoles)) {
    redirect("/forbidden");
  }
  return actor;
}
