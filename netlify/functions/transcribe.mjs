// Speech-to-text: browser sends a short voice recording, Deepgram returns text.
// Needs DEEPGRAM_API_KEY in Netlify environment variables.
import { guard, json } from "../lib/guard.mjs";

const MAX_BYTES = 4 * 1024 * 1024; // ~30s of compressed audio, well under Netlify's 6 MB limit

export default async (req) => {
  const blocked = guard(req);
  if (blocked) return blocked;

  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return json(503, { error: "Voice is not configured." });

  const audio = await req.arrayBuffer();
  if (!audio.byteLength) return json(400, { error: "No audio" });
  if (audio.byteLength > MAX_BYTES) return json(413, { error: "Recording too long" });

  // nova-3 with language=multi handles English, Spanish and Spanglish.
  const url =
    "https://api.deepgram.com/v1/listen?model=nova-3&language=multi&smart_format=true";
  const dg = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Token ${key}`,
      "Content-Type": req.headers.get("content-type") || "audio/webm",
    },
    body: audio,
  });

  if (!dg.ok) {
    console.error("deepgram listen error", dg.status, await dg.text());
    return json(502, { error: "Could not transcribe" });
  }

  const data = await dg.json();
  const alt = data?.results?.channels?.[0]?.alternatives?.[0] ?? {};
  return json(200, {
    transcript: (alt.transcript || "").trim(),
    language: alt.languages?.[0] || null,
  });
};

export const config = { path: "/api/transcribe" };
