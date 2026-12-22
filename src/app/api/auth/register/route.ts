import { accountSub, createAccount, getSessionVersion } from "@/lib/account-store";
import { clientKey, consumeRateLimit } from "@/lib/auth-rate-limit";
import { jsonError, jsonOk } from "@/lib/api-auth";
import { ensureUserDefaults } from "@/lib/ledger-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const ip = clientKey(request);
  const limited = await consumeRateLimit(`register:${ip}`, 8, 60 * 60_000);
  if (!limited.ok) {
    return jsonError(
      `가입 시도가 너무 많습니다. ${Math.ceil(limited.retryAfterSec / 60)}분 뒤에 다시 시도해 주세요.`,
      429,
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
    displayName?: string;
    website?: string;
  };
  if (typeof body.website === "string" && body.website.trim()) {
    return jsonOk({ ok: true });
  }

  try {
    const account = await createAccount(
      body.username ?? "",
      body.password ?? "",
      body.displayName ?? "",
    );
    await ensureUserDefaults(account.id);
    const sv = await getSessionVersion(account.id);
    const cookie = await mintSessionCookie({
      sub: accountSub(account.id),
      name: account.displayName,
      sv,
    });
    return new Response(
      JSON.stringify({
        ok: true,
        user: { username: account.username, name: account.displayName },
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
    const secretMissing =
      error instanceof Error && error.message === "SESSION_SECRET_required";
    const message = secretMissing
      ? "로그인 세션을 준비하지 못했습니다. 잠시 뒤 다시 시도해 주세요."
      : error instanceof Error
        ? error.message
        : "가입에 실패했습니다.";
    return jsonError(message, secretMissing ? 503 : 400);
  }
}
