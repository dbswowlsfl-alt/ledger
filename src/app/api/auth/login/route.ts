import {
  accountSub,
  verifyAccount,
} from "@/lib/account-store";
import { jsonError } from "@/lib/api-auth";
import {
  clearRateLimit,
  clientKey,
  consumeRateLimit,
} from "@/lib/auth-rate-limit";
import { ensureUserDefaults } from "@/lib/ledger-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const ip = clientKey(request);
  const limited = await consumeRateLimit(`login:${ip}`, 20, 60_000);
  if (!limited.ok) {
    return jsonError(
      `로그인 시도가 너무 많습니다. ${limited.retryAfterSec}초 뒤에 다시 시도해 주세요.`,
      429,
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
  };
  const normalizedUser = (body.username ?? "").trim().toLowerCase().slice(0, 64);
  if (normalizedUser) {
    const pairLimit = await consumeRateLimit(
      `login-pair:${ip}:${normalizedUser}`,
      5,
      15 * 60_000,
    );
    if (!pairLimit.ok) {
      return jsonError(
        `로그인 시도가 너무 많습니다. ${Math.ceil(pairLimit.retryAfterSec / 60)}분 뒤에 다시 시도해 주세요.`,
        429,
      );
    }
  }

  const result = await verifyAccount(body.username ?? "", body.password ?? "");
  if (!result.ok) {
    return jsonError(result.message, 401);
  }
  if (normalizedUser) {
    await clearRateLimit(`login-pair:${ip}:${normalizedUser}`);
  }

  try {
    await ensureUserDefaults(result.account.id);
    const cookie = await mintSessionCookie({
      sub: accountSub(result.account.id),
      name: result.account.displayName,
      sv: result.sessionVersion,
    });
    return new Response(
      JSON.stringify({
        ok: true,
        user: {
          username: result.account.username,
          name: result.account.displayName,
        },
      }),
      {
        status: 200,
        headers: {
          "content-type": "application/json",
          "set-cookie": cookie,
          "cache-control": "private, no-store",
        },
      },
    );
  } catch (error) {
    const message =
      error instanceof Error && error.message === "SESSION_SECRET_required"
        ? "로그인 세션을 준비하지 못했습니다. 잠시 뒤 다시 시도해 주세요."
        : "로그인 세션을 만들지 못했습니다.";
    return jsonError(message, 503);
  }
}
