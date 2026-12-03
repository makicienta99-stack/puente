// Shared request checks for the Netlify functions.

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// Returns an error Response if the request should be rejected, else null.
export function guard(req) {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const allowed = process.env.ALLOWED_ORIGIN;
  if (allowed && req.headers.get("origin") !== allowed) {
    return json(403, { error: "Forbidden" });
  }
  return null;
}
