"use strict";

const http = require("http");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const SEED_DIR = path.join(ROOT, "data");
const PASSWORD_FILE = path.join(ROOT, "admin-password.txt");

function loadAdminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  try {
    return fs.readFileSync(PASSWORD_FILE, "utf8").replace(/^\uFEFF/, "").trim();
  } catch {
    return "";
  }
}

const ADMIN_PASSWORD = loadAdminPassword();
const ADMIN_ENABLED = ADMIN_PASSWORD.length >= 8;
const TRUST_PROXY = process.env.TRUST_PROXY || "auto";

function fromLocalProxy(req) {
  const addr = req.socket.remoteAddress;
  if (!addr) return true;
  const ip = addr.replace(/^::ffff:/, "");
  return (
    ip === "::1" ||
    /^127\./.test(ip) ||
    /^10\./.test(ip) ||
    /^192\.168\./.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^f[cd][0-9a-f]{2}:/i.test(ip) ||
    /^fe80:/i.test(ip)
  );
}

function normalizeOrigin(value) {
  try {
    return value ? new URL(value).origin : "";
  } catch {
    return "";
  }
}

const COOKIE = "lb_admin";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_BODY = 256 * 1024;
const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
const MAX_SESSIONS = 20;
const PUBLIC_ORIGIN = normalizeOrigin(process.env.PUBLIC_ORIGIN);
const PASSWORD_HASH = crypto.createHash("sha256").update(ADMIN_PASSWORD).digest();

const DATA_FILES = new Set(["leaderboard.json", "rewards.json", "settings.json"]);
const PUBLIC_TOP = new Set(["assets", "config", "leaderboard", "rewards", "index.html"]);
const ADMIN_PAGE = path.join(ROOT, "leaderboard", "admin", "index.html");
const ADMIN_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const ADMIN_ALIAS = /^\/leaderboards?\/admin\/?$/;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2"
};

/* ---------- helpers ---------- */

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    ...headers
  });
  res.end(body);
}

