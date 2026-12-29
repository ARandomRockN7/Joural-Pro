export interface WorldEvent {
  text: string;
  sources: string[];
}

export interface WorldEventsResult {
  date: string;
  title: string;
  pageUrl: string;
  events: WorldEvent[];
  fetchedAt: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const cache = new Map<string, WorldEventsResult>();

export function wikipediaDayTitle(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `Portal:Current_events/${year}_${MONTHS[month - 1]}_${day}`;
}

export function wikipediaDayUrl(date: string): string | null {
  const title = wikipediaDayTitle(date);
  return title ? `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}` : null;
}

export function parseCurrentEventsWikitext(wikitext: string): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (const line of wikitext.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("*")) continue;
    const body = trimmed.replace(/^\*+\s*/, "");
    const sources = extractSources(body);
    let text = stripWiki(body);
    for (const source of sources) {
      text = text.replace(new RegExp(`\\s*\\(${escapeRegExp(source)}\\)`, "g"), "");
    }
    text = text.replace(/\s+/g, " ").trim();
    if (!looksLikeEvent(text)) continue;
    events.push({ text, sources });
  }
  return events;
}

export function getCachedWorldEvents(date: string): WorldEventsResult | undefined {
  return cache.get(date);
}

export function setCachedWorldEvents(date: string, value: WorldEventsResult): void {
  cache.set(date, value);
}

export function clearWorldEventsCache(): void {
  cache.clear();
}

function looksLikeEvent(text: string): boolean {
  if (text.length < 40) return false;
  return /[.!?]/.test(text);
}

function extractSources(body: string): string[] {
  const sources: string[] = [];
  const pattern = /\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body))) {
    const label = stripWiki(match[2]).replace(/^\(|\)$/g, "").trim();
    if (label) sources.push(label);
  }
  return [...new Set(sources)];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripWiki(value: string): string {
  let text = value;
  text = text.replace(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g, "$2");
  text = text.replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1");
  text = text.replace(/'{2,}/g, "");
  text = text.replace(/<[^>]+>/g, "");
  text = text.replace(/&nbsp;/g, " ");
  return text.replace(/\s+/g, " ").trim();
}
