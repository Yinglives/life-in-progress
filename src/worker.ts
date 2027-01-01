interface Env {
  MEDITATION_KV: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  };
  MEDITATION_API_TOKEN: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const SITE_YEAR = 2027;
const ANNUAL_TARGET = 730;
const COUNT_KEY = `meditation:sittings:${SITE_YEAR}`;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "x-content-type-options": "nosniff"
    }
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/meditation" && request.method === "GET") {
      const current = Number((await env.MEDITATION_KV.get(COUNT_KEY)) ?? "0");
      return json({ year: SITE_YEAR, current, target: ANNUAL_TARGET });
    }

    if (url.pathname === "/api/meditation/sitting" && request.method === "POST") {
      const authorization = request.headers.get("Authorization") ?? "";
      const suppliedToken = authorization.startsWith("Bearer ")
        ? authorization.slice(7).trim()
        : "";

      if (!env.MEDITATION_API_TOKEN || !constantTimeEqual(suppliedToken, env.MEDITATION_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }

      let body: { requestId?: unknown };
      try {
        body = await request.json() as { requestId?: unknown };
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      const requestId = typeof body.requestId === "string" ? body.requestId : "";
      if (!/^[0-9]{14}\\s*-\\s*[0-9]{6}$/.test(requestId)) {
        return json({ error: "A valid requestId is required" }, 400);
      }

      const eventKey = `meditation:event:${requestId}`;
      const alreadyProcessed = await env.MEDITATION_KV.get(eventKey);
      const current = Number((await env.MEDITATION_KV.get(COUNT_KEY)) ?? "0");

      if (alreadyProcessed !== null) {
        return json({ success: true, duplicate: true, year: SITE_YEAR, current, target: ANNUAL_TARGET });
      }

      const next = current + 1;
      await env.MEDITATION_KV.put(COUNT_KEY, String(next));
      await env.MEDITATION_KV.put(eventKey, String(next), { expirationTtl: 60 * 60 * 24 * 365 });

      return json({ success: true, duplicate: false, year: SITE_YEAR, current: next, target: ANNUAL_TARGET });
    }

    return env.ASSETS.fetch(request);
  }
};
