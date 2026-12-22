import { recoverPasswordWithCode } from "@/lib/account-store";
import { clientKey, consumeRateLimit } from "@/lib/auth-rate-limit";

export async function POST(request: Request) {
  const ip = clientKey(request);
  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    recoveryCode?: string;
    password?: string;
  };
  const normalizedUser = (body.username ?? "").trim().toLowerCase().slice(0, 64);

  const [ipLimit, userLimit] = await Promise.all([
    consumeRateLimit(`recover:${ip}`, 5, 15 * 60_000),
    normalizedUser
      ? consumeRateLimit(`recover-user:${normalizedUser}`, 3, 60 * 60_000)
      : Promise.resolve({ ok: true as const }),
  ]);
  const blocked = !ipLimit.ok
    ? ipLimit
    : !userLimit.ok
      ? userLimit
      : null;
  if (blocked) {
    return Response.json(
      {
        error: `너무 많이 시도했어요. ${Math.ceil(blocked.retryAfterSec / 60)}분 뒤에 다시 해 주세요.`,
      },
      {
        status: 429,
        headers: {
          "cache-control": "private, no-store",
          "retry-after": String(blocked.retryAfterSec),
        },
      },
    );
  }

  const result = await recoverPasswordWithCode(
    body.username ?? "",
    body.recoveryCode ?? "",
    body.password ?? "",
  );

  if (!result.ok) {
    return Response.json(
      { error: result.message },
      {
        status: result.status,
        headers: { "cache-control": "private, no-store" },
      },
    );
  }

  // 세션은 발급하지 않음 — 탈취된 복구 코드로 즉시 로그인되는 경로를 막는다.
  return Response.json(
    {
      ok: true,
      passwordChanged: true,
      message: "비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.",
      username: result.username,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
