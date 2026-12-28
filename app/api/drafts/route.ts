import { requireIdentity } from "@/cursor/identity";
import { listDrafts, saveDraft } from "@/lib/drafts";

const PRIVATE = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const drafts = await listDrafts(identity.sub);
  return Response.json(
    { drafts: drafts.map((draft) => ({ id: draft.id, expiresAt: draft.expires_at, payload: draft.payload })) },
    { headers: PRIVATE },
  );
}

export async function PUT(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as { id?: string; payload?: unknown };
  if (!body.id || body.payload == null) {
    return Response.json({ error: "id and payload required" }, { status: 400, headers: PRIVATE });
  }
  if (typeof body.id !== "string" || body.id.length > 200) {
    return Response.json({ error: "invalid id" }, { status: 400, headers: PRIVATE });
  }
  const saved = await saveDraft(identity.sub, body.id, body.payload);
  return Response.json({ id: saved.id, expiresAt: saved.expires_at }, { headers: PRIVATE });
}
