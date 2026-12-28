export function GET() {
  return Response.json(
    {
      name: "Journal Pro",
      short_name: "Journal Pro",
      description: "Reconstruct one day and write.",
      start_url: "/",
      display: "standalone",
      background_color: "#f4efe4",
      theme_color: "#2c2416",
      icons: [],
    },
    { headers: { "cache-control": "no-store" } },
  );
}
