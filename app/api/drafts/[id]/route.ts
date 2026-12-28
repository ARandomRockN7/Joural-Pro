import { requireIdentity } from "@/cursor/identity";
import { deleteDraft, getDraft } from "@/lib/drafts";

const PRIVATE = { "cache-control": "private, no-store" };

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  const draft = await getDraft(identity.sub, decodeURIComponent(id));
  if (!draft) return Response.json({ error: "not found" }, { status: 404, headers: PRIVATE });
  return Response.json({ id: draft.id, expiresAt: draft.expires_at, payload: draft.payload }, { headers: PRIVATE });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  const deleted = await deleteDraft(identity.sub, decodeURIComponent(id));
  if (!deleted) return Response.json({ error: "not found" }, { status: 404, headers: PRIVATE });
  return new Response(null, { status: 204, headers: PRIVATE });
}
