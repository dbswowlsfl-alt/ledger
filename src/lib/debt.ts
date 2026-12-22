/**
 * Pure helpers for the single-debt tracker (통짜 빚).
 * No DB or React imports so the rules can be unit-tested directly.
 */

export type DebtMilestonePercent = 0 | 25 | 50 | 75 | 100;

function addMonthsToKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const total = year! * 12 + (month! - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
}

function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return `${year}년 ${month}월`;
}

export type DebtState = {
  initialAmount: number;
  remainingAmount: number;
  monthlyTarget: number;
  payday: number | null;
};

export function clampDebtPayday(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const n = Math.trunc(Number(raw));
  if (!Number.isFinite(n)) return null;
  if (n < 1 || n > 31) return null;
  return n;
}

function safeAmount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

/** Amount already repaid (initial − remaining), clamped to [0, initial]. */
export function repaidAmount(debt: DebtState): number {
  const initial = safeAmount(debt.initialAmount);
  const remaining = safeAmount(debt.remainingAmount);
  if (initial <= 0) return 0;
  return Math.max(0, Math.min(initial, initial - remaining));
}

/** Repaid ratio 0..1. */
export function debtProgress(debt: DebtState): number {
  const initial = safeAmount(debt.initialAmount);
  if (initial <= 0) return 0;
  return Math.min(1, Math.max(0, repaidAmount(debt) / initial));
}

/** Highest milestone reached: 0 / 25 / 50 / 75 / 100. */
export function debtMilestone(debt: DebtState): DebtMilestonePercent {
  const initial = safeAmount(debt.initialAmount);
  if (initial <= 0) return 0;
  if (safeAmount(debt.remainingAmount) <= 0) return 100;
  const pct = Math.floor((repaidAmount(debt) / initial) * 100);
  if (pct >= 75) return 75;
  if (pct >= 50) return 50;
  if (pct >= 25) return 25;
  return 0;
}

/** ceil(remaining / monthlyTarget) months; 0 when paid off, null when no target. */
export function monthsToPayoff(
  remainingAmount: number,
  monthlyTarget: number,
): number | null {
  const remaining = safeAmount(remainingAmount);
  const target = safeAmount(monthlyTarget);
  if (remaining <= 0) return 0;
  if (target <= 0) return null;
  return Math.ceil(remaining / target);
}

/** e.g. "2027년 6월 완납 예정" (or "완납!" / "" when not computable). */
export function payoffLabel(
  remainingAmount: number,
  monthlyTarget: number,
  todayKey: string,
): string {
  const months = monthsToPayoff(remainingAmount, monthlyTarget);
  if (months == null) return "";
  if (months === 0) return "완납!";
  const monthKey = addMonthsToKey(todayKey.slice(0, 7), months);
  return `${monthLabel(monthKey)} 완납 예정`;
}

/**
 * How many months earlier the payoff date gets because of this repayment.
 * e.g. remaining 1,000,000 / target 300,000 → 4 months; after 100,000 → 3 months → 1개월 당겨짐.
 */
export function extraRepaymentMonthsSaved(
  remainingBefore: number,
  repaymentAmount: number,
  monthlyTarget: number,
): number {
  const before = monthsToPayoff(remainingBefore, monthlyTarget);
  const after = monthsToPayoff(
    Math.max(0, safeAmount(remainingBefore) - safeAmount(repaymentAmount)),
    monthlyTarget,
  );
  if (before == null || after == null) return 0;
  return Math.max(0, before - after);
}

/** Result remaining after applying a repayment (never below 0). */
export function remainingAfterRepayment(
  remainingBefore: number,
  repaymentAmount: number,
): number {
  return Math.max(0, safeAmount(remainingBefore) - safeAmount(repaymentAmount));
}

export function debtMilestoneMessage(percent: DebtMilestonePercent): string | null {
  if (percent >= 100) return "빚 완납! 진짜 해냈어!";
  if (percent >= 75) return "빚의 75%를 갚았어!";
  if (percent >= 50) return "빚의 절반을 갚았어!";
  if (percent >= 25) return "빚의 25%를 갚았어!";
  return null;
}
