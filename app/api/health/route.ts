export async function GET() {
  return Response.json(
    { ok: true, service: "journal-pro" },
    { headers: { "cache-control": "private, no-store" } },
  );
}
