interface Env {
  MEDITATION_KV: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  };
  MEDITATION_API_TOKEN: string;
  READING_API_TOKEN: string;
  READING_DB?: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface D1Result {
  success: boolean;
  meta?: { changes?: number };
}

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<D1Result>;
}

interface D1Database {
  prepare(query: string): D1Statement;
}

const SITE_YEAR = 2027;
const ANNUAL_MEDITATION_TARGET = 730;
const MEDITATION_COUNT_KEY = `meditation:sittings:${SITE_YEAR}`;
const DAILY_READING_TARGET_MINUTES = 25;
const ANNUAL_READING_DAYS_TARGET = 365;
const ANNUAL_BOOKS_TARGET = 35;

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

function authorized(request: Request, token: string | undefined): boolean {
  const authorization = request.headers.get("Authorization") ?? "";
  const suppliedToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";
  return Boolean(token && constantTimeEqual(suppliedToken, token));
}

function validLocalDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^2027-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function validRequestId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(value);
}

function validCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

async function readingSummary(db: D1Database): Promise<Response> {
  const start = `${SITE_YEAR}-01-01`;
  const end = `${SITE_YEAR + 1}-01-01`;
  const [totals, days, books] = await Promise.all([
    db.prepare(
      "SELECT COALESCE(SUM(duration_minutes), 0) AS totalMinutes FROM reading_sessions WHERE local_date >= ? AND local_date < ?"
    ).bind(start, end).first<{ totalMinutes: number }>(),
    db.prepare(
      "SELECT COUNT(*) AS daysCompleted FROM (SELECT local_date FROM reading_sessions WHERE local_date >= ? AND local_date < ? GROUP BY local_date HAVING SUM(duration_minutes) >= ?)"
    ).bind(start, end, DAILY_READING_TARGET_MINUTES).first<{ daysCompleted: number }>(),
    db.prepare(
      "SELECT (SELECT COUNT(*) FROM reading_books WHERE completed_on >= ? AND completed_on < ?) + (SELECT COUNT(*) FROM reading_library WHERE completed_on >= ? AND completed_on < ?) AS booksCompleted"
    ).bind(start, end, start, end).first<{ booksCompleted: number }>()
  ]);

  return json({
    year: SITE_YEAR,
    totalMinutes: Number(totals?.totalMinutes ?? 0),
    readingDays: Number(days?.daysCompleted ?? 0),
    booksCompleted: Number(books?.booksCompleted ?? 0),
    dailyTargetMinutes: DAILY_READING_TARGET_MINUTES,
    readingDaysTarget: ANNUAL_READING_DAYS_TARGET,
    booksTarget: ANNUAL_BOOKS_TARGET
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/meditation" && request.method === "GET") {
      const current = Number((await env.MEDITATION_KV.get(MEDITATION_COUNT_KEY)) ?? "0");
      return json({ year: SITE_YEAR, current, target: ANNUAL_MEDITATION_TARGET });
    }

    if (url.pathname === "/api/meditation/sitting" && request.method === "POST") {
      if (!authorized(request, env.MEDITATION_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }

      let body: { requestId?: unknown };
      try {
        body = await request.json() as { requestId?: unknown };
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      const requestId = typeof body.requestId === "string" ? body.requestId : "";
      if (!/^[0-9]{14} *- *[0-9]{6}$/.test(requestId)) {
        return json({ error: "A valid requestId is required" }, 400);
      }

      const eventKey = `meditation:event:${requestId}`;
      const alreadyProcessed = await env.MEDITATION_KV.get(eventKey);
      const current = Number((await env.MEDITATION_KV.get(MEDITATION_COUNT_KEY)) ?? "0");

      if (alreadyProcessed !== null) {
        return json({ success: true, duplicate: true, year: SITE_YEAR, current, target: ANNUAL_MEDITATION_TARGET });
      }

      const next = current + 1;
      await env.MEDITATION_KV.put(MEDITATION_COUNT_KEY, String(next));
      await env.MEDITATION_KV.put(eventKey, String(next), { expirationTtl: 60 * 60 * 24 * 365 });

      return json({ success: true, duplicate: false, year: SITE_YEAR, current: next, target: ANNUAL_MEDITATION_TARGET });
    }

    if (url.pathname === "/api/meditation/undo" && request.method === "POST") {
      if (!authorized(request, env.MEDITATION_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }

      let body: { requestId?: unknown };
      try {
        body = await request.json() as { requestId?: unknown };
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      const requestId = typeof body.requestId === "string" ? body.requestId : "";
      if (!/^[0-9]{14} *- *[0-9]{6}$/.test(requestId)) {
        return json({ error: "A valid requestId is required" }, 400);
      }

      const undoKey = `meditation:undo:${requestId}`;
      const alreadyUndone = await env.MEDITATION_KV.get(undoKey);
      const current = Number((await env.MEDITATION_KV.get(MEDITATION_COUNT_KEY)) ?? "0");

      if (alreadyUndone !== null) {
        return json({ success: true, duplicate: true, year: SITE_YEAR, current, target: ANNUAL_MEDITATION_TARGET });
      }

      const next = Math.max(0, current - 1);
      await env.MEDITATION_KV.put(MEDITATION_COUNT_KEY, String(next));
      await env.MEDITATION_KV.put(undoKey, "1", { expirationTtl: 60 * 60 * 24 * 365 });

      return json({
        success: true,
        duplicate: false,
        undone: current > 0,
        year: SITE_YEAR,
        current: next,
        target: ANNUAL_MEDITATION_TARGET
      });
    }

    if (url.pathname === "/api/reading" && request.method === "GET") {
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);
      try {
        return await readingSummary(env.READING_DB);
      } catch {
        return json({ error: "Reading summary is temporarily unavailable" }, 500);
      }
    }

    if (url.pathname === "/api/reading/books/active" && request.method === "GET") {
      if (!authorized(request, env.READING_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);

      try {
        const result = await env.READING_DB.prepare(
          "SELECT id, title, author, started_on AS startedOn FROM reading_library WHERE completed_on IS NULL ORDER BY started_on, title"
        ).all<{ id: string; title: string; author: string | null; startedOn: string }>();
        return json({
          books: result.results.map((book) => ({
            id: book.id,
            title: book.title,
            author: book.author,
            label: book.author ? `${book.title} — ${book.author}` : book.title,
            startedOn: book.startedOn
          }))
        });
      } catch {
        return json({ error: "Active reading books are temporarily unavailable" }, 500);
      }
    }

    if (url.pathname === "/api/reading/library" && request.method === "GET") {
      if (!authorized(request, env.READING_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);

      try {
        const result = await env.READING_DB.prepare(
          "SELECT b.id, b.title, b.author, b.url, b.started_on AS startedOn, b.completed_on AS completedOn, COALESCE(SUM(s.duration_minutes), 0) AS totalMinutes FROM reading_library b LEFT JOIN reading_sessions s ON s.book_id = b.id GROUP BY b.id ORDER BY b.started_on DESC, b.title"
        ).all<{
          id: string; title: string; author: string | null; url: string | null;
          startedOn: string; completedOn: string | null; totalMinutes: number;
        }>();
        return json({ books: result.results.map((book) => ({
          ...book,
          totalHours: Math.round(Number(book.totalMinutes) / 6) / 10
        })) });
      } catch {
        return json({ error: "Reading library is temporarily unavailable" }, 500);
      }
    }

    if (url.pathname === "/api/reading/book/start" && request.method === "POST") {
      if (!authorized(request, env.READING_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);

      let body: { bookId?: unknown; title?: unknown; author?: unknown; url?: unknown; startedOn?: unknown };
      try {
        body = await request.json() as typeof body;
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      const title = typeof body.title === "string" ? body.title.trim() : "";
      const author = typeof body.author === "string" ? body.author.trim() : "";
      const link = typeof body.url === "string" ? body.url.trim() : "";

      if (!validRequestId(body.bookId)) return json({ error: "A valid bookId is required" }, 400);
      if (!title || title.length > 200) return json({ error: "A book title of 1–200 characters is required" }, 400);
      if (author.length > 160) return json({ error: "Author must be 160 characters or fewer" }, 400);
      if (link) {
        try {
          const parsed = new URL(link);
          if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Invalid protocol");
        } catch {
          return json({ error: "Book URL must be a valid http or https link" }, 400);
        }
      }
      if (!validCalendarDate(body.startedOn)) return json({ error: "A valid startedOn date is required" }, 400);

      try {
        await env.READING_DB.prepare(
          "INSERT INTO reading_library (id, title, author, url, started_on, completed_on, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)"
        ).bind(
          body.bookId, title, author || null, link || null, body.startedOn,
          new Date().toISOString(), new Date().toISOString()
        ).run();

        return json({ success: true, bookId: body.bookId, title });
      } catch {
        return json({ error: "Book could not be added. It may already exist." }, 409);
      }
    }

    if (url.pathname === "/api/reading/book/complete" && request.method === "POST") {
      if (!authorized(request, env.READING_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);

      let body: { bookId?: unknown; completedOn?: unknown };
      try {
        body = await request.json() as typeof body;
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      if (!validRequestId(body.bookId)) return json({ error: "A valid bookId is required" }, 400);
      if (!validLocalDate(body.completedOn)) return json({ error: "A valid 2027 completedOn date is required" }, 400);

      try {
        const existing = await env.READING_DB.prepare(
          "SELECT id, completed_on AS completedOn FROM reading_library WHERE id = ?"
        ).bind(body.bookId).first<{ id: string; completedOn: string | null }>();
        if (!existing) return json({ error: "Book not found" }, 404);
        if (existing.completedOn) {
          return json({ success: true, alreadyCompleted: true, completedOn: existing.completedOn });
        }

        await env.READING_DB.prepare(
          "UPDATE reading_library SET completed_on = ?, updated_at = ? WHERE id = ?"
        ).bind(body.completedOn, new Date().toISOString(), body.bookId).run();

        return json({ success: true, bookId: body.bookId, completedOn: body.completedOn });
      } catch {
        return json({ error: "Book completion could not be saved" }, 500);
      }
    }

    if (url.pathname === "/api/reading/daily" && request.method === "POST") {
      if (!authorized(request, env.READING_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);

      let body: { localDate?: unknown; durationMinutes?: unknown; bookId?: unknown };
      try {
        body = await request.json() as typeof body;
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      if (!validLocalDate(body.localDate)) {
        return json({ error: "A valid 2027 localDate is required" }, 400);
      }
      if (!Number.isInteger(body.durationMinutes) ||
          Number(body.durationMinutes) < 1 ||
          Number(body.durationMinutes) > 1440) {
        return json({ error: "durationMinutes must be a whole number between 1 and 1440" }, 400);
      }
      if (!validRequestId(body.bookId)) return json({ error: "A valid bookId is required" }, 400);

      try {
        const book = await env.READING_DB.prepare(
          "SELECT id, completed_on AS completedOn FROM reading_library WHERE id = ?"
        ).bind(body.bookId).first<{ id: string; completedOn: string | null }>();
        if (!book) return json({ error: "Book not found. Add it to your reading library first." }, 404);
        if (book.completedOn && body.localDate > book.completedOn) {
          return json({ error: "This book is already marked as completed for that date." }, 400);
        }

        const dailyId = `daily-${body.localDate}-${body.bookId}`;
        await env.READING_DB.prepare(
          "INSERT INTO reading_sessions (id, local_date, duration_minutes, created_at, book_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET duration_minutes = excluded.duration_minutes, created_at = excluded.created_at"
        ).bind(
          dailyId,
          body.localDate,
          body.durationMinutes,
          new Date().toISOString(),
          body.bookId
        ).run();

        return json({
          success: true,
          savedForDate: body.localDate,
          bookId: body.bookId,
          ...(await readingSummaryData(env.READING_DB))
        });
      } catch {
        return json({ error: "Daily reading total could not be saved" }, 500);
      }
    }

    if (url.pathname === "/api/reading/session" && request.method === "POST") {
      if (!authorized(request, env.READING_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);

      let body: { requestId?: unknown; localDate?: unknown; durationMinutes?: unknown };
      try {
        body = await request.json() as typeof body;
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      if (!validRequestId(body.requestId)) return json({ error: "A valid requestId is required" }, 400);
      if (!validLocalDate(body.localDate)) return json({ error: "A valid 2027 localDate is required" }, 400);
      if (!Number.isInteger(body.durationMinutes) ||
          Number(body.durationMinutes) < 1 ||
          Number(body.durationMinutes) > 1440) {
        return json({ error: "durationMinutes must be a whole number between 1 and 1440" }, 400);
      }

      try {
        const result = await env.READING_DB.prepare(
          "INSERT OR IGNORE INTO reading_sessions (id, local_date, duration_minutes, created_at) VALUES (?, ?, ?, ?)"
        ).bind(
          body.requestId,
          body.localDate,
          body.durationMinutes,
          new Date().toISOString()
        ).run();

        return json({
          success: true,
          duplicate: (result.meta?.changes ?? 0) === 0,
          ...(await readingSummaryData(env.READING_DB))
        });
      } catch {
        return json({ error: "Reading session could not be saved" }, 500);
      }
    }

    if (url.pathname === "/api/reading/book" && request.method === "POST") {
      if (!authorized(request, env.READING_API_TOKEN)) {
        return json({ error: "Unauthorized" }, 401);
      }
      if (!env.READING_DB) return json({ error: "Reading database is not connected yet" }, 503);

      let body: { requestId?: unknown; title?: unknown; completedOn?: unknown };
      try {
        body = await request.json() as typeof body;
      } catch {
        return json({ error: "Expected a JSON body" }, 400);
      }

      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (!validRequestId(body.requestId)) return json({ error: "A valid requestId is required" }, 400);
      if (!title || title.length > 160) return json({ error: "A book title of 1–160 characters is required" }, 400);
      if (!validLocalDate(body.completedOn)) return json({ error: "A valid 2027 completedOn date is required" }, 400);

      try {
        const result = await env.READING_DB.prepare(
          "INSERT OR IGNORE INTO reading_books (id, title, completed_on, created_at) VALUES (?, ?, ?, ?)"
        ).bind(
          body.requestId,
          title,
          body.completedOn,
          new Date().toISOString()
        ).run();

        return json({
          success: true,
          duplicate: (result.meta?.changes ?? 0) === 0,
          ...(await readingSummaryData(env.READING_DB))
        });
      } catch {
        return json({ error: "Completed book could not be saved" }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  }
};

async function readingSummaryData(db: D1Database): Promise<{
  totalMinutes: number;
  readingDays: number;
  booksCompleted: number;
}> {
  const [totals, days, books] = await Promise.all([
    db.prepare(
      "SELECT COALESCE(SUM(duration_minutes), 0) AS totalMinutes FROM reading_sessions WHERE local_date >= ? AND local_date < ?"
    ).bind(`${SITE_YEAR}-01-01`, `${SITE_YEAR + 1}-01-01`).first<{ totalMinutes: number }>(),
    db.prepare(
      "SELECT COUNT(*) AS daysCompleted FROM (SELECT local_date FROM reading_sessions WHERE local_date >= ? AND local_date < ? GROUP BY local_date HAVING SUM(duration_minutes) >= ?)"
    ).bind(`${SITE_YEAR}-01-01`, `${SITE_YEAR + 1}-01-01`, DAILY_READING_TARGET_MINUTES).first<{ daysCompleted: number }>(),
    db.prepare(
      "SELECT COUNT(*) AS booksCompleted FROM reading_books WHERE completed_on >= ? AND completed_on < ?"
    ).bind(`${SITE_YEAR}-01-01`, `${SITE_YEAR + 1}-01-01`).first<{ booksCompleted: number }>()
  ]);

  return {
    totalMinutes: Number(totals?.totalMinutes ?? 0),
    readingDays: Number(days?.daysCompleted ?? 0),
    booksCompleted: Number(books?.booksCompleted ?? 0)
  };
}
