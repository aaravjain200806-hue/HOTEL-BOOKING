import { db, auditLogs } from "@/server/db";

export interface AuditEntryInput {
  actorUserId?: string | null;
  actorRole?: string;
  entityType: string;
  entityId: string;
  action: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

export async function recordAuditLog(
  entry: AuditEntryInput,
  executor: Pick<typeof db, "insert"> = db
): Promise<void> {
  await executor.insert(auditLogs).values({
    actorUserId: entry.actorUserId ?? null,
    actorRole: entry.actorRole ?? "SYSTEM",
    entityType: entry.entityType,
    entityId: entry.entityId,
    action: entry.action,
    previousStateJson: entry.previousState ?? null,
    newStateJson: entry.newState ?? null,
    ipAddress: entry.ipAddress ?? null,
  });
}
