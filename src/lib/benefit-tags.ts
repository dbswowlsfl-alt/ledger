export const CARD_BENEFIT_MAX_LENGTH = 200;

/**
 * 카드 혜택 문자열을 태그 목록으로 나눈다.
 * - 줄바꿈(\n)과 괄호 밖의 `/`를 구분자로 쓴다.
 * - 괄호 안의 `·`, `,`, `/`는 그대로 둔다.
 *   예: `멤버십 50% (네이버플러스·쿠팡와우)` → 한 태그
 * - 앞뒤·연속 공백을 정리하고 빈 항목은 버린다.
 */
export function splitBenefitTags(
  benefit: string | null | undefined,
): string[] {
  if (typeof benefit !== "string" || benefit.length === 0) return [];
  const tags: string[] = [];
  let current = "";
  let depth = 0;

  const flush = () => {
    const tag = current.replace(/\s+/g, " ").trim();
    if (tag) tags.push(tag);
    current = "";
  };

  for (const ch of benefit) {
    if (ch === "\n" || ch === "\r") {
      flush();
      depth = 0;
      continue;
    }
    if (ch === "(" || ch === "（") {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === ")" || ch === "）") {
      if (depth > 0) depth -= 1;
      current += ch;
      continue;
    }
    if ((ch === "/" || ch === "／") && depth === 0) {
      flush();
      continue;
    }
    current += ch;
  }
  flush();
  return tags;
}
