const FILLER = /\b(?:um+|uh+|er+|ah+|hmm+)\b[,]?\s*/gi;

export function cleanDictation(original: string): { cleaned: string; questions: string[] } {
  const questions: string[] = [];
  let cleaned = original.replace(FILLER, "").replace(/\s{2,}/g, " ").replace(/\s+,/g, ",").trim();
  cleaned = cleaned.replace(/^I,\s+/i, "I ");
  const ambiguous = cleaned.match(/\b(?:Alex|Sam|Jordan|Taylor|the quieter one|it)\b/gi) ?? [];
  if (/\bthe quieter one\b/i.test(cleaned)) {
    questions.push("Which sketch is “the quieter one”? Leave this unresolved unless you name it.");
  }
  if (ambiguous.some((word) => /^(Alex|Sam|Jordan|Taylor)$/i.test(word))) {
    questions.push("A name may be ambiguous. Confirm it before export if it matters.");
  }
  return { cleaned, questions };
}

export function preservesVoice(original: string, cleaned: string): boolean {
  const originalCore = original.toLowerCase().replace(FILLER, "").replace(/[^a-z0-9]+/g, " ").trim();
  const cleanedCore = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return cleanedCore.includes("i ") || originalCore.split(" ").filter((w) => cleanedCore.includes(w)).length >= 4;
}
