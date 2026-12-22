import { timingSafeEqual } from "node:crypto";
import { accountIdFromSub } from "@/lib/account-store";
import { jsonError, jsonOk } from "@/lib/api-auth";
import { sql } from "@/lib/db";
import {
  buildInternalSummary,
  validateSummaryRange,
} from "@/lib/internal-summary";


const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 길이가 같을 때만 timingSafeEqual 로 비교한다 (상수 시간 비교). */
function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const expected = process.env.SYNC_SECRET?.trim() ?? "";
  if (!expected) {
    return jsonError("sync_not_configured", 503);
  }

  const provided = request.headers.get("x-sync-secret") ?? "";
  if (!provided || !secretMatches(provided, expected)) {
    return jsonError("unauthorized", 401);
  }

  const url = new URL(request.url);
  const range = validateSummaryRange(
    url.searchParams.get("from"),
    url.searchParams.get("to"),
  );
  if (!range.ok) {
    return jsonError(range.error, 400);
  }

  // 외부 토큰 하나가 명시적으로 허용된 사용자 데이터만 읽을 수 있게 한다.
  // - SYNC_USER_SUB 가 있으면 그 사용자만 허용 (다른 sub 요청은 403).
  // - 없으면 ?sub=user:<uuid> 를 명시해야 하며, 임의 목록 조회는 불가.
  const configuredSub = process.env.SYNC_USER_SUB?.trim() ?? "";
  const querySub = (url.searchParams.get("sub") ?? "").trim();
  let targetSub = "";
  if (configuredSub) {
    if (querySub && querySub !== configuredSub) {
      return jsonError("sub_not_allowed", 403);
    }
    targetSub = configuredSub;
  } else {
    if (!querySub) {
      return jsonError("sub_required", 400);
    }
    targetSub = querySub;
  }

  const userId = accountIdFromSub(targetSub);
  if (!userId || !UUID_RE.test(userId)) {
    return jsonError("invalid_sub", 400);
  }

  try {
    const exists = await sql<{ id: string }>(
      `select id::text from accounts where id = $1::uuid limit 1`,
      [userId],
    );
    if (!exists[0]) {
      return jsonError("user_not_found", 404);
    }
    const summary = await buildInternalSummary(userId, range.from, range.to);
    return jsonOk(summary);
  } catch {
    return jsonError("summary_failed", 500);
  }
}
