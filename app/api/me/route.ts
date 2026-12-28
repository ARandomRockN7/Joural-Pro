import { getIdentity } from "@/cursor/identity";

export async function GET(request: Request) {
  const identity = await getIdentity(request);
  if (!identity.verified) {
    return Response.json(
      { signedIn: false, reason: identity.reason },
      { status: 200, headers: { "cache-control": "private, no-store" } },
    );
  }
  return Response.json(
    {
      signedIn: true,
      name: identity.kind === "person" ? identity.name : identity.name,
      kind: identity.kind,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
