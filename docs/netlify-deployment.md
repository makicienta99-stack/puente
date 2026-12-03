# Netlify Deployment Notes

Context for building and shipping the Puente Capital landing page. The site is **deployed manually to Netlify** (no CI auto-deploy).

## Project layout

```
/site                      Static landing page (publish directory)
  index.html               The landing page (from the approved design)
/netlify/functions
  chat.mjs                 Claude chatbot proxy, served at /api/chat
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
- History is capped at 20 messages of 2,000 characters each.

### Environment variables (Netlify → Site configuration → Environment variables)

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Claude API key from console.anthropic.com. Scope it to **Functions**. |
| `CLAUDE_MODEL` | No | Overrides the model. Default `claude-opus-5-5`. Set `claude-haiku-5-5` or `claude-sonnet-5-5` to cut cost for a high-traffic public chatbot. |
| `ALLOWED_ORIGIN` | No | e.g. `https://puentecapital.com`. When set, requests from any other origin are rejected. |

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
- Add a spending limit for the API key in the Claude Console. A public chatbot can be abused.
- Consider adding rate limiting (Netlify rate-limit rules or Cloudflare Turnstile) to `/api/chat`.
- Attorney and funding-partner sign-off on the chatbot's system prompt, along with the rest of the page copy (PRD guardrail 7).
