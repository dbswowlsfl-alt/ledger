import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "@/lib/db";

const COOKIE = "ledger_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 30;
const SECRET_NAME = "session";

const globalForSession = globalThis as typeof globalThis & {
  __ledgerSessionSecret?: string;
  __ledgerSessionSecretLoad?: Promise<string>;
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

async function loadOrCreatePersistedSecret(): Promise<string> {
  const existing = await sql<{ value: string }>(
    `select value from app_secrets where name = $1 limit 1`,
    [SECRET_NAME],
  );
  const current = existing[0]?.value?.trim();
  if (current) return current;

  const generated = randomBytes(32).toString("hex");
  await sql(
    `insert into app_secrets (name, value) values ($1, $2)
     on conflict (name) do nothing`,
    [SECRET_NAME, generated],
  );
  const stored = await sql<{ value: string }>(
    `select value from app_secrets where name = $1 limit 1`,
    [SECRET_NAME],
  );
  const value = stored[0]?.value?.trim();
  if (!value) throw new Error("SESSION_SECRET_required");
  return value;
}

export async function sessionSecret(): Promise<string> {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (globalForSession.__ledgerSessionSecret) {
    return globalForSession.__ledgerSessionSecret;
  }
  globalForSession.__ledgerSessionSecretLoad ??= loadOrCreatePersistedSecret()
    .then((value) => {
      globalForSession.__ledgerSessionSecret = value;
      return value;
    })
    .catch((error: unknown) => {
      globalForSession.__ledgerSessionSecretLoad = undefined;
      throw error;
    });
  return globalForSession.__ledgerSessionSecretLoad;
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

async function sign(payloadB64: string): Promise<string> {
  return b64url(
    createHmac("sha256", await sessionSecret()).update(payloadB64).digest(),
  );
}

export async function mintSessionCookie(
  session: Omit<AppSession, "exp"> & { sv: number },
): Promise<string> {
  const body: AppSession = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SEC,
    sv: Math.floor(session.sv),
  };
  const payload = b64url(JSON.stringify(body));
  const token = `${payload}.${await sign(payload)}`;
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

export async function readSessionFromRequest(
  request: Request,
): Promise<AppSession | null> {
  const raw = request.headers.get("cookie") ?? "";
  const match = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!match?.[1]) return null;
  try {
    const [payload, sig] = match[1].split(".");
    if (!payload || !sig) return null;
    const expected = await sign(payload);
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
