export function GET() {
  return Response.json(
    {
      name: "Journal Pro",
      short_name: "Journal Pro",
      description: "Reconstruct one day and write.",
      start_url: "/",
      display: "standalone",
      background_color: "#FFFFFF",
      theme_color: "#111111",
      icons: [],
    },
    { headers: { "cache-control": "no-store" } },
  );
}
