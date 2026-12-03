# Netlify Deployment Notes

Context for building and shipping the Puente Capital landing page. The site is **deployed manually to Netlify** (no CI auto-deploy).

## Project layout

```
/site                      Static landing page (publish directory)
  index.html               The landing page (TEMPORARY test page until the approved design HTML is added)
  chat-widget.js           Drop-in chat + voice widget (one script tag)
/netlify/functions
  chat.mjs                 Claude chatbot proxy, served at /api/chat
  transcribe.mjs           Deepgram speech-to-text, served at /api/transcribe
  speak.mjs                Deepgram text-to-speech, served at /api/speak
/netlify/lib
  guard.mjs                Shared method/origin checks
/docs                      Project context (PRD, design, these notes)
netlify.toml               Build + functions config
package.json               Function dependency (@anthropic-ai/sdk)
```

- `netlify.toml` publishes `site/` and bundles functions from `netlify/functions/`.
- There is no front-end build step. The only build command is `npm install`, so the function's dependency is available.

## Claude chatbot

- The browser posts to `POST /api/chat` with `{ "messages": [{ "role": "user" | "assistant", "content": "..." }] }`.
- The function streams back the assistant's reply as plain text (`text/plain`), so the widget can show the words as they arrive.
- The API key stays on the server. **Never put the key in `site/` or any front-end code.**
- The system prompt in `chat.mjs` holds the PRD compliance guardrails: never call it a loan, never promise approval or cost, no fee to apply, no invented stats, and no sensitive data collected in chat.
- **Replies are kept short on purpose** (cost and voice): the system prompt asks for one or two sentences, under 40 words, with no lists or markdown. `max_tokens` is 1,000 as a backstop, and history is capped at 10 messages of 1,000 characters each.

### Adding the widget to a page

Put this just before `</body>`:

```html
<script src="/chat-widget.js" defer></script>
```

Voice is on by default. To turn it off for a page, add the flag `data-voice="off"` to that script tag.

## Voice (Deepgram)

- **Talk:** tap the mic, speak, and tap stop (recording stops on its own after 30 seconds). The browser records the audio and `/api/transcribe` sends it to Deepgram `nova-3` with `language=multi`, which handles English, Spanish and Spanglish. The transcript is sent to the chat as the visitor's message.
- **Hear:** after a reply finishes, `/api/speak` turns it into audio with Deepgram Aura-2, and the widget plays it. Spoken replies switch on automatically when someone uses the mic. The speaker button in the header turns them on or off.
- Voice: `aura-2-thalia-en` for English and `aura-2-celeste-es` (Colombian accent) for Spanish. Spanish is picked when Deepgram hears Spanish, or when the reply reads as Spanish.
- If `DEEPGRAM_API_KEY` is missing, voice requests fail politely and text chat keeps working.

### Environment variables (Netlify → Site configuration → Environment variables)

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Claude API key from console.anthropic.com. Scope it to **Functions**. |
| `CLAUDE_MODEL` | No | Overrides the model. Default `claude-opus-5-5`. Set `claude-haiku-5-5` or `claude-sonnet-5-5` to cut cost for a high-traffic public chatbot. |
| `DEEPGRAM_API_KEY` | Yes, for voice | Deepgram key for speech-to-text and text-to-speech. Scope it to **Functions**. |
| `DEEPGRAM_VOICE_EN` | No | Overrides the English voice (default `aura-2-thalia-en`). |
| `DEEPGRAM_VOICE_ES` | No | Overrides the Spanish voice (default `aura-2-celeste-es`). Other Latin American options: `aura-2-selena-es`, `aura-2-aquila-es`, `aura-2-estrella-es`, `aura-2-javier-es`. |
| `ALLOWED_ORIGIN` | No | e.g. `https://puentecapital.com`. When set, requests from any other origin are rejected (applies to chat and voice). |

After adding or changing a variable, redeploy so the function picks it up.

## Manual deploy

Drag-and-drop in the Netlify UI does **not** deploy functions. Use one of these instead:

1. **Netlify CLI (recommended for manual deploys)**
   ```bash
   npm install
   ```
   ```bash
   npx netlify-cli deploy --prod
   ```
   The first run asks you to log in and link or create the site.
2. **Connect the GitHub repo** in Netlify (build settings come from `netlify.toml`), then trigger deploys by hand from the Netlify UI.

## Before launch

- Set `ALLOWED_ORIGIN` to the production domain.
- Add spending limits for the Claude key (Claude Console) and the Deepgram key (Deepgram console). A public chatbot can be abused.
- Consider adding rate limiting (Netlify rate-limit rules or Cloudflare Turnstile) to `/api/chat`.
- Attorney and funding-partner sign-off on the chatbot's system prompt, along with the rest of the page copy (PRD guardrail 7).
