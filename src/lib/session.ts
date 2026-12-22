import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "ledger_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 30;

const globalForSession = globalThis as typeof globalThis & {
  __ledgerDevSessionSecret?: string;
};

export type AppSession = {
  sub: string;
  name: string;
  exp: number;
  sv: number;
};

function isPublishedHost(): boolean {
  return (
    Boolean(process.env.CURSOR_APP_ID?.trim()) || process.env.VERCEL === "1"
  );
}

export function sessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (isPublishedHost() || process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET_required");
  }
  globalForSession.__ledgerDevSessionSecret ??= randomBytes(32).toString("hex");
  return globalForSession.__ledgerDevSessionSecret;
}

function b64url(buf: Buffer | string): string {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf, "utf8");
  return b
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function sign(payloadB64: string): string {
  return b64url(
    createHmac("sha256", sessionSecret()).update(payloadB64).digest(),
  );
}

export function mintSessionCookie(
  session: Omit<AppSession, "exp"> & { sv: number },
): string {
  const body: AppSession = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SEC,
    sv: Math.floor(session.sv),
  };
  const payload = b64url(JSON.stringify(body));
  const token = `${payload}.${sign(payload)}`;
  const secure = isPublishedHost() || process.env.NODE_ENV === "production";
  return [
    `${COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${MAX_AGE_SEC}`,
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function clearSessionCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function readSessionFromRequest(request: Request): AppSession | null {
  const raw = request.headers.get("cookie") ?? "";
  const match = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!match?.[1]) return null;
  try {
    const [payload, sig] = match[1].split(".");
    if (!payload || !sig) return null;
    const expected = sign(payload);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const body = JSON.parse(
      fromB64url(payload).toString("utf8"),
    ) as AppSession;
    if (!body?.sub || typeof body.exp !== "number") return null;
    if (body.exp < Math.floor(Date.now() / 1000)) return null;
    if (!body.sub.startsWith("user:")) return null;
    return body;
  } catch {
    return null;
  }
}
