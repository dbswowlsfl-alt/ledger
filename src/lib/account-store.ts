import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "@/lib/db";

const scrypt = promisify(scryptCb);
const DUMMY_SALT_HEX = "00112233445566778899aabbccddeeff";
const GENERIC_LOGIN_ERROR = "아이디 또는 비밀번호가 올바르지 않습니다.";

export const LOGIN_FAIL_LIMIT = 5;
export const LOGIN_LOCK_MINUTES = 15;

export type Account = {
  id: string;
  username: string;
  displayName: string;
};

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const u = normalizeUsername(raw);
  if (u.length < 3 || u.length > 32) return "아이디는 3~32자로 입력해 주세요.";
  if (!/^[a-z0-9._-]+$/.test(u)) {
    return "아이디는 영문 소문자, 숫자, ., _, - 만 사용할 수 있습니다.";
  }
  return null;
}

export function validatePassword(raw: string): string | null {
  if (raw.length < 8) return "비밀번호는 8자 이상이어야 합니다.";
  if (raw.length > 128) return "비밀번호가 너무 깁니다.";
  return null;
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const salt = Buffer.from(saltHex, "hex");
  const derived = (await scrypt(password, salt, 32)) as Buffer;
  return derived.toString("hex");
}

export function accountSub(id: string): string {
  return `user:${id}`;
}

export function accountIdFromSub(sub: string): string | null {
  if (!sub.startsWith("user:")) return null;
  return sub.slice(5) || null;
}

export async function createAccount(
  usernameRaw: string,
  password: string,
  displayName = "",
): Promise<Account> {
  const usernameError = validateUsername(usernameRaw);
  if (usernameError) throw new Error(usernameError);
  const passwordError = validatePassword(password);
  if (passwordError) throw new Error(passwordError);

  const username = normalizeUsername(usernameRaw);
  const salt = randomBytes(16).toString("hex");
  const passwordHash = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  const name = displayName.trim() || username;

  try {
    await sql(
      `insert into accounts
         (id, username, password_hash, salt, display_name)
       values ($1::uuid, $2, $3, $4, $5)`,
      [id, username, passwordHash, salt, name],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("이미 사용 중인 아이디입니다. 다른 아이디를 입력해 주세요.");
    }
    throw error;
  }

  return { id, username, displayName: name };
}

type AccountRow = {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  salt: string;
  session_version: string | number;
};

async function findAccountRow(username: string): Promise<AccountRow | null> {
  const rows = await sql<AccountRow>(
    `select id::text, username, display_name, password_hash, salt,
            coalesce(session_version, 0)::text as session_version
       from accounts
      where lower(username) = $1
      limit 1`,
    [username],
  );
  return rows[0] ?? null;
}

export async function verifyAccount(
  usernameRaw: string,
  password: string,
): Promise<
  | { ok: true; account: Account; sessionVersion: number }
  | { ok: false; message: string }
> {
  const username = normalizeUsername(usernameRaw);
  if (!username || !password) {
    return { ok: false, message: GENERIC_LOGIN_ERROR };
  }

  const row = await findAccountRow(username);
  if (!row) {
    await hashPassword(password, DUMMY_SALT_HEX);
    return { ok: false, message: GENERIC_LOGIN_ERROR };
  }

  const hashed = await hashPassword(password, row.salt);
  const a = Buffer.from(hashed, "hex");
  const b = Buffer.from(row.password_hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, message: GENERIC_LOGIN_ERROR };
  }

  return {
    ok: true,
    account: {
      id: row.id,
      username: row.username,
      displayName: row.display_name || row.username,
    },
    sessionVersion: Number(row.session_version) || 0,
  };
}

export async function getAccountById(id: string): Promise<Account | null> {
  const rows = await sql<{
    id: string;
    username: string;
    display_name: string;
  }>(
    `select id::text, username, display_name
       from accounts where id = $1::uuid limit 1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
  };
}

export async function getSessionVersion(accountId: string): Promise<number> {
  const rows = await sql<{ v: string }>(
    `select coalesce(session_version, 0)::bigint::text as v
       from accounts where id = $1::uuid limit 1`,
    [accountId],
  );
  return Number(rows[0]?.v ?? 0);
}

export async function isSessionVersionValid(session: {
  sub: string;
  sv?: number;
}): Promise<boolean> {
  const accountId = accountIdFromSub(session.sub);
  if (!accountId) return false;
  if (typeof session.sv !== "number" || !Number.isFinite(session.sv)) {
    return false;
  }
  const current = await getSessionVersion(accountId);
  return Math.floor(session.sv) === current;
}