function sendJson(res, status, obj, headers = {}) {
  send(res, status, JSON.stringify(obj), { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
}

function safeDecode(pathname) {
  try {
    const decoded = decodeURIComponent(pathname);
    return decoded.includes("\0") ? null : decoded;
  } catch {
    return null;
  }
}

function clientKey(req) {
  if (TRUST_PROXY === "1" || (TRUST_PROXY !== "0" && fromLocalProxy(req))) {
    const parts = String(req.headers["x-forwarded-for"] || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return req.socket.remoteAddress || "unknown";
}

function parseCookies(header) {
  const out = {};
  String(header || "")
    .split(";")
    .forEach((pair) => {
      const i = pair.indexOf("=");
      if (i > 0) out[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    });
  return out;
}

const sessions = new Map();
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

function createSession() {
  const now = Date.now();
  while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  const token = crypto.randomBytes(32).toString("base64url");
  sessions.set(hashToken(token), { expires: now + SESSION_TTL_MS, last: now });
  return token;
}

function validToken(token) {
  if (!ADMIN_ENABLED || typeof token !== "string" || token.length > 100) return false;
  const key = hashToken(token);
  const session = sessions.get(key);
  if (!session) return false;
  const now = Date.now();
  if (session.expires <= now || now - session.last > SESSION_IDLE_MS) {
    sessions.delete(key);
    return false;
  }
  session.last = now;
  return true;
}

function revokeToken(token) {
  if (typeof token === "string") sessions.delete(hashToken(token));
}

setInterval(() => {
  const now = Date.now();
  for (const [key, s] of sessions) if (s.expires <= now || now - s.last > SESSION_IDLE_MS) sessions.delete(key);
}, 60 * 1000).unref();

function isAuthed(req) {
  return validToken(parseCookies(req.headers.cookie)[COOKIE]);
}

function isHttps(req) {
  return Boolean(req.socket.encrypted) || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
}

function cookieHeader(req, value, maxAgeSec) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${isHttps(req) ? "; Secure" : ""}`;
}

function sameOrigin(req) {
  const site = req.headers["sec-fetch-site"];
  if (site) return site === "same-origin" || site === "none";
  const origin = req.headers.origin;
  const claimed = origin && origin !== "null" ? origin : req.headers.referer;
  if (!claimed) return false;
  if (PUBLIC_ORIGIN) return normalizeOrigin(claimed) === PUBLIC_ORIGIN;
  try {
    const host = String(req.headers.host || "").toLowerCase();
    return Boolean(host) && new URL(claimed).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooBig = false;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (tooBig) return;
      if (size > MAX_BODY) {
        tooBig = true;
        chunks.length = 0;
        reject(Object.assign(new Error("Body too large"), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("Invalid JSON"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

/* ---------- brute-force protection ---------- */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_KEY = 5;
const MAX_GLOBAL = 30;
const attempts = new Map();
const globalAttempts = { count: 0, first: 0 };

function fresh(entry, now) {
  return entry && now - entry.first < WINDOW_MS;
}

function lockedFor(key) {
  const now = Date.now();
  const own = attempts.get(key);
  if (fresh(own, now) && own.count >= MAX_PER_KEY) return WINDOW_MS - (now - own.first);
  if (fresh(globalAttempts, now) && globalAttempts.count >= MAX_GLOBAL) return WINDOW_MS - (now - globalAttempts.first);
  return 0;
}

function recordFailure(key) {
  const now = Date.now();
  const own = attempts.get(key);
  if (fresh(own, now)) own.count += 1;
  else attempts.set(key, { count: 1, first: now });
  if (fresh(globalAttempts, now)) globalAttempts.count += 1;
  else {
    globalAttempts.count = 1;
    globalAttempts.first = now;
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) if (!fresh(entry, now)) attempts.delete(key);
}, 60 * 1000).unref();

function passwordMatches(candidate) {
  const hash = crypto.createHash("sha256").update(String(candidate)).digest();
  return crypto.timingSafeEqual(hash, PASSWORD_HASH);
}

/* ---------- data storage ---------- */

async function ensureData() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  for (const name of DATA_FILES) {
    const target = path.join(DATA_DIR, name);
    if (fs.existsSync(target)) continue;
    const seed = path.join(SEED_DIR, name);
    if (fs.existsSync(seed)) await fsp.copyFile(seed, target);
  }
}

async function readData(name) {
  try {
    return JSON.parse(await fsp.readFile(path.join(DATA_DIR, name), "utf8"));
  } catch {
    return {};
  }
}

let writeQueue = Promise.resolve();

function writeData(name, obj) {
  const job = writeQueue.then(async () => {
    const target = path.join(DATA_DIR, name);
    const tmp = path.join(DATA_DIR, `.${name}.${crypto.randomBytes(6).toString("hex")}.tmp`);
    const handle = await fsp.open(tmp, "w");
    try {
      await handle.writeFile(JSON.stringify(obj, null, 2) + "\n");
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fsp.rename(tmp, target);
  });
  writeQueue = job.catch(() => {});
  return job;
}

/* ---------- validation ---------- */

class Invalid extends Error {}

const fail = (msg) => {
  throw new Invalid(msg);
};

function num(value, label, { min = 0, max = 1e12, decimals = 2 } = {}) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) fail(`${label} must be a number`);
  if (n < min || n > max) fail(`${label} must be between ${min} and ${max}`);
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function text(value, label, { max = 40, allowEmpty = false } = {}) {
  if (typeof value !== "string") fail(`${label} must be text`);
  const s = value.replace(/\s+/g, " ").trim();
  if (!s && !allowEmpty) fail(`${label} is required`);
  if (s.length > max) fail(`${label} is too long (max ${max} characters)`);
  if (/[\u0000-\u001f\u007f<>]/.test(s)) fail(`${label} contains invalid characters`);
  return s;
}

function isoDate(value, label) {
  const d = new Date(value);
  if (typeof value !== "string" || Number.isNaN(d.getTime())) fail(`${label} is not a valid date`);
  return d.toISOString();
}

function httpUrl(value, label) {
  if (typeof value !== "string") fail(`${label} must be text`);
  const s = value.trim();
  if (!s) return "";
  if (s.length > 300) fail(`${label} is too long`);
  let u;
  try {
    u = new URL(s);
  } catch {
    fail(`${label} is not a valid URL`);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") fail(`${label} must start with https://`);
  return u.href;
}

function iconId(value, label) {
  if (typeof value !== "string" || !/^[a-z0-9-]{1,40}$/.test(value)) fail(`${label} is not a valid icon`);
  if (!fs.existsSync(path.join(ROOT, "assets", "ranks", `${value}.webp`))) fail(`${label}: no such icon`);
  return value;
}

function validateLeaderboard(body, current) {
  if (!body || typeof body !== "object") fail("Invalid request");
  if (!Array.isArray(body.players) || body.players.length > 500) fail("players must be a list of up to 500 entries");
  const seen = new Set();
  const players = body.players.map((p, i) => {
    const name = text(p && p.name, `Player ${i + 1} name`);
    const key = name.toLowerCase();
    if (seen.has(key)) fail(`Duplicate player name: ${name}`);
    seen.add(key);
    return { name, wagered: num(p.wagered, `Wager for ${name}`) };
  });
  if (!Array.isArray(body.prizes) || body.prizes.length < 3 || body.prizes.length > 100) fail("prizes must contain between 3 and 100 places");
  const prizes = body.prizes.map((p, i) => num(p, `Prize for place ${i + 1}`, { max: 1e9 }));
  const next = { ...current, endsAt: isoDate(body.endsAt, "End date"), prizes, players };
  if (body.period !== undefined) next.period = text(body.period, "Period", { max: 60, allowEmpty: true });
  return next;
}

function validateRewards(body, current) {
  if (!body || typeof body !== "object") fail("Invalid request");
  if (!Array.isArray(body.ladder) || body.ladder.length < 1 || body.ladder.length > 20) fail("ladder must contain between 1 and 20 tiers");
  const ladder = body.ladder
    .map((t, i) => ({
      icon: iconId(t && t.icon, `Tier ${i + 1} icon`),
      name: text(t.name, `Tier ${i + 1} name`),
      wager: num(t.wager, `Tier ${i + 1} wager`, { min: 1 }),
      reward: num(t.reward, `Tier ${i + 1} reward`, { max: 1e9 })
    }))
    .sort((a, b) => a.wager - b.wager);
  const o = body.overdrive;
  if (!o || typeof o !== "object") fail("overdrive is required");
  const overdrive = {
    icon: iconId(o.icon, "Overdrive icon"),
    after: num(o.after, "Overdrive start", { max: 1e12 }),
    step: num(o.step, "Overdrive step", { min: 1 }),
    reward: num(o.reward, "Overdrive reward", { max: 1e9 }),
    upTo: num(o.upTo, "Overdrive limit", { max: 1e12 })
  };
  if (overdrive.upTo < overdrive.after) fail("Overdrive limit must not be lower than its start");
  return {
    ...current,
    resetsAt: isoDate(body.resetsAt, "Reset date"),
    claimText: text(body.claimText, "Claim text", { max: 80 }),
    ladder,
    overdrive
  };
}

function validateSettings(body, current) {
  if (!body || typeof body !== "object") fail("Invalid request");
  return { ...current, DISCORD_URL: httpUrl(body.DISCORD_URL, "Discord link") };
}

/* ---------- admin API ---------- */

const SAVERS = {
  leaderboard: ["leaderboard.json", validateLeaderboard],
  rewards: ["rewards.json", validateRewards],
  settings: ["settings.json", validateSettings]
};

async function route(req, res, url) {
  const pathname = url.pathname;

  if (pathname.startsWith("/api/")) {
    if (!pathname.startsWith("/api/admin/")) return sendJson(res, 404, { error: "Not found" });
    if (!ADMIN_ENABLED) {
      return sendJson(res, 503, { error: "Admin is disabled. Put a password (at least 8 characters) in admin-password.txt, or set ADMIN_PASSWORD, and restart." });
    }
    const action = pathname.slice("/api/admin/".length);

    if (req.method === "GET" && action === "session") return sendJson(res, 200, { authenticated: isAuthed(req) });

    if (req.method === "GET" && action === "data") {
      if (!isAuthed(req)) return sendJson(res, 401, { error: "Not signed in" });
      const [leaderboard, rewards, settings] = await Promise.all([readData("leaderboard.json"), readData("rewards.json"), readData("settings.json")]);
      return sendJson(res, 200, { leaderboard, rewards, settings });
    }

    if (req.method !== "POST" && req.method !== "PUT") return sendJson(res, 405, { error: "Method not allowed" });
    if (!sameOrigin(req)) return sendJson(res, 403, { error: "Cross-site request refused" });
    if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
      return sendJson(res, 415, { error: "Content-Type must be application/json" });
    }

    if (req.method === "POST" && action === "login") {
      const key = clientKey(req);
      const wait = lockedFor(key);
      if (wait > 0) {
        return sendJson(res, 429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60000)} min.` }, { "Retry-After": String(Math.ceil(wait / 1000)) });
      }
      const body = await readBody(req);
      if (typeof body.password === "string" && body.password.length <= 200 && passwordMatches(body.password)) {
        attempts.delete(key);
        revokeToken(parseCookies(req.headers.cookie)[COOKIE]);
        return sendJson(res, 200, { ok: true }, { "Set-Cookie": cookieHeader(req, createSession(), SESSION_TTL_MS / 1000) });
      }
      recordFailure(key);
      await new Promise((r) => setTimeout(r, 400));
      return sendJson(res, 401, { error: "Wrong password" });
    }

    if (req.method === "POST" && action === "logout") {
      revokeToken(parseCookies(req.headers.cookie)[COOKIE]);
      return sendJson(res, 200, { ok: true }, { "Set-Cookie": cookieHeader(req, "", 0) });
    }

    if (req.method === "PUT" && SAVERS[action]) {
      if (!isAuthed(req)) return sendJson(res, 401, { error: "Not signed in" });
      const [file, validate] = SAVERS[action];
      const body = await readBody(req);
      let next;
      try {
        next = validate(body, await readData(file));
      } catch (err) {
        if (err instanceof Invalid) return sendJson(res, 400, { error: err.message });
        throw err;
      }
      await writeData(file, next);
      return sendJson(res, 200, { ok: true, [action]: next });
    }

    return sendJson(res, 404, { error: "Not found" });
  }

  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed", { Allow: "GET, HEAD" });

  const decoded = safeDecode(pathname);
  if (decoded === null) return send(res, 400, "Bad request", { "Content-Type": "text/plain" });

  if (/^\/leaderboards\/?$/.test(decoded)) return send(res, 301, "", { Location: "/leaderboard/" });

  if (decoded.startsWith("/data/")) {
    const name = decoded.slice("/data/".length);
    if (!DATA_FILES.has(name)) return send(res, 404, "Not found", { "Content-Type": "text/plain" });
    return serveFile(req, res, path.join(DATA_DIR, name), { "Cache-Control": "no-store" });
  }

  if (ADMIN_ALIAS.test(decoded)) {
    return serveFile(req, res, ADMIN_PAGE, { "X-Robots-Tag": "noindex, nofollow, noarchive", "Cache-Control": "no-store", "Content-Security-Policy": ADMIN_CSP });
  }

  const clean = path.posix.normalize("/" + decoded);
  const segments = clean.split("/").filter(Boolean);
  if (segments.some((s) => s.startsWith("."))) return send(res, 404, "Not found", { "Content-Type": "text/plain" });
  if (segments.length === 0) segments.push("index.html");
  if (!PUBLIC_TOP.has(segments[0])) return send(res, 404, "Not found", { "Content-Type": "text/plain" });

  let file = path.join(ROOT, ...segments);
  let real;
  try {
    real = await fsp.realpath(file);
  } catch {
    return send(res, 404, "Not found", { "Content-Type": "text/plain" });
  }
  if (real !== ROOT && !real.startsWith(ROOT + path.sep)) return send(res, 404, "Not found", { "Content-Type": "text/plain" });

  if ((await fsp.stat(real)).isDirectory()) {
    if (!pathname.endsWith("/")) return send(res, 301, "", { Location: pathname + "/" + url.search });
    file = path.join(real, "index.html");
  } else {
    file = real;
  }

  const extra = clean.startsWith("/leaderboard/admin") ? { "X-Robots-Tag": "noindex, nofollow, noarchive", "Cache-Control": "no-store", "Content-Security-Policy": ADMIN_CSP } : {};
  return serveFile(req, res, file, extra);
}

async function serveFile(req, res, file, extra = {}) {
  let body;
  try {
    body = await fsp.readFile(file);
  } catch {
    return send(res, 404, "Not found", { "Content-Type": "text/plain" });
  }
  send(res, 200, req.method === "HEAD" ? "" : body, {
    "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
    "Content-Length": body.length,
    "Cache-Control": "no-cache",
    ...extra
  });
}

const server = http.createServer((req, res) => {
  if (isHttps(req)) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    return send(res, 400, "Bad request", { "Content-Type": "text/plain" });
  }
  route(req, res, url).catch((err) => {
    if (res.headersSent) return res.end();
    if (err && err.status) {
      if (err.status === 413) res.on("finish", () => req.destroy());
      return sendJson(res, err.status, { error: err.message }, err.status === 413 ? { Connection: "close" } : {});
    }
    console.error("Request failed:", err && err.message);
    sendJson(res, 500, { error: "Server error" });
  });
});

ensureData()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Site running at http://localhost:${PORT}/`);
      console.log(`Data directory: ${DATA_DIR}`);
      console.log(ADMIN_ENABLED ? "Admin panel: /leaderboard/admin/" : "Admin panel disabled (put a password of 8+ characters in admin-password.txt).");
    });
  })
  .catch((err) => {
    console.error("Could not prepare the data directory:", err.message);
    process.exit(1);
  });
