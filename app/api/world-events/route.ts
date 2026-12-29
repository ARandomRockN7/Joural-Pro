import {
  getCachedWorldEvents,
  parseCurrentEventsWikitext,
  setCachedWorldEvents,
  wikipediaDayTitle,
  wikipediaDayUrl,
  type WorldEventsResult,
} from "@/lib/world-events";

const USER_AGENT = "JournalPro/0.1 (https://journal-pro-zeta.vercel.app; personal day-context reader)";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date") || "";
  const title = wikipediaDayTitle(date);
  const pageUrl = wikipediaDayUrl(date);
  if (!title || !pageUrl) {
    return Response.json(
      { error: "Choose a valid date to load public context.", date },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }

  const cached = getCachedWorldEvents(date);
  if (cached) {
    return Response.json({ ...cached, cached: true }, { headers: { "cache-control": "private, no-store" } });
  }

  try {
    const endpoint = new URL("https://en.wikipedia.org/w/api.php");
    endpoint.searchParams.set("action", "parse");
    endpoint.searchParams.set("page", title);
    endpoint.searchParams.set("prop", "wikitext");
    endpoint.searchParams.set("format", "json");
    endpoint.searchParams.set("formatversion", "2");
    endpoint.searchParams.set("redirects", "1");

    const response = await fetch(endpoint, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      return fail(date, pageUrl, "Wikipedia could not be reached for this date.");
    }
    const payload = (await response.json()) as {
      error?: { code?: string; info?: string };
      parse?: { title?: string; wikitext?: string };
    };
    if (payload.error || !payload.parse?.wikitext) {
      return fail(date, pageUrl, "No Wikipedia current-events page was found for this date.");
    }
    const events = parseCurrentEventsWikitext(payload.parse.wikitext);
    const result: WorldEventsResult = {
      date,
      title: payload.parse.title || title,
      pageUrl,
      events,
      fetchedAt: new Date().toISOString(),
    };
    setCachedWorldEvents(date, result);
    return Response.json({ ...result, cached: false }, { headers: { "cache-control": "private, no-store" } });
  } catch {
    return fail(date, pageUrl, "Wikipedia could not be reached for this date.");
  }
}

function fail(date: string, pageUrl: string, error: string) {
  return Response.json(
    { date, pageUrl, error, events: [] },
    { status: 502, headers: { "cache-control": "private, no-store" } },
  );
}
