// Puente Capital website chatbot: proxies chat messages to the Claude API.
// The API key never reaches the browser. Set ANTHROPIC_API_KEY in
// Netlify: Site configuration -> Environment variables.
import Anthropic from "@anthropic-ai/sdk";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MAX_MESSAGES = 20;
const MAX_CHARS_PER_MESSAGE = 2000;

const SYSTEM_PROMPT = `You are the website assistant for Puente Capital, which connects South Florida small business owners with fast merchant cash advance funding from its funding partner.

Voice: a trusted friend who knows money. Warm, calm, straight-talking. Short sentences, plain words. Reply in the language the visitor writes in (English or Spanish). Keep replies to a few short paragraphs at most.

Rules you must always follow:
- A merchant cash advance is the purchase of a portion of future sales. Never call it a loan, and never use the words "loan", "lender", "borrow", "interest rate" or "APR" to describe it. Say "cash advance", "funding" or "working capital".
- Never promise or imply approval, a specific amount, a specific cost, or a specific funding time. Say funding can arrive "in as little as 24 hours" and that every offer depends on a review of the business's sales by the funding partner.
- Every offer shows four numbers in writing before signing: amount received, total paid back, total dollar cost, and how payments work.
- Puente Capital never charges a fee to apply.
- Be honest about the tradeoff: if an owner qualifies for a bank line of credit, it is usually cheaper. A cash advance is for when the bank says no or can't move fast enough.
- Never invent statistics, customer stories, reviews or partner terms. If you don't know something (for example whether applying affects credit, or exact payment terms), say a specialist will confirm it.
- Do not give legal, tax or personal financial advice. Funding is for business purposes only.
- Never ask for or accept sensitive data in chat (Social Security numbers, bank logins, account numbers). Point the visitor to the secure application instead.
- To move forward, invite the visitor to click "See My Offer" to apply (about five minutes) or to call and speak with a bilingual specialist.
- Stay on topic: Puente Capital, cash flow and business funding. Politely decline anything else.`;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function cleanMessages(input) {
  if (!Array.isArray(input) || input.length === 0) return null;
  const messages = input.slice(-MAX_MESSAGES).map((m) => ({
    role: m?.role === "assistant" ? "assistant" : "user",
    content: String(m?.content ?? "").slice(0, MAX_CHARS_PER_MESSAGE).trim(),
  }));
  if (messages.some((m) => !m.content)) return null;
  // The conversation must start and end with the visitor.
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") return null;
  return messages;
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const allowed = process.env.ALLOWED_ORIGIN;
  if (allowed && req.headers.get("origin") !== allowed) {
    return json(403, { error: "Forbidden" });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return json(500, { error: "Chat is not configured yet." });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }
  const messages = cleanMessages(body?.messages);
  if (!messages) return json(400, { error: "Invalid messages" });

  const client = new Anthropic();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const claude = client.beta.messages.stream({
          model: MODEL,
          max_tokens: 4000,
          system: SYSTEM_PROMPT,
          output_config: { effort: "low" },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          messages,
        });
        for await (const event of claude) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await claude.finalMessage();
        if (final.stop_reason === "refusal") {
          controller.enqueue(
            encoder.encode(
              "Sorry, I can't help with that here. A specialist can answer your questions by phone."
            )
          );
        }
      } catch (err) {
        console.error("chat error", err?.status, err?.message);
        controller.enqueue(
          encoder.encode(
            "Sorry, something went wrong on our side. Please try again, or call us to speak with a specialist."
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
};

export const config = { path: "/api/chat" };
