import { getPrisma, isDatabaseConfigured } from "./db";

export interface AuditRecordInput {
  actorId: string | null;
  action: string;
  resource: string;
  resourceId?: string;
  outcome: "SUCCESS" | "DENIED" | "FAILED";
  requestId: string;
  safeMeta?: Record<string, string | number | boolean>;
}

const REDACTED_KEYS = new Set([
  "password",
  "token",
  "playbackUrl",
  "signedUrl",
  "secret",
  "answerKey",
]);

export function sanitizeAuditMetadata(
  meta?: Record<string, string | number | boolean>,
): Record<string, string | number | boolean> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

const inMemoryAuditBuffer: Array<AuditRecordInput & { timestamp: string }> = [];

export function recordAuditEvent(input: AuditRecordInput): AuditRecordInput & { timestamp: string } {
  const cleanMeta = sanitizeAuditMetadata(input.safeMeta);
  const entry = {
    ...input,
    safeMeta: cleanMeta,
    timestamp: new Date().toISOString(),
  };
  inMemoryAuditBuffer.unshift(entry);
  if (inMemoryAuditBuffer.length > 200) {
    inMemoryAuditBuffer.pop();
  }

  if (isDatabaseConfigured()) {
    void getPrisma()
      .auditEvent.create({
        data: {
          actorId: input.actorId,
          action: input.action,
          resource: input.resource,
          resourceId: input.resourceId ?? null,
          outcome: input.outcome,
          requestId: input.requestId,
          metaJson: cleanMeta ? JSON.stringify(cleanMeta) : null,
        },
      })
      .catch(() => {
        // Ignore FK failure if synthetic demo actorId isn't seeded in DB
      });
  }

  return entry;
}

export function getRecentAuditEvents() {
  return [...inMemoryAuditBuffer];
}

export async function getRecentAuditEventsAsync() {
  if (isDatabaseConfigured()) {
    try {
      const rows = await getPrisma().auditEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      return rows.map((r) => ({
        actorId: r.actorId,
        action: r.action,
        resource: r.resource,
        resourceId: r.resourceId ?? undefined,
        outcome: r.outcome as AuditRecordInput["outcome"],
        requestId: r.requestId,
        timestamp: r.createdAt.toISOString(),
      }));
    } catch {
      return [...inMemoryAuditBuffer];
    }
  }
  return [...inMemoryAuditBuffer];
}
