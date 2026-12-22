/**
 * Pure helpers for the 1-tap side-income split (부업 수입 자동 분배).
 * No DB or React imports so the rules can be unit-tested directly.
 */

export type SideSplit = {
  debt: number;
  jar1: number;
  jar2: number;
};

export type SideSplitResult = {
  debt: number;
  jar1: number;
  jar2: number;
};

export const DEFAULT_SIDE_SPLIT: SideSplit = { debt: 50, jar1: 30, jar2: 20 };

function toPercent(value: unknown, fallback: number): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, n));
}

export function normalizeSideSplit(raw: {
  debt?: unknown;
  jar1?: unknown;
  jar2?: unknown;
}): SideSplit {
  return {
    debt: toPercent(raw.debt, DEFAULT_SIDE_SPLIT.debt),
    jar1: toPercent(raw.jar1, DEFAULT_SIDE_SPLIT.jar1),
    jar2: toPercent(raw.jar2, DEFAULT_SIDE_SPLIT.jar2),
  };
}

/** Returns an error message when the ratios are invalid; null when valid. */
export function validateSideSplit(split: SideSplit): string | null {
  const values = [split.debt, split.jar1, split.jar2];
  if (values.some((v) => !Number.isInteger(v) || v < 0 || v > 100)) {
    return "분배 비율은 0~100 사이 정수로 입력해 주세요.";
  }
  if (split.debt + split.jar1 + split.jar2 !== 100) {
    return "분배 비율의 합계가 100%가 되어야 합니다.";
  }
  return null;
}

/**
 * Split an amount by percentage so the parts always add up to the exact amount
 * (0원 remainder). Floor each share, then hand the leftover won one by one to
 * the buckets with the largest ratio (ties keep debt → jar1 → jar2 order).
 */
export function splitSideIncome(amount: number, split: SideSplit): SideSplitResult {
  const total = Number.isFinite(amount) ? Math.max(0, Math.trunc(amount)) : 0;
  const safe: SideSplit = {
    debt: toPercent(split.debt, 0),
    jar1: toPercent(split.jar1, 0),
    jar2: toPercent(split.jar2, 0),
  };
  const result: SideSplitResult = {
    debt: Math.floor((total * safe.debt) / 100),
    jar1: Math.floor((total * safe.jar1) / 100),
    jar2: Math.floor((total * safe.jar2) / 100),
  };
  let remainder = total - (result.debt + result.jar1 + result.jar2);
  const order: Array<keyof SideSplit> = (["debt", "jar1", "jar2"] as const)
    .map((key, index) => ({ key, ratio: safe[key], index }))
    .sort((a, b) => b.ratio - a.ratio || a.index - b.index)
    .map((entry) => entry.key);
  let cursor = 0;
  let guard = 0;
  while (remainder > 0 && guard < 300) {
    const key = order[cursor % order.length]!;
    cursor += 1;
    guard += 1;
    if (safe[key] <= 0 && guard < order.length * 2) continue;
    if (safe[key] <= 0) {
      // Every bucket has 0% but there is still money: keep everything in jar1.
      result.jar1 += remainder;
      remainder = 0;
      break;
    }
    result[key] += 1;
    remainder -= 1;
  }
  return result;
}
