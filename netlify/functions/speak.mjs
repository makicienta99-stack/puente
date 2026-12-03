// Text-to-speech: turns the assistant's reply into audio with Deepgram Aura-2.
// Needs DEEPGRAM_API_KEY in Netlify environment variables.
import { guard, json } from "../lib/guard.mjs";

const VOICES = {
  en: process.env.DEEPGRAM_VOICE_EN || "aura-2-thalia-en",
  es: process.env.DEEPGRAM_VOICE_ES || "aura-2-celeste-es",
};
const MAX_CHARS = 1000; // replies are short; this also caps cost

export default async (req) => {
  const blocked = guard(req);
  if (blocked) return blocked;

  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return json(503, { error: "Voice is not configured." });

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const text = String(body?.text ?? "").trim().slice(0, MAX_CHARS);
  if (!text) return json(400, { error: "No text" });
  const voice = body?.lang === "es" ? VOICES.es : VOICES.en;

  const dg = await fetch(
    `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(voice)}`,
    {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }
  );

  if (!dg.ok) {
    console.error("deepgram speak error", dg.status, await dg.text());
    return json(502, { error: "Could not generate audio" });
  }

  return new Response(dg.body, {
    headers: {
      "content-type": dg.headers.get("content-type") || "audio/mpeg",
      "cache-control": "no-store",
    },
  });
};

export const config = { path: "/api/speak" };
