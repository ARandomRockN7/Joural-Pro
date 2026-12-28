import { requireIdentity } from "@/cursor/identity";

const PRIVATE = { "cache-control": "private, no-store" };

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const key = process.env.OPENAI_API_KEY?.trim() ?? "";
  if (!key) {
    return Response.json(
      {
        configured: false,
        text: "",
        message: "Cloud transcription is not configured. Type, paste, or upload audio and add a transcript yourself.",
      },
      { headers: PRIVATE },
    );
  }
  const form = await request.formData();
  const consent = form.get("consent") === "yes";
  if (!consent) {
    return Response.json(
      { error: "Transcription needs explicit consent before audio leaves the app." },
      { status: 400, headers: PRIVATE },
    );
  }
  const file = form.get("audio");
  if (!(file instanceof File)) {
    return Response.json({ error: "audio file required" }, { status: 400, headers: PRIVATE });
  }
  const upstream = new FormData();
  upstream.set("file", file);
  upstream.set("model", "whisper-1");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: upstream,
  });
  if (!response.ok) {
    return Response.json({ error: "Transcription service failed." }, { status: 502, headers: PRIVATE });
  }
  const result = (await response.json()) as { text?: string };
  return Response.json({ configured: true, text: result.text ?? "" }, { headers: PRIVATE });
}
