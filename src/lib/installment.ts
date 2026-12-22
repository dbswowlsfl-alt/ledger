/**
 * Pure helpers for card installments (할부) and prepaid/expected-bill math.
 * No DB or React imports so the rules can be unit-tested directly.
 */

export const MAX_INSTALLMENT_MONTHS = 36;

export function clampInstallmentMonths(value: unknown): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_INSTALLMENT_MONTHS, n);
}

/**
 * Split an amount evenly across `months` installments.
 * The remainder won is added to the first installment so the sum is exact.
 */
export function splitInstallment(amount: number, months: number): number[] {
  const total = Math.max(0, Math.trunc(Number.isFinite(amount) ? amount : 0));
  const count = clampInstallmentMonths(months);
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return Array.from({ length: count }, (_, index) =>
    index === 0 ? base + remainder : base,
  );
}

/** Monthly payment of the first installment (carries the remainder won). */
export function firstInstallmentAmount(amount: number, months: number): number {
  return splitInstallment(amount, months)[0] ?? 0;
}

/** Shift a `YYYY-MM` month key by `delta` months. */
export function addMonthsKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const total = year! * 12 + (month! - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
}

/** Number of whole months from `fromKey` to `toKey` (`toKey - fromKey`). */
export function monthDiff(fromKey: string, toKey: string): number {
  const [fy, fm] = fromKey.split("-").map(Number);
  const [ty, tm] = toKey.split("-").map(Number);
  return (ty! - fy!) * 12 + (tm! - fm!);
}

/**
 * Installment slice billed in `billingMonthKey` for a purchase made in
 * `startMonthKey`: the first slice lands in the purchase month, and the plan
 * runs for `months` consecutive months (inclusive of the purchase month).
 * Returns 0 outside that window.
 */
export function installmentAmountForMonth(
  amount: number,
  months: number,
  startMonthKey: string,
  billingMonthKey: string,
): number {
  const count = clampInstallmentMonths(months);
  const offset = monthDiff(startMonthKey, billingMonthKey);
  if (offset < 0 || offset >= count) return 0;
  return splitInstallment(amount, count)[offset] ?? 0;
}

export type BillingTx = {
  date: string;
  amount: number;
  prepaid?: boolean;
  installmentMonths?: number;
};

/** This transaction's share of a card bill for `billingMonthKey` (YYYY-MM). */
export function billingAmountForMonth(
  tx: BillingTx,
  billingMonthKey: string,
): number {
  if (tx.prepaid) return 0;
  const startMonthKey = tx.date.slice(0, 7);
  return installmentAmountForMonth(
    tx.amount,
    tx.installmentMonths ?? 1,
    startMonthKey,
    billingMonthKey,
  );
}

/** Total card bill for `billingMonthKey` from the given transactions. */
export function billingTotalForMonth(
  items: BillingTx[],
  billingMonthKey: string,
): number {
  return items.reduce(
    (sum, tx) => sum + billingAmountForMonth(tx, billingMonthKey),
    0,
  );
}

export type CardBillSummary = {
  /** 이번 달 사용액: 등록 지출 + (토글 켜짐 시) 결제 예정액 포함분 */
  spent: number;
  monthExpenseTotal: number;
  prepaidThisMonth: number;
  expectedIncluded: number;
  computedDue: number;
  manualDue: boolean;
  baseDue: number;
  prepaidDeduction: number;
  /** 모두의카드 페이백 차감액 (선결제 차감 후 남은 납부액에서 차감) */
  paybackDeduction: number;
  dueAmount: number;
  billingDue: number;
};

/**
 * Card usage + next-bill math.
 * - Prepaid transactions still count in month usage / performance (spent).
 * - Prepaid amounts are deducted from the next billing due.
 * - When `includeExpectedBill` is on, the manually entered statement amount
 *   (minus this month's prepaid amount) is added to usage/performance.
 * - Installment plans contribute only their slice for `billingMonthKey`.
 * - 모두의카드 페이백(paybackAmount)은 수입/지출이 아니라 결제일 납부액에서만 차감된다.
 */
export function summarizeCardBill(input: {
  statementAmount: number;
  includeExpectedBill: boolean;
  monthItems: BillingTx[];
  billingItems: BillingTx[];
  billingMonthKey: string;
  paybackAmount?: number;
}): CardBillSummary {
  const paybackAmount = Math.max(
    0,
    Math.trunc(Number.isFinite(input.paybackAmount) ? (input.paybackAmount as number) : 0),
  );
  const statementAmount = Math.max(
    0,
    Math.trunc(Number.isFinite(input.statementAmount) ? input.statementAmount : 0),
  );
  const monthExpenseTotal = input.monthItems.reduce(
    (sum, tx) => sum + Math.max(0, Math.trunc(tx.amount)),
    0,
  );
  const prepaidThisMonth = input.monthItems
    .filter((tx) => tx.prepaid)
    .reduce((sum, tx) => sum + Math.max(0, Math.trunc(tx.amount)), 0);
  const expectedIncluded =
    input.includeExpectedBill && statementAmount > 0
      ? Math.max(0, statementAmount - prepaidThisMonth)
      : 0;
  const spent = monthExpenseTotal + expectedIncluded;
  const computedDue = billingTotalForMonth(input.billingItems, input.billingMonthKey);
  const manualDue = statementAmount > 0;
  const baseDue = manualDue ? statementAmount : computedDue;
  const prepaidDeduction = Math.min(baseDue, prepaidThisMonth);
  const afterPrepaid = Math.max(0, baseDue - prepaidThisMonth);
  const paybackDeduction = Math.min(afterPrepaid, paybackAmount);
  const dueAmount = Math.max(0, afterPrepaid - paybackDeduction);
  return {
    spent,
    monthExpenseTotal,
    prepaidThisMonth,
    expectedIncluded,
    computedDue,
    manualDue,
    baseDue,
    prepaidDeduction,
    paybackDeduction,
    dueAmount,
    billingDue: dueAmount,
  };
}
