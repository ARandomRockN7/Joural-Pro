import { sql, retentionHours } from "./db";

export interface StoredDraft {
  id: string;
  owner_sub: string;
  payload: unknown;
  expires_at: string;
}

export async function cleanupExpired(): Promise<void> {
  await sql("delete from drafts where expires_at <= now()");
  await sql("delete from temp_files where expires_at <= now()");
}

export async function listDrafts(ownerSub: string): Promise<StoredDraft[]> {
  await cleanupExpired();
  return sql<StoredDraft>(
    "select id, owner_sub, payload, expires_at from drafts where owner_sub = $1 order by updated_at desc",
    [ownerSub],
  );
}

export async function getDraft(ownerSub: string, id: string): Promise<StoredDraft | null> {
  await cleanupExpired();
  const rows = await sql<StoredDraft>(
    "select id, owner_sub, payload, expires_at from drafts where owner_sub = $1 and id = $2",
    [ownerSub, id],
  );
  return rows[0] ?? null;
}

export async function saveDraft(ownerSub: string, id: string, payload: unknown): Promise<StoredDraft> {
  await cleanupExpired();
  const hours = retentionHours("DRAFT_RETENTION_HOURS", 168);
  const rows = await sql<StoredDraft>(
    `insert into drafts (id, owner_sub, payload, expires_at)
     values ($1, $2, $3::jsonb, now() + ($4 || ' hours')::interval)
     on conflict (id) do update
       set payload = excluded.payload,
           updated_at = now(),
           expires_at = excluded.expires_at
       where drafts.owner_sub = $2
     returning id, owner_sub, payload, expires_at`,
    [id, ownerSub, JSON.stringify(payload), String(hours)],
  );
  if (!rows[0]) {
    throw new Error("Draft belongs to another viewer");
  }
  return rows[0];
}

export async function deleteDraft(ownerSub: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from drafts where owner_sub = $1 and id = $2 returning id",
    [ownerSub, id],
  );
  await sql("delete from temp_files where owner_sub = $1 and expires_at <= now()", [ownerSub]);
  return rows.length > 0;
}

export async function saveTempFile(ownerSub: string, id: string, kind: string, bytes: Buffer): Promise<void> {
  const hours = retentionHours("DICTATION_RETENTION_HOURS", 168);
  await sql(
    `insert into temp_files (id, owner_sub, kind, bytes, expires_at)
     values ($1, $2, $3, $4, now() + ($5 || ' hours')::interval)
     on conflict (id) do update set bytes = excluded.bytes, expires_at = excluded.expires_at
     where temp_files.owner_sub = $2`,
    [id, ownerSub, kind, bytes, String(hours)],
  );
}

export async function deleteTempFiles(ownerSub: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await sql("delete from temp_files where owner_sub = $1 and id = any($2::text[])", [ownerSub, ids]);
}
