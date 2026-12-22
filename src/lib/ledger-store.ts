import { randomUUID } from "node:crypto";
import { accountIdFromSub } from "@/lib/account-store";
import { CARD_BENEFIT_MAX_LENGTH } from "@/lib/benefit-tags";
import { sql, withTransaction, type TxQuery } from "@/lib/db";
import {
  MAX_INSTALLMENT_MONTHS,
  addMonthsKey,
  billingTotalForMonth,
  clampInstallmentMonths,
  summarizeCardBill,
  type BillingTx,
} from "@/lib/installment";
import {
  clampDebtPayday,
  debtMilestone,
  debtProgress,
  monthsToPayoff,
  payoffLabel,
  remainingAfterRepayment,
  repaidAmount as debtRepaidAmount,
} from "@/lib/debt";
import {
  mergeMilestones,
  milestoneSummary,
  sanitizeMilestoneLabels,
} from "@/lib/milestone";
import {
  normalizeSideSplit,
  splitSideIncome as splitSideIncomeAmounts,
  validateSideSplit,
} from "@/lib/side-income";
import { buildNetWorthSeries } from "@/lib/net-worth";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_INVEST_NAME,
  SALARY_CATEGORY_NAME,
  SIDE_INCOME_CATEGORY_NAME,
  RESELL_LOSS_CATEGORY_NAME,
  CARD_COLORS,
  type BudgetAllocationBucket,
  type BudgetPlan,
  type CardAccount,
  type CardPayback,
  type CardSpend,
  type Category,
  type CategorySpend,
  type CheerPhoto,
  type DailyRecap,
  type Dashboard,
  type DebtRepayment,
  type DebtSummary,
  type DiagnosisBar,
  type FixedCost,
  type FoodBucket,
  type FoodGroup,
  type JarEntry,
  type LimitStatus,
  type NetWorthPoint,
  type PaydayCheck,
  type PresetSuggestion,
  type QuickPreset,
  type ResellItem,
  type ResistLog,
  type ResistSummary,
  type SavingsGoal,
  type SavingsJar,
  type SavingsLog,
  type SpendLevel,
  type Subscription,
  type SubCycle,
  type Transaction,
  type TxType,
  type UserSettings,
} from "@/lib/ledger-types";
import {
  MAX_CHEER_PHOTO_DATA_URL_LENGTH,
  MAX_CHEER_PHOTOS,
  sanitizeCheerQuotes,
} from "@/lib/recap";
import { normalizePresetText } from "@/lib/chosung";
import {
  addDaysKey,
  budgetMonthRange,
  calendarGrid,
  clampMonthKey,
  clampMonthStartDay,
  clampPaydayDay,
  clampWeekStartDay,
  daysInclusive,
  isDateKey,
  isValidMonthKey,
  monthKeyFromDate,
  nextPayday,
  paydayForMonth,
  previousBudgetMonthRange,
  previousWeekRange,
  todayKeyKst,
  weekRange,
  weekdayIndex,
} from "@/lib/time";

const MAX_AMOUNT = 1_000_000_000;
const PREPAID_SOURCE_MAX_LENGTH = 40;
const MAX_BULK_IDS = 200;
const MAX_JARS = 8;
const MAX_JAR_ENTRIES = 60;
const MAX_DEBT_REPAYMENTS = 60;
const DEFAULT_JARS: Array<{ name: string; color: string; sortOrder: number }> = [
  { name: "원필이 저금통", color: "#E91E8C", sortOrder: 0 },
  { name: "여행 저금통", color: "#22C55E", sortOrder: 1 },
];
const JAR_NAME_MAX_LENGTH = 30;
const JAR_DEFAULT_COLOR = "#22C55E";
const RESELL_TITLE_MAX_LENGTH = 40;
const RESELL_BUY_MEMO_PREFIX = "리셀 매입";
const RESELL_SALE_MEMO_PREFIX = "리셀 순수익";
const RESELL_LOSS_MEMO_PREFIX = "리셀 손실";
const RESELL_LOSS_CATEGORY_COLOR = "#F04452";
const ALLOCATION_BUCKET_MAX_LENGTH = 60;
const SIDE_INCOME_SPLIT_MEMO = "부업 자동 분배";
const FOOD_GROUPS = new Set<FoodGroup>(["eat_out", "delivery", "grocery", "cafe"]);
const FOOD_BUCKETS = new Set<FoodBucket>(["meal", "drink"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXTRA_INCOME_CATEGORIES: Array<{ name: string; color: string }> = [
  { name: SIDE_INCOME_CATEGORY_NAME, color: "#2f9e6b" },
  { name: "용돈", color: "#d98a2b" },
  { name: "환급/정산", color: "#4c8f8a" },
];

function userIdFromSub(sub: string): string {
  const id = accountIdFromSub(sub);
  if (!id) throw new Error("로그인이 필요합니다.");
  return id;
}

function asInt(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

function clampAmount(value: unknown, allowZero = false): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) throw new Error("금액을 확인해 주세요.");
  if (allowZero ? n < 0 : n <= 0) throw new Error("금액은 1원 이상이어야 합니다.");
  if (n > MAX_AMOUNT) throw new Error("금액이 너무 큽니다.");
  return n;
}

function clampMemo(raw: unknown): string {
  const memo = typeof raw === "string" ? raw.trim() : "";
  if (memo.length > 80) throw new Error("메모는 80자까지 입력할 수 있습니다.");
  return memo;
}

function clampItem(raw: unknown): string {
  const item = typeof raw === "string" ? raw.trim() : "";
  if (item.length > 80) throw new Error("품목은 80자까지 입력할 수 있습니다.");
  return item;
}

function clampName(raw: unknown, max: number, label: string): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name || name.length > max) {
    throw new Error(`${label}은 1~${max}자로 입력해 주세요.`);
  }
  return name;
}

function clampOptionalName(raw: unknown, max: number, label: string): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (name.length > max) {
    throw new Error(`${label}은 ${max}자까지 입력할 수 있습니다.`);
  }
  return name;
}

function clampPrepaidSource(raw: unknown): string {
  const source = typeof raw === "string" ? raw.trim() : "";
  if (source.length > PREPAID_SOURCE_MAX_LENGTH) {
    throw new Error(`선결제 출처는 ${PREPAID_SOURCE_MAX_LENGTH}자까지 입력할 수 있습니다.`);
  }
  return source;
}

function clampMonths(value: unknown): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return 3;
  return Math.min(12, Math.max(1, n));
}

function parseSplitPercent(raw: unknown, label: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > 100) {
    throw new Error(`${label}은 0~100 사이 정수로 입력해 주세요.`);
  }
  return n;
}

function parseLocalDate(raw: unknown): string {
  return typeof raw === "string" && isDateKey(raw) ? raw : todayKeyKst();
}

function parseBudgetStartMonth(raw: unknown): string {
  if (typeof raw !== "string" || !isValidMonthKey(raw.trim())) {
    throw new Error("예산 시작 월은 YYYY-MM 형식으로 입력해 주세요.");
  }
  return clampMonthKey(raw.trim(), "2027-01");
}

function countable(t: Transaction): boolean {
  return !t.excludedFromBudget;
}

function spendLevel(salary: number, monthExpense: number): SpendLevel {
  if (salary <= 0) return "unset";
  const ratio = monthExpense / salary;
  if (ratio < 0.5) return "easy";
  if (ratio < 0.7) return "ok";
  if (ratio < 0.85) return "tight";
  return "hard";
}

function parseFoodGroup(raw: unknown): FoodGroup | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "string" && FOOD_GROUPS.has(raw as FoodGroup)) {
    return raw as FoodGroup;
  }
  throw new Error("식비 구분을 확인해 주세요.");
}

function parseFoodBucket(raw: unknown): FoodBucket | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "string" && FOOD_BUCKETS.has(raw as FoodBucket)) {
    return raw as FoodBucket;
  }
  throw new Error("식비 구분을 확인해 주세요.");
}

function bucketFromGroup(group: FoodGroup | null): FoodBucket | null {
  if (group === "cafe") return "drink";
  if (group) return "meal";
  return null;
}

function groupFromBucket(
  bucket: FoodBucket | null,
  current: FoodGroup | null,
): FoodGroup | null {
  if (!bucket) return null;
  if (bucket === "drink") return "cafe";
  if (current && current !== "cafe") return current;
  return "eat_out";
}

function limitStatus(spent: number, weeklyLimit: number): LimitStatus {
  if (weeklyLimit <= 0) return "none";
  const ratio = spent / weeklyLimit;
  if (ratio >= 1) return "over";
  if (ratio >= 0.8) return "warn";
  return "ok";
}

function monthlyEquivalent(amount: number, cycle: SubCycle): number {
  return cycle === "yearly" ? Math.round(amount / 12) : amount;
}

function nextBillingDate(today: string, billingDay: number): string {
  const [y, m] = today.split("-").map(Number);
  const thisMonth = `${y}-${String(m).padStart(2, "0")}-${String(billingDay).padStart(2, "0")}`;
  if (thisMonth >= today) return thisMonth;
  let year = y!;
  let month = m! + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(billingDay).padStart(2, "0")}`;
}

function daysUntil(from: string, to: string): number {
  const [ys, ms, ds] = from.split("-").map(Number);
  const [ye, me, de] = to.split("-").map(Number);
  return Math.round(
    (Date.UTC(ye!, me! - 1, de!) - Date.UTC(ys!, ms! - 1, ds!)) / 86_400_000,
  );
}

type SettingsRow = {
  month_start_day: number | string;
  week_start_day: number | string;
  payday: number | string;
  salary_amount: number | string;
  savings_amount: number | string;
  emergency_amount: number | string;
  hide_amounts: boolean | string;
  invest_amount: number | string;
  invest_name: string;
  food_month_limit: number | string;
  savings_goal_name: string;
  savings_goal_amount: number | string;
  savings_goal_saved: number | string;
  emergency_months: number | string;
  emergency_saved: number | string;
  existing_savings_amount: number | string;
  existing_savings_note: string;
  budget_start_month: string;
  debt_initial_amount: number | string;
  debt_remaining_amount: number | string;
  debt_monthly_target: number | string;
  debt_payday: number | string | null;
  milestone_labels: unknown;
  side_split_debt: number | string;
  side_split_jar1: number | string;
  side_split_jar2: number | string;
  jars_seeded: boolean | string;
  cheer_quotes: unknown;
};

type CategoryRow = {
  id: string;
  name: string;
  color: string;
  kind: string;
  sort_order: number | string;
  weekly_limit: number | string;
  food_group: string | null;
  food_bucket: string | null;
};

type TxRow = {
  id: string;
  date: string;
  type: string;
  amount: number | string;
  category_id: string;
  category_name: string;
  category_color: string;
  food_group: string | null;
  food_bucket: string | null;
  memo: string;
  item?: string | null;
  is_reward: boolean | string;
  excluded_from_budget: boolean | string;
  card_id: string | null;
  card_name: string | null;
  prepaid: boolean | string;
  prepaid_source: string;
  prepaid_at: string | Date | null;
  installment_months: number | string;
  resell_buy?: boolean | string | null;
};

type QuickPresetRow = {
  id: string;
  kind: string;
  amount: number | string;
  category_id: string;
  category_name: string;
  category_color: string;
  card_id: string | null;
  card_name: string | null;
  memo: string;
  item: string;
  created_at: string | Date;
};

type ResellRow = {
  id: string;
  title: string;
  cost_amount: number | string;
  card_id: string | null;
  card_name: string | null;
  cost_tx_id: string | null;
  bought_at: string;
  sale_amount: number | string | null;
  sold_at: string | null;
  status: string;
  net_profit: number | string | null;
  sale_tx_id: string | null;
  created_at: string | Date;
};

type CardRow = {
  id: string;
  name: string;
  color: string;
  month_limit: number | string;
  performance_target: number | string;
  benefit: string;
  billing_day: number | string;
  statement_amount: number | string;
  include_expected_bill: boolean | string;
  sort_order: number | string;
  active: boolean | string;
};

type CardPaybackRow = {
  id: string;
  card_id: string;
  card_name: string | null;
  amount: number | string;
  month_key: string;
  date: string;
  memo: string;
  created_at: string | Date;
};

type CardBillingRow = {
  card_id: string;
  date: string;
  amount: number | string;
  prepaid: boolean | string;
  installment_months: number | string;
};

type CardBillingItem = BillingTx & { cardId: string };

type SubRow = {
  id: string;
  name: string;
  amount: number | string;
  cycle: string;
  billing_day: number | string;
  cancel_candidate: boolean | string;
  active: boolean | string;
};

type ResistRow = {
  id: string;
  date: string;
  amount: number | string;
  memo: string;
  allocation_kind: string;
  allocation_jar_id: string | null;
  allocation_amount: number | string;
  allocation_jar_name: string | null;
};

type JarRow = {
  id: string;
  name: string;
  color: string;
  balance: number | string;
  target_amount: number | string;
  sort_order: number | string;
  created_at: string | Date;
};

type JarEntryRow = {
  id: string;
  jar_id: string;
  kind: string;
  amount: number | string;
  memo: string;
  date: string;
  source_kind: string;
  created_at: string | Date;
};

type DebtRepaymentRow = {
  id: string;
  amount: number | string;
  date: string;
  memo: string;
  source_kind: string;
  created_at: string | Date;
};

type BudgetAllocationRow = {
  bucket: string;
  amount: number | string;
  updated_at: string | Date;
};

type FixedRow = {
  id: string;
  name: string;
  amount: number | string;
  billing_day: number | string;
  active: boolean | string;
};

type PaydayRow = {
  period_key: string;
  savings_done: boolean | string;
  emergency_done: boolean | string;
  invest_done: boolean | string;
  subs_reviewed: boolean | string;
};

type SavingsLogRow = {
  id: string;
  period_key: string;
  saved_amount: number | string;
  invest_amount: number | string;
  emergency_amount: number | string;
  memo: string;
};

type SavingsGoalRow = {
  id: string;
  name: string;
  target_amount: number | string;
  saved_amount: number | string;
  sort_order: number | string;
};

type CheerPhotoRow = {
  id: string;
  data_url: string;
  created_at: string | Date;
};

type DailyRecapRow = {
  closed_at: string | Date;
};

function parseMilestoneLabels(raw: unknown): Record<string, string> {
  let value: unknown = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === "string" && entry.trim()) {
      out[key] = entry.trim().slice(0, 30);
    }
  }
  return out;
}

function mapSettings(row: SettingsRow | undefined): UserSettings {
  const investName = (row?.invest_name ?? DEFAULT_INVEST_NAME).trim();
  const sideSplit = normalizeSideSplit({
    debt: row?.side_split_debt,
    jar1: row?.side_split_jar1,
    jar2: row?.side_split_jar2,
  });
  return {
    monthStartDay: clampMonthStartDay(asInt(row?.month_start_day, 1)),
    weekStartDay: clampWeekStartDay(asInt(row?.week_start_day, 1)),
    payday: clampPaydayDay(asInt(row?.payday, 10)),
    salaryAmount: Math.max(0, asInt(row?.salary_amount, 0)),
    savingsAmount: Math.max(0, asInt(row?.savings_amount, 0)),
    emergencyAmount: Math.max(0, asInt(row?.emergency_amount, 0)),
    hideAmounts: asBool(row?.hide_amounts),
    investAmount: Math.max(0, asInt(row?.invest_amount, 0)),
    investName: investName || DEFAULT_INVEST_NAME,
    foodMonthLimit: Math.max(0, asInt(row?.food_month_limit, 0)),
    savingsGoalName: (row?.savings_goal_name ?? "").trim(),
    savingsGoalAmount: Math.max(0, asInt(row?.savings_goal_amount, 0)),
    savingsGoalSaved: Math.max(0, asInt(row?.savings_goal_saved, 0)),
    emergencyMonths: clampMonths(asInt(row?.emergency_months, 3)),
    emergencySaved: Math.max(0, asInt(row?.emergency_saved, 0)),
    existingSavingsAmount: Math.max(0, asInt(row?.existing_savings_amount, 0)),
    existingSavingsNote: (row?.existing_savings_note ?? "").trim(),
    budgetStartMonth: clampMonthKey(row?.budget_start_month, "2027-01"),
    debtInitialAmount: Math.max(0, asInt(row?.debt_initial_amount, 0)),
    debtRemainingAmount: Math.max(0, asInt(row?.debt_remaining_amount, 0)),
    debtMonthlyTarget: Math.max(0, asInt(row?.debt_monthly_target, 0)),
    debtPayday: clampDebtPayday(row?.debt_payday),
    milestoneLabels: parseMilestoneLabels(row?.milestone_labels),
    sideSplitDebt: sideSplit.debt,
    sideSplitJar1: sideSplit.jar1,
    sideSplitJar2: sideSplit.jar2,
    cheerQuotes: sanitizeCheerQuotes(row?.cheer_quotes),
  };
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    kind: row.kind === "income" ? "income" : "expense",
    sortOrder: asInt(row.sort_order, 0),
    weeklyLimit: Math.max(0, asInt(row.weekly_limit, 0)),
    foodGroup:
      row.food_group && FOOD_GROUPS.has(row.food_group as FoodGroup)
        ? (row.food_group as FoodGroup)
        : null,
    foodBucket:
      row.food_bucket && FOOD_BUCKETS.has(row.food_bucket as FoodBucket)
        ? (row.food_bucket as FoodBucket)
        : bucketFromGroup(
            row.food_group && FOOD_GROUPS.has(row.food_group as FoodGroup)
              ? (row.food_group as FoodGroup)
              : null,
          ),
  };
}

function mapTx(row: TxRow): Transaction {
  return {
    id: row.id,
    date: row.date.slice(0, 10),
    type: row.type === "income" ? "income" : "expense",
    amount: asInt(row.amount, 0),
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryColor: row.category_color,
    foodGroup:
      row.food_group && FOOD_GROUPS.has(row.food_group as FoodGroup)
        ? (row.food_group as FoodGroup)
        : null,
    foodBucket:
      row.food_bucket && FOOD_BUCKETS.has(row.food_bucket as FoodBucket)
        ? (row.food_bucket as FoodBucket)
        : bucketFromGroup(
            row.food_group && FOOD_GROUPS.has(row.food_group as FoodGroup)
              ? (row.food_group as FoodGroup)
              : null,
          ),
    memo: row.memo ?? "",
    item: (row.item ?? "").trim(),
    isReward: asBool(row.is_reward),
    excludedFromBudget: asBool(row.excluded_from_budget),
    cardId: row.card_id,
    cardName: row.card_name,
    prepaid: asBool(row.prepaid),
    prepaidSource: (row.prepaid_source ?? "").trim(),
    prepaidAt: row.prepaid_at ? isoFromDb(row.prepaid_at) : null,
    installmentMonths: clampInstallmentMonths(row.installment_months),
    resellBuy: asBool(row.resell_buy ?? false),
  };
}

function mapCard(row: CardRow): CardAccount {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    monthLimit: Math.max(0, asInt(row.month_limit, 0)),
    performanceTarget: Math.max(0, asInt(row.performance_target, 0)),
    benefit: (row.benefit ?? "").trim(),
    billingDay: Math.max(0, Math.min(28, asInt(row.billing_day, 0))),
    statementAmount: Math.max(0, asInt(row.statement_amount, 0)),
    includeExpectedBill: asBool(row.include_expected_bill),
    sortOrder: asInt(row.sort_order, 0),
    active: asBool(row.active),
  };
}

function parseColor(raw: unknown, fallback: string): string {
  return typeof raw === "string" && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
}

function mapSub(row: SubRow, today: string): Subscription {
  const cycle: SubCycle = row.cycle === "yearly" ? "yearly" : "monthly";
  const amount = asInt(row.amount, 0);
  const billingDay = clampMonthStartDay(asInt(row.billing_day, 1));
  const nextDate = nextBillingDate(today, billingDay);
  return {
    id: row.id,
    name: row.name,
    amount,
    cycle,
    billingDay,
    cancelCandidate: asBool(row.cancel_candidate),
    active: asBool(row.active),
    monthlyAmount: monthlyEquivalent(amount, cycle),
    nextDate,
    daysUntil: daysUntil(today, nextDate),
  };
}

function mapFixed(row: FixedRow, today: string): FixedCost {
  const billingDay = clampMonthStartDay(asInt(row.billing_day, 1));
  const nextDate = nextBillingDate(today, billingDay);
  return {
    id: row.id,
    name: row.name,
    amount: asInt(row.amount, 0),
    billingDay,
    active: asBool(row.active),
    nextDate,
    daysUntil: daysUntil(today, nextDate),
  };
}

function mapPayday(periodKey: string, row: PaydayRow | undefined): PaydayCheck {
  return {
    periodKey,
    savingsDone: asBool(row?.savings_done),
    emergencyDone: asBool(row?.emergency_done),
    investDone: asBool(row?.invest_done),
    subsReviewed: asBool(row?.subs_reviewed),
  };
}

function mapSavingsLog(row: SavingsLogRow): SavingsLog {
  return {
    id: row.id,
    periodKey: row.period_key.slice(0, 10),
    savedAmount: Math.max(0, asInt(row.saved_amount, 0)),
    investAmount: Math.max(0, asInt(row.invest_amount, 0)),
    emergencyAmount: Math.max(0, asInt(row.emergency_amount, 0)),
    memo: row.memo ?? "",
  };
}

function isoFromDb(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

function mapCheerPhoto(row: CheerPhotoRow): CheerPhoto {
  return {
    id: row.id,
    dataUrl: row.data_url,
    createdAt: isoFromDb(row.created_at),
  };
}

function mapResist(row: ResistRow): ResistLog {
  const allocationKind =
    row.allocation_kind === "debt" || row.allocation_kind === "jar"
      ? row.allocation_kind
      : "none";
  const allocationLabel =
    allocationKind === "debt"
      ? "빚 갚기"
      : allocationKind === "jar"
        ? (row.allocation_jar_name ?? "저금통")
        : "";
  return {
    id: row.id,
    date: row.date.slice(0, 10),
    amount: Math.max(0, asInt(row.amount, 0)),
    memo: row.memo ?? "",
    allocationKind,
    allocationJarId: row.allocation_jar_id,
    allocationLabel,
    allocationAmount: Math.max(0, asInt(row.allocation_amount, 0)),
  };
}

function mapJarEntry(row: JarEntryRow): JarEntry {
  const kind =
    row.kind === "withdraw" || row.kind === "resist" || row.kind === "side_split"
      ? row.kind
      : "deposit";
  return {
    id: row.id,
    jarId: row.jar_id,
    kind,
    amount: Math.max(0, asInt(row.amount, 0)),
    memo: row.memo ?? "",
    date: row.date.slice(0, 10),
    sourceKind: row.source_kind ?? "manual",
    createdAt: isoFromDb(row.created_at),
  };
}

function mapDebtRepayment(row: DebtRepaymentRow): DebtRepayment {
  const sourceKind =
    row.source_kind === "resist" || row.source_kind === "side_split"
      ? row.source_kind
      : "manual";
  return {
    id: row.id,
    amount: Math.max(0, asInt(row.amount, 0)),
    date: row.date.slice(0, 10),
    memo: row.memo ?? "",
    sourceKind,
    createdAt: isoFromDb(row.created_at),
  };
}

export async function ensureUserDefaults(userId: string): Promise<void> {
  await sql(
    `insert into user_settings (user_id) values ($1::uuid)
     on conflict (user_id) do nothing`,
    [userId],
  );
  const existing = await sql<{ n: string }>(
    `select count(*)::text as n from categories where user_id = $1::uuid`,
    [userId],
  );
  if (asInt(existing[0]?.n, 0) > 0) {
    await ensureIncomeCategories(userId);
    await ensureSpendCategories(userId);
    await ensureResellLossCategory(userId);
    await ensureDefaultJars(userId);
    return;
  }

  let order = 0;
  for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
    await sql(
      `insert into categories
         (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
       values ($1::uuid, $2::uuid, $3, $4, 'expense', $5, $6, $7, $8)`,
      [
        randomUUID(),
        userId,
        cat.name,
        cat.color,
        order,
        cat.weeklyLimit,
        cat.foodGroup,
        cat.foodBucket,
      ],
    );
    order += 1;
  }
  order = 0;
  for (const cat of DEFAULT_INCOME_CATEGORIES) {
    await sql(
      `insert into categories
         (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
       values ($1::uuid, $2::uuid, $3, $4, 'income', $5, 0, null, null)`,
      [randomUUID(), userId, cat.name, cat.color, order],
    );
    order += 1;
  }
  await ensureResellLossCategory(userId);
  await ensureDefaultJars(userId);
}

/** 리셀 손실 표시용 지출 항목을 계정당 한 번만 만든다. */
async function ensureResellLossCategory(userId: string): Promise<void> {
  const rows = await sql<{ id: string }>(
    `select id::text from categories
      where user_id = $1::uuid and kind = 'expense' and lower(name) = lower($2)
      limit 1`,
    [userId, RESELL_LOSS_CATEGORY_NAME],
  );
  if (rows[0]) return;
  const maxOrder = await sql<{ n: string }>(
    `select coalesce(max(sort_order), -1)::text as n
       from categories where user_id = $1::uuid and kind = 'expense'`,
    [userId],
  );
  await sql(
    `insert into categories
       (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
     values ($1::uuid, $2::uuid, $3, $4, 'expense', $5, 0, null, null)`,
    [
      randomUUID(),
      userId,
      RESELL_LOSS_CATEGORY_NAME,
      RESELL_LOSS_CATEGORY_COLOR,
      asInt(maxOrder[0]?.n, -1) + 1,
    ],
  );
}

/** Seed the 2 default jars once per account; deletions afterwards stay deleted. */
async function ensureDefaultJars(userId: string): Promise<void> {
  const seeded = await sql<{ jars_seeded: boolean | string }>(
    `select jars_seeded from user_settings where user_id = $1::uuid limit 1`,
    [userId],
  );
  if (asBool(seeded[0]?.jars_seeded)) return;
  for (const jar of DEFAULT_JARS) {
    const exists = await sql<{ id: string }>(
      `select id::text from savings_jars
        where user_id = $1::uuid and lower(name) = lower($2)
        limit 1`,
      [userId, jar.name],
    );
    if (exists[0]) continue;
    await sql(
      `insert into savings_jars (id, user_id, name, color, balance, target_amount, sort_order)
       values ($1::uuid, $2::uuid, $3, $4, 0, 0, $5)`,
      [randomUUID(), userId, jar.name, jar.color, jar.sortOrder],
    );
  }
  await sql(
    `update user_settings set jars_seeded = true where user_id = $1::uuid`,
    [userId],
  );
}

async function ensureSpendCategories(userId: string): Promise<void> {
  const cats = await loadCategories(userId);
  const expense = cats.filter((c) => c.kind === "expense");
  const byName = new Map(expense.map((c) => [c.name, c]));

  const mealNames = ["외식", "배달", "장보기"];
  const mealCats = mealNames.map((name) => byName.get(name)).filter(Boolean) as Category[];
  let meal = byName.get("식비");
  if (!meal && mealCats.length > 0) {
    const weeklyLimit = mealCats.reduce((s, c) => s + c.weeklyLimit, 0) || 110000;
    const id = randomUUID();
    await sql(
      `insert into categories
         (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
       values ($1::uuid, $2::uuid, '식비', '#e07a3d', 'expense', 0, $3, 'eat_out', 'meal')`,
      [id, userId, weeklyLimit],
    );
    meal = {
      id,
      name: "식비",
      color: "#e07a3d",
      kind: "expense",
      sortOrder: 0,
      weeklyLimit,
      foodGroup: "eat_out",
      foodBucket: "meal",
    };
  }
  if (meal) {
    for (const old of mealCats) {
      await sql(
        `update transactions set category_id = $1::uuid
          where user_id = $2::uuid and category_id = $3::uuid`,
        [meal.id, userId, old.id],
      );
      await sql(`delete from categories where user_id = $1::uuid and id = $2::uuid`, [
        userId,
        old.id,
      ]);
    }
  }

  if (!byName.get("쿠팡")) {
    await sql(
      `insert into categories
         (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
       values ($1::uuid, $2::uuid, '쿠팡', '#d4533e', 'expense', 4, 20000, null, null)`,
      [randomUUID(), userId],
    );
  }

  const life = byName.get("생활");
  const extras = ["여가", "기타"].map((name) => byName.get(name)).filter(Boolean) as Category[];
  if (life && extras.length > 0) {
    const extraLimit = extras.reduce((s, c) => s + c.weeklyLimit, 0);
    await sql(
      `update categories set weekly_limit = weekly_limit + $1
        where user_id = $2::uuid and id = $3::uuid`,
      [extraLimit, userId, life.id],
    );
    for (const old of extras) {
      await sql(
        `update transactions set category_id = $1::uuid
          where user_id = $2::uuid and category_id = $3::uuid`,
        [life.id, userId, old.id],
      );
      await sql(`delete from categories where user_id = $1::uuid and id = $2::uuid`, [
        userId,
        old.id,
      ]);
    }
  }
}

async function ensureIncomeCategories(userId: string): Promise<void> {
  for (const cat of EXTRA_INCOME_CATEGORIES) {
    const rows = await sql<{ id: string }>(
      `select id::text from categories
        where user_id = $1::uuid and kind = 'income' and lower(name) = lower($2)
        limit 1`,
      [userId, cat.name],
    );
    if (rows[0]) continue;
    const maxOrder = await sql<{ n: string }>(
      `select coalesce(max(sort_order), -1)::text as n
         from categories where user_id = $1::uuid and kind = 'income'`,
      [userId],
    );
    await sql(
      `insert into categories
         (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
       values ($1::uuid, $2::uuid, $3, $4, 'income', $5, 0, null, null)`,
      [randomUUID(), userId, cat.name, cat.color, asInt(maxOrder[0]?.n, -1) + 1],
    );
  }
}

async function loadSettings(userId: string): Promise<UserSettings> {
  const rows = await sql<SettingsRow>(
    `select month_start_day, week_start_day, payday, salary_amount,
            savings_amount, emergency_amount, hide_amounts,
            invest_amount, invest_name, food_month_limit,
            savings_goal_name, savings_goal_amount, savings_goal_saved,
            emergency_months, emergency_saved,
            existing_savings_amount, existing_savings_note, budget_start_month,
            debt_initial_amount, debt_remaining_amount, debt_monthly_target, debt_payday,
            milestone_labels, side_split_debt, side_split_jar1, side_split_jar2, jars_seeded,
            cheer_quotes
       from user_settings where user_id = $1::uuid limit 1`,
    [userId],
  );
  return mapSettings(rows[0]);
}

async function loadCategories(userId: string): Promise<Category[]> {
  const rows = await sql<CategoryRow>(
    `select id::text, name, color, kind, sort_order, weekly_limit, food_group, food_bucket
       from categories
      where user_id = $1::uuid
      order by kind, sort_order, name`,
    [userId],
  );
  return rows.map(mapCategory);
}

async function loadTransactions(
  userId: string,
  start: string,
  end: string,
): Promise<Transaction[]> {
  const rows = await sql<TxRow>(
    `select t.id::text, t.date, t.type, t.amount, t.category_id::text,
            c.name as category_name, c.color as category_color, c.food_group, c.food_bucket,
            t.memo, t.item, t.is_reward, t.excluded_from_budget, t.card_id::text, cards.name as card_name,
            t.prepaid, t.prepaid_source, t.prepaid_at, t.installment_months,
            exists (select 1 from resell_items r where r.cost_tx_id = t.id) as resell_buy
       from transactions t
       join categories c on c.id = t.category_id
       left join cards on cards.id = t.card_id
      where t.user_id = $1::uuid and t.date >= $2 and t.date <= $3
      order by t.date desc, t.created_at desc`,
    [userId, start, end],
  );
  return rows.map(mapTx);
}

/** Countable card expenses over a window, used for installment billing slices. */
async function loadCardBillingItems(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<CardBillingItem[]> {
  const rows = await sql<CardBillingRow>(
    `select t.card_id::text as card_id, t.date, t.amount, t.prepaid, t.installment_months
       from transactions t
      where t.user_id = $1::uuid
        and t.type = 'expense'
        and (t.excluded_from_budget = false
             or exists (select 1 from resell_items r where r.cost_tx_id = t.id))
        and t.card_id is not null
        and t.date >= $2 and t.date <= $3`,
    [userId, startDate, endDate],
  );
  return rows.map((row) => ({
    cardId: row.card_id,
    date: row.date.slice(0, 10),
    amount: asInt(row.amount, 0),
    prepaid: asBool(row.prepaid),
    installmentMonths: clampInstallmentMonths(row.installment_months),
  }));
}

async function loadSubscriptions(userId: string, today: string): Promise<Subscription[]> {
  const rows = await sql<SubRow>(
    `select id::text, name, amount, cycle, billing_day, cancel_candidate, active
       from subscriptions
      where user_id = $1::uuid
      order by active desc, billing_day, name`,
    [userId],
  );
  return rows.map((row) => mapSub(row, today));
}

async function loadResists(
  userId: string,
  start: string,
  end: string,
): Promise<ResistLog[]> {
  const rows = await sql<ResistRow>(
    `select r.id::text, r.date, r.amount, r.memo,
            r.allocation_kind, r.allocation_jar_id::text, r.allocation_amount,
            j.name as allocation_jar_name
       from resist_logs r
       left join savings_jars j on j.id = r.allocation_jar_id
      where r.user_id = $1::uuid and r.date >= $2 and r.date <= $3
      order by r.date desc, r.created_at desc`,
    [userId, start, end],
  );
  return rows.map(mapResist);
}

async function loadAllResists(userId: string): Promise<ResistLog[]> {
  const rows = await sql<ResistRow>(
    `select r.id::text, r.date, r.amount, r.memo,
            r.allocation_kind, r.allocation_jar_id::text, r.allocation_amount,
            j.name as allocation_jar_name
       from resist_logs r
       left join savings_jars j on j.id = r.allocation_jar_id
      where r.user_id = $1::uuid
      order by r.date desc, r.created_at desc`,
    [userId],
  );
  return rows.map(mapResist);
}

async function loadSavingsJars(userId: string): Promise<SavingsJar[]> {
  const [jarRows, entryRows] = await Promise.all([
    sql<JarRow>(
      `select id::text, name, color, balance, target_amount, sort_order, created_at
         from savings_jars
        where user_id = $1::uuid
        order by sort_order, created_at, name`,
      [userId],
    ),
    sql<JarEntryRow>(
      `select id::text, jar_id::text, kind, amount, memo, date, source_kind, created_at
         from jar_entries
        where user_id = $1::uuid
        order by date desc, created_at desc`,
      [userId],
    ),
  ]);
  const entriesByJar = new Map<string, JarEntry[]>();
  for (const row of entryRows) {
    const entry = mapJarEntry(row);
    const list = entriesByJar.get(entry.jarId) ?? [];
    list.push(entry);
    entriesByJar.set(entry.jarId, list);
  }
  return jarRows.map((row) => {
    const balance = Math.max(0, asInt(row.balance, 0));
    const targetAmount = Math.max(0, asInt(row.target_amount, 0));
    return {
      id: row.id,
      name: row.name,
      color: row.color,
      balance,
      targetAmount,
      ratio: targetAmount > 0 ? Math.min(1, balance / targetAmount) : 0,
      sortOrder: asInt(row.sort_order, 0),
      createdAt: isoFromDb(row.created_at),
      entries: (entriesByJar.get(row.id) ?? []).slice(0, MAX_JAR_ENTRIES),
    };
  });
}

async function loadJarEntriesAll(userId: string): Promise<Array<JarEntry & { userId?: string }>> {
  const rows = await sql<JarEntryRow>(
    `select id::text, jar_id::text, kind, amount, memo, date, source_kind, created_at
       from jar_entries
      where user_id = $1::uuid
      order by date asc, created_at asc`,
    [userId],
  );
  return rows.map(mapJarEntry);
}

async function loadDebtRepaymentsAll(userId: string): Promise<DebtRepayment[]> {
  const rows = await sql<DebtRepaymentRow>(
    `select id::text, amount, date, memo, source_kind, created_at
       from debt_repayments
      where user_id = $1::uuid
      order by date asc, created_at asc`,
    [userId],
  );
  return rows.map(mapDebtRepayment);
}

async function loadBudgetAllocations(
  userId: string,
  periodKey: string,
): Promise<{ map: Record<string, number>; updatedAt: string | null }> {
  const rows = await sql<BudgetAllocationRow>(
    `select bucket, amount, updated_at
       from budget_allocations
      where user_id = $1::uuid and period_key = $2`,
    [userId, periodKey],
  );
  const map: Record<string, number> = {};
  let updatedAt: string | null = null;
  for (const row of rows) {
    map[row.bucket] = Math.max(0, asInt(row.amount, 0));
    const iso = isoFromDb(row.updated_at);
    if (!updatedAt || iso > updatedAt) updatedAt = iso;
  }
  return { map, updatedAt };
}

function mapResell(row: ResellRow): ResellItem {
  return {
    id: row.id,
    title: row.title,
    costAmount: Math.max(0, asInt(row.cost_amount, 0)),
    cardId: row.card_id,
    cardName: row.card_name,
    costTxId: row.cost_tx_id,
    boughtAt: row.bought_at.slice(0, 10),
    saleAmount:
      row.sale_amount == null ? null : Math.max(0, asInt(row.sale_amount, 0)),
    soldAt: row.sold_at ? row.sold_at.slice(0, 10) : null,
    status: row.status === "sold" ? "sold" : "pending",
    netProfit: row.net_profit == null ? null : asInt(row.net_profit, 0),
    saleTxId: row.sale_tx_id,
    createdAt: isoFromDb(row.created_at),
  };
}

// 012에 additive로 추가된 resell_items는 이전에 012가 이미 적용된 DB(미리보기 등)에서도
// 누락되지 않도록 프로세스당 1회 create if not exists 로 보장한다 (시드·데이터 변경 없음).
let resellSchemaReady: Promise<void> | undefined;
async function ensureResellSchema(): Promise<void> {
  resellSchemaReady ??= (async () => {
    await sql(
      `create table if not exists resell_items (
         id uuid primary key,
         user_id uuid not null references accounts(id) on delete cascade,
         title text not null,
         cost_amount integer not null,
         card_id uuid references cards(id) on delete set null,
         cost_tx_id uuid references transactions(id) on delete set null,
         bought_at text not null,
         sale_amount integer,
         sold_at text,
         status text not null default 'pending',
         net_profit integer,
         sale_tx_id uuid references transactions(id) on delete set null,
         created_at timestamptz not null default now(),
         constraint resell_items_title_chk check (char_length(title) between 1 and 40),
         constraint resell_items_cost_chk check (cost_amount > 0 and cost_amount <= 1000000000),
         constraint resell_items_sale_chk check (sale_amount is null or (sale_amount >= 0 and sale_amount <= 1000000000)),
         constraint resell_items_bought_chk check (bought_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
         constraint resell_items_sold_chk check (sold_at is null or sold_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
         constraint resell_items_status_chk check (status in ('pending', 'sold')),
         constraint resell_items_net_chk check (net_profit is null or (net_profit >= -1000000000 and net_profit <= 1000000000))
       )`,
    );
    await sql(
      `create index if not exists resell_items_user_status_idx
         on resell_items (user_id, status, bought_at desc, created_at desc)`,
    );
    await sql(
      `create unique index if not exists resell_items_cost_tx_idx
         on resell_items (cost_tx_id) where cost_tx_id is not null`,
    );
  })().catch((error: unknown) => {
    resellSchemaReady = undefined;
    throw error;
  });
  await resellSchemaReady;
}

async function loadResellItems(userId: string): Promise<ResellItem[]> {
  await ensureResellSchema();
  const rows = await sql<ResellRow>(
    `select r.id::text, r.title, r.cost_amount, r.card_id::text, c.name as card_name,
            r.cost_tx_id::text, r.bought_at, r.sale_amount, r.sold_at, r.status,
            r.net_profit, r.sale_tx_id::text, r.created_at
       from resell_items r
       left join cards c on c.id = r.card_id
      where r.user_id = $1::uuid
      order by (r.status = 'pending') desc, r.bought_at desc, r.created_at desc`,
    [userId],
  );
  return rows.map(mapResell);
}

// 013에 additive로 추가된 card_paybacks는 이전에 013이 이미 적용된 DB(미리보기 등)에서도
// 누락되지 않도록 프로세스당 1회 create if not exists 로 보장한다 (기존 데이터 변경 없음).
let cardPaybackSchemaReady: Promise<void> | undefined;
async function ensureCardPaybackSchema(): Promise<void> {
  cardPaybackSchemaReady ??= (async () => {
    await sql(
      `create table if not exists card_paybacks (
         id uuid primary key,
         user_id uuid not null references accounts(id) on delete cascade,
         card_id uuid not null references cards(id) on delete cascade,
         amount integer not null,
         month_key text not null,
         date text not null,
         memo text not null default '',
         created_at timestamptz not null default now(),
         constraint card_paybacks_amount_chk check (amount > 0 and amount <= 1000000000),
         constraint card_paybacks_month_chk check (month_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
         constraint card_paybacks_date_chk check (date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
         constraint card_paybacks_memo_len_chk check (char_length(memo) <= 80)
       )`,
    );
    await sql(
      `create index if not exists card_paybacks_user_card_idx
         on card_paybacks (user_id, card_id, month_key)`,
    );
  })().catch((error: unknown) => {
    cardPaybackSchemaReady = undefined;
    throw error;
  });
  await cardPaybackSchemaReady;
}

// 014에 additive로 추가된 transactions.item / quick_presets는 이전에 014가 적용된 DB에서도
// 누락되지 않도록 프로세스당 1회 create/alter if not exists 로 보장한다 (기존 데이터 변경 없음).
let itemPresetSchemaReady: Promise<void> | undefined;
async function ensureItemPresetSchema(): Promise<void> {
  itemPresetSchemaReady ??= (async () => {
    await sql(`alter table transactions add column if not exists item text`);
    await sql(
      `create table if not exists quick_presets (
         id uuid primary key,
         user_id uuid not null references accounts(id) on delete cascade,
         kind text not null,
         amount integer not null,
         category_id uuid not null references categories(id) on delete cascade,
         card_id uuid references cards(id) on delete set null,
         memo text not null default '',
         item text not null default '',
         created_at timestamptz not null default now(),
         constraint quick_presets_kind_chk check (kind in ('expense', 'income')),
         constraint quick_presets_amount_chk check (amount > 0 and amount <= 1000000000),
         constraint quick_presets_memo_len_chk check (char_length(memo) <= 80),
         constraint quick_presets_item_len_chk check (char_length(item) <= 80)
       )`,
    );
    await sql(
      `create index if not exists quick_presets_user_created_idx
         on quick_presets (user_id, created_at desc)`,
    );
  })().catch((error: unknown) => {
    itemPresetSchemaReady = undefined;
    throw error;
  });
  await itemPresetSchemaReady;
}

function mapQuickPreset(row: QuickPresetRow): QuickPreset {
  return {
    id: row.id,
    kind: row.kind === "income" ? "income" : "expense",
    amount: Math.max(0, asInt(row.amount, 0)),
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryColor: row.category_color,
    cardId: row.card_id,
    cardName: row.card_name,
    memo: (row.memo ?? "").trim(),
    item: (row.item ?? "").trim(),
    createdAt: isoFromDb(row.created_at),
  };
}

async function loadQuickPresets(userId: string): Promise<QuickPreset[]> {
  await ensureItemPresetSchema();
  const rows = await sql<QuickPresetRow>(
    `select p.id::text, p.kind, p.amount, p.category_id::text, c.name as category_name,
            c.color as category_color, p.card_id::text, cards.name as card_name,
            p.memo, p.item, p.created_at
       from quick_presets p
       join categories c on c.id = p.category_id
       left join cards on cards.id = p.card_id
      where p.user_id = $1::uuid
      order by p.created_at desc`,
    [userId],
  );
  return rows.map(mapQuickPreset);
}

async function loadQuickPresetById(
  userId: string,
  id: string,
): Promise<QuickPreset | null> {
  const rows = await sql<QuickPresetRow>(
    `select p.id::text, p.kind, p.amount, p.category_id::text, c.name as category_name,
            c.color as category_color, p.card_id::text, cards.name as card_name,
            p.memo, p.item, p.created_at
       from quick_presets p
       join categories c on c.id = p.category_id
       left join cards on cards.id = p.card_id
      where p.user_id = $1::uuid and p.id = $2::uuid
      limit 1`,
    [userId, id],
  );
  return rows[0] ? mapQuickPreset(rows[0]) : null;
}

function mapCardPayback(row: CardPaybackRow): CardPayback {
  return {
    id: row.id,
    cardId: row.card_id,
    cardName: (row.card_name ?? "").trim(),
    amount: Math.max(0, asInt(row.amount, 0)),
    monthKey: row.month_key.slice(0, 7),
    date: row.date.slice(0, 10),
    memo: row.memo ?? "",
    createdAt: isoFromDb(row.created_at),
  };
}

async function loadCardPaybacks(userId: string): Promise<CardPayback[]> {
  await ensureCardPaybackSchema();
  const rows = await sql<CardPaybackRow>(
    `select p.id::text, p.card_id::text, c.name as card_name, p.amount, p.month_key,
            p.date, p.memo, p.created_at
       from card_paybacks p
       left join cards c on c.id = p.card_id
      where p.user_id = $1::uuid
      order by p.month_key desc, p.date desc, p.created_at desc`,
    [userId],
  );
  return rows.map(mapCardPayback);
}

async function loadSplitSideIncomeIds(userId: string): Promise<string[]> {
  const rows = await sql<{ source_id: string }>(
    `select distinct source_id::text as source_id
       from debt_repayments
      where user_id = $1::uuid and source_kind = 'side_split' and source_id is not null
      union
     select distinct source_id::text as source_id
       from jar_entries
      where user_id = $1::uuid and source_kind = 'side_split' and source_id is not null`,
    [userId],
  );
  return rows.map((row) => row.source_id);
}

async function loadFixedCosts(userId: string, today: string): Promise<FixedCost[]> {
  const rows = await sql<FixedRow>(
    `select id::text, name, amount, billing_day, active
       from fixed_costs
      where user_id = $1::uuid
      order by active desc, billing_day, name`,
    [userId],
  );
  return rows.map((row) => mapFixed(row, today));
}

async function loadPaydayCheck(
  userId: string,
  periodKey: string,
): Promise<PaydayCheck> {
  const rows = await sql<PaydayRow>(
    `select period_key, savings_done, emergency_done, invest_done, subs_reviewed
       from payday_checks
      where user_id = $1::uuid and period_key = $2
      limit 1`,
    [userId, periodKey],
  );
  return mapPayday(periodKey, rows[0]);
}

async function loadSavingsGoals(
  userId: string,
  monthlySavings: number,
): Promise<SavingsGoal[]> {
  const rows = await sql<SavingsGoalRow>(
    `select id::text, name, target_amount, saved_amount, sort_order
       from savings_goals
      where user_id = $1::uuid
      order by sort_order, created_at, name`,
    [userId],
  );
  return rows.map((row) => {
    const targetAmount = Math.max(0, asInt(row.target_amount, 0));
    const savedAmount = Math.max(0, asInt(row.saved_amount, 0));
    const remaining = Math.max(0, targetAmount - savedAmount);
    return {
      id: row.id,
      name: row.name,
      targetAmount,
      savedAmount,
      remaining,
      ratio: targetAmount > 0 ? savedAmount / targetAmount : 0,
      monthsLeft:
        monthlySavings > 0 && remaining > 0
          ? Math.ceil(remaining / monthlySavings)
          : 0,
      sortOrder: asInt(row.sort_order, 0),
    };
  });
}

async function loadCards(userId: string): Promise<CardAccount[]> {
  const rows = await sql<CardRow>(
    `select id::text, name, color, month_limit, performance_target, benefit,
            billing_day, statement_amount, include_expected_bill, sort_order, active
       from cards
      where user_id = $1::uuid
      order by active desc, sort_order, name`,
    [userId],
  );
  return rows.map(mapCard);
}

async function loadSavingsLogs(userId: string): Promise<SavingsLog[]> {
  const rows = await sql<SavingsLogRow>(
    `select id::text, period_key, saved_amount, invest_amount, emergency_amount, memo
       from savings_logs
      where user_id = $1::uuid
      order by period_key desc
      limit 12`,
    [userId],
  );
  return rows.map(mapSavingsLog);
}

async function loadCheerPhotos(userId: string): Promise<CheerPhoto[]> {
  const rows = await sql<CheerPhotoRow>(
    `select id::text, data_url, created_at
       from cheer_photos
      where user_id = $1::uuid
      order by sort_order, created_at`,
    [userId],
  );
  return rows.map(mapCheerPhoto);
}

async function loadDailyRecap(userId: string, date: string): Promise<DailyRecap> {
  const rows = await sql<DailyRecapRow>(
    `select closed_at from daily_recaps
      where user_id = $1::uuid and date = $2
      limit 1`,
    [userId, date],
  );
  return {
    date,
    closed: Boolean(rows[0]),
    closedAt: rows[0] ? isoFromDb(rows[0].closed_at) : null,
  };
}

function spendByCard(
  cards: CardAccount[],
  monthItems: Transaction[],
  billingItems: CardBillingItem[],
  prevMonthKey: string,
  today: string,
  monthEnd: string,
  paybacks: CardPayback[] = [],
): CardSpend[] {
  return cards
    .filter((card) => card.active)
    .map((card) => {
      // 결제일이 있으면 그 결제일이 속한 달(정산 월)의 페이백만 차감한다.
      // (페이백은 거래가 아니라 카드값 차감 전용 원장이므로 생활비·소비 통계엔 넣지 않는다.)
      const dueDate =
        card.billingDay > 0 ? nextBillingDate(today, card.billingDay) : "";
      const paybackMonthKey = dueDate ? dueDate.slice(0, 7) : today.slice(0, 7);
      const paybackAmount = paybacks
        .filter((p) => p.cardId === card.id && p.monthKey === paybackMonthKey)
        .reduce((sum, p) => sum + p.amount, 0);
      // 리셀 매입(resellBuy)은 생활비·예산에서는 빠지지만 카드 사용액·실적에는 그대로 센다.
      const cardMonthItems = monthItems.filter(
        (t) =>
          t.type === "expense" &&
          (countable(t) || t.resellBuy) &&
          t.cardId === card.id,
      );
      const cardBillingItems = billingItems.filter(
        (t) => t.cardId === card.id,
      );
      const bill = summarizeCardBill({
        statementAmount: card.statementAmount,
        includeExpectedBill: card.includeExpectedBill,
        monthItems: cardMonthItems,
        billingItems: cardBillingItems,
        billingMonthKey: prevMonthKey,
        paybackAmount,
      });
      const spent = bill.spent;
      const remaining = card.monthLimit > 0 ? card.monthLimit - spent : 0;
      const ratio = card.monthLimit > 0 ? spent / card.monthLimit : 0;
      const performanceRemaining =
        card.performanceTarget > 0 ? Math.max(0, card.performanceTarget - spent) : 0;
      const performanceRatio =
        card.performanceTarget > 0 ? spent / card.performanceTarget : 0;
      const dueManual = bill.manualDue;
      const dueAmount = bill.dueAmount;
      const performanceDaysLeft = Math.max(1, daysInclusive(today, monthEnd));
      const performanceDailyNeed =
        card.performanceTarget > 0 && spent < card.performanceTarget
          ? Math.ceil(performanceRemaining / performanceDaysLeft)
          : 0;
      return {
        cardId: card.id,
        name: card.name,
        color: card.color,
        monthLimit: card.monthLimit,
        performanceTarget: card.performanceTarget,
        benefit: card.benefit,
        billingDay: card.billingDay,
        statementAmount: card.statementAmount,
        includeExpectedBill: card.includeExpectedBill,
        dueAmount,
        billingDue: bill.billingDue,
        dueDate,
        daysUntilDue: dueDate ? daysUntil(today, dueDate) : 0,
        dueManual,
        computedDue: bill.computedDue,
        prepaidThisMonth: bill.prepaidThisMonth,
        prepaidDeduction: bill.prepaidDeduction,
        // 정산 월에 기록된 모두의카드 페이백 합계 (결제일 납부액 공식에 그대로 차감)
        paybackDeduction: paybackAmount,
        expectedIncluded: bill.expectedIncluded,
        nextMonthExpected: Math.max(
          0,
          spent - bill.prepaidThisMonth - paybackAmount,
        ),
        spent,
        remaining,
        ratio,
        status: limitStatus(spent, card.monthLimit),
        performanceRemaining,
        performanceRatio,
        performanceMet:
          card.performanceTarget > 0 && spent >= card.performanceTarget,
        performanceDaysLeft,
        performanceDailyNeed,
      };
    });
}

function spendByCategory(
  categories: Category[],
  weekItems: Transaction[],
): CategorySpend[] {
  return categories
    .filter((c) => c.kind === "expense")
    .map((c) => {
      const spent = weekItems
        .filter(
          (t) => t.type === "expense" && countable(t) && t.categoryId === c.id,
        )
        .reduce((sum, t) => sum + t.amount, 0);
      const remaining = c.weeklyLimit > 0 ? c.weeklyLimit - spent : 0;
      const ratio = c.weeklyLimit > 0 ? spent / c.weeklyLimit : 0;
      return {
        categoryId: c.id,
        name: c.name,
        color: c.color,
        foodGroup: c.foodGroup,
        foodBucket: c.foodBucket,
        weeklyLimit: c.weeklyLimit,
        spent,
        remaining,
        ratio,
        status: limitStatus(spent, c.weeklyLimit),
      };
    });
}

export async function getDashboard(
  sub: string,
  dateKey?: string,
): Promise<Dashboard> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  await ensureItemPresetSchema();
  const today = dateKey && isDateKey(dateKey) ? dateKey : todayKeyKst();
  // 실제 오늘(선택한 날짜 dateKey와 별개). 무지출 판정은 항상 실제 오늘까지만 한다.
  const realToday = todayKeyKst();
  const settings = await loadSettings(userId);
  const categories = await loadCategories(userId);
  const week = weekRange(today, settings.weekStartDay);
  const prevWeek = previousWeekRange(today, settings.weekStartDay);
  const month = budgetMonthRange(today, settings.monthStartDay);
  const prevMonth = previousBudgetMonthRange(today, settings.monthStartDay);
  // Before the configured start month we stay in warm-up record mode:
  // spending is recorded normally, but budget/limit warnings stay off.
  const budgetActive = monthKeyFromDate(today) >= settings.budgetStartMonth;

  const historyMonths: Array<{
    periodKey: string;
    start: string;
    end: string;
    monthKey: string;
    label: string;
  }> = [];
  let cursorMonth = { start: month.start, end: month.end, label: month.label };
  for (let i = 0; i < 6; i += 1) {
    historyMonths.unshift({
      periodKey: cursorMonth.start,
      start: cursorMonth.start,
      end: cursorMonth.end,
      monthKey: monthKeyFromDate(cursorMonth.start),
      label: cursorMonth.label,
    });
    cursorMonth = previousBudgetMonthRange(cursorMonth.start, settings.monthStartDay);
  }

  const rangeStart = [
    week.start,
    prevWeek.start,
    month.start,
    prevMonth.start,
    historyMonths[0]!.start,
  ].sort()[0]!;
  const rangeEnd = [week.end, month.end, today].sort().at(-1)!;
  const prevMonthKey = monthKeyFromDate(prevMonth.start);
  const billingStartDate = `${addMonthsKey(prevMonthKey, -(MAX_INSTALLMENT_MONTHS - 1))}-01`;
  const [
    items,
    subscriptions,
    resists,
    fixedCosts,
    paydayCheck,
    savingsLogs,
    cards,
    savingsGoals,
    cheerPhotos,
    todayRecap,
    cardBillingItems,
    resistAll,
    savingsJars,
    jarEntriesAll,
    debtRepaymentsAll,
    budgetAllocationData,
    splitSideIncomeIds,
    resellItems,
    cardPaybacks,
    quickPresets,
    firstRecordRows,
  ] = await Promise.all([
    loadTransactions(userId, rangeStart, rangeEnd),
    loadSubscriptions(userId, todayKeyKst()),
    loadResists(userId, week.start, week.end),
    loadFixedCosts(userId, todayKeyKst()),
    loadPaydayCheck(userId, month.start),
    loadSavingsLogs(userId),
    loadCards(userId),
    loadSavingsGoals(userId, settings.savingsAmount),
    loadCheerPhotos(userId),
    loadDailyRecap(userId, today),
    loadCardBillingItems(userId, billingStartDate, prevMonth.end),
    loadAllResists(userId),
    loadSavingsJars(userId),
    loadJarEntriesAll(userId),
    loadDebtRepaymentsAll(userId),
    loadBudgetAllocations(userId, month.start),
    loadSplitSideIncomeIds(userId),
    loadResellItems(userId),
    loadCardPaybacks(userId),
    loadQuickPresets(userId),
    sql<{ d: string | null }>(
      `select min(date) as d from transactions where user_id = $1::uuid`,
      [userId],
    ),
  ]);

  // 무지출 표시는 "기록을 시작한 날"부터만 의미가 있다.
  // (계정의 가장 빠른 거래 날짜 = 기록 시작일; 거래가 하나도 없으면 null)
  const firstRecordDate = firstRecordRows[0]?.d
    ? String(firstRecordRows[0].d).slice(0, 10)
    : null;

  const inRange = (t: Transaction, start: string, end: string) =>
    t.date >= start && t.date <= end;
  const todayItems = items.filter((t) => t.date === today);
  const weekItems = items.filter((t) => inRange(t, week.start, week.end));
  const monthItems = items.filter((t) => inRange(t, month.start, month.end));
  const prevWeekItems = items.filter((t) =>
    inRange(t, prevWeek.start, prevWeek.end),
  );
  const prevMonthItems = items.filter((t) =>
    inRange(t, prevMonth.start, prevMonth.end),
  );

  const sumExpense = (list: Transaction[]) =>
    list
      .filter((t) => t.type === "expense" && countable(t))
      .reduce((s, t) => s + t.amount, 0);
  const sumIncome = (list: Transaction[]) =>
    list
      .filter((t) => t.type === "income" && countable(t))
      .reduce((s, t) => s + t.amount, 0);
  const sumFood = (list: Transaction[]) =>
    list
      .filter((t) => t.type === "expense" && countable(t) && t.foodBucket)
      .reduce((s, t) => s + t.amount, 0);

  const rawCategorySpend = spendByCategory(categories, weekItems);
  const categorySpend = budgetActive
    ? rawCategorySpend
    : rawCategorySpend.map((item) => ({ ...item, status: "none" as LimitStatus }));
  const foodSpend = categorySpend.filter((c) => c.foodBucket);
  const cardSpend = spendByCard(
    cards,
    monthItems,
    cardBillingItems,
    prevMonthKey,
    today,
    month.end,
    cardPaybacks,
  );
  const cardMonthTotal = cardSpend.reduce((s, card) => s + card.spent, 0);
  const expectedBillIncluded = cardSpend.reduce(
    (s, card) => s + card.expectedIncluded,
    0,
  );
  const cardDueTotal = cardSpend
    .filter((card) => card.billingDay > 0)
    .reduce((s, card) => s + card.dueAmount, 0);
  const monthSalaryIncome = monthItems
    .filter(
      (t) =>
        t.type === "income" && countable(t) && t.categoryName === SALARY_CATEGORY_NAME,
    )
    .reduce((s, t) => s + t.amount, 0);
  const monthSideIncome = monthItems
    .filter(
      (t) =>
        t.type === "income" && countable(t) && t.categoryName === SIDE_INCOME_CATEGORY_NAME,
    )
    .reduce((s, t) => s + t.amount, 0);
  const unassignedCardSpend = monthItems
    .filter((t) => t.type === "expense" && countable(t) && !t.cardId)
    .reduce((s, t) => s + t.amount, 0);
  const activeSubs = subscriptions.filter((s) => s.active);
  const subscriptionMonthly = activeSubs.reduce((s, sub) => s + sub.monthlyAmount, 0);
  const activeFixed = fixedCosts.filter((item) => item.active);
  const fixedCostMonthly = activeFixed.reduce((s, item) => s + item.amount, 0);
  const investMonthly = settings.investAmount;
  const livingBudget = Math.max(
    0,
    settings.salaryAmount -
      settings.savingsAmount -
      investMonthly -
      settings.emergencyAmount -
      fixedCostMonthly -
      subscriptionMonthly,
  );
  const monthExpense = sumExpense(monthItems) + expectedBillIncluded;
  const weekExpense = sumExpense(weekItems);
  const weekElapsedDays = Math.max(
    1,
    Math.min(daysInclusive(week.start, week.end), daysInclusive(week.start, today)),
  );
  const weekProjectedExpense = Math.round(
    (weekExpense / weekElapsedDays) * daysInclusive(week.start, week.end),
  );
  const monthFood = sumFood(monthItems);
  const elapsedDays = Math.max(1, daysInclusive(month.start, today));
  const prevSameEndCandidate = addDaysKey(prevMonth.start, elapsedDays - 1);
  const prevSameEnd =
    prevSameEndCandidate > prevMonth.end ? prevMonth.end : prevSameEndCandidate;
  const prevMonthSamePeriodExpense = sumExpense(
    prevMonthItems.filter((t) => t.date <= prevSameEnd),
  );
  const dailyAverageSpend = Math.round(monthExpense / elapsedDays);
  const monthCategorySpend = categories
    .filter((c) => c.kind === "expense")
    .map((c) => ({
      name: c.name,
      spent: monthItems
        .filter((t) => t.type === "expense" && countable(t) && t.categoryId === c.id)
        .reduce((s, t) => s + t.amount, 0),
    }))
    .sort((a, b) => b.spent - a.spent);
  const topCategory = monthCategorySpend.find((item) => item.spent > 0);
  const topSpendName = topCategory?.name ?? "";
  const topSpendAmount = topCategory?.spent ?? 0;
  const topSpendRatio = monthExpense > 0 ? topSpendAmount / monthExpense : 0;
  // 무지출 판정용: 예산 제외(excludedFromBudget)·리셀 매입 등 체크와 상관없이
  // 그 날짜에 "지출" 거래가 하나라도 있으면 무지출이 아니다.
  const anyExpenseDates = new Set(
    items.filter((t) => t.type === "expense").map((t) => t.date),
  );
  let noSpendDays = 0;
  if (firstRecordDate) {
    const noSpendCountEnd = realToday < month.end ? realToday : month.end;
    for (let date = month.start; date <= noSpendCountEnd; date = addDaysKey(date, 1)) {
      if (date < firstRecordDate) continue;
      if (anyExpenseDates.has(date)) continue;
      noSpendDays += 1;
    }
  }
  const livingLeft = livingBudget - monthExpense;
  const weeklyLivingBudget = Math.round(livingBudget / 4);
  const weekLivingLeft = weeklyLivingBudget - weekExpense;
  const weeklyFoodLimit = foodSpend.reduce((s, c) => s + c.weeklyLimit, 0);
  const foodMonthLimit =
    settings.foodMonthLimit > 0 ? settings.foodMonthLimit : weeklyFoodLimit * 4;
  const foodMonthLeft = foodMonthLimit - monthFood;
  const foodSalaryRatio =
    settings.salaryAmount > 0 ? monthFood / settings.salaryAmount : 0;
  const spendRatio =
    settings.salaryAmount > 0 ? monthExpense / settings.salaryAmount : 0;
  const transferSavings = Math.max(
    0,
    settings.savingsAmount - settings.existingSavingsAmount,
  );
  const primaryGoal = savingsGoals[0];
  const savingsGoalRemaining = primaryGoal
    ? primaryGoal.remaining
    : Math.max(0, settings.savingsGoalAmount - settings.savingsGoalSaved);
  const savingsGoalMonthsLeft = primaryGoal
    ? primaryGoal.monthsLeft
    : settings.savingsAmount > 0 && savingsGoalRemaining > 0
      ? Math.ceil(savingsGoalRemaining / settings.savingsAmount)
      : 0;
  const monthlyNeed = livingBudget + fixedCostMonthly + subscriptionMonthly;
  const emergencyTarget = settings.emergencyMonths * monthlyNeed;
  const emergencyRemaining = Math.max(0, emergencyTarget - settings.emergencySaved);
  const payday = nextPayday(today, settings.payday);
  const paydayDate = payday.actualDate;
  const paydayAdjusted = payday.adjusted;
  const paydayNominalDate = payday.nominalDate;
  const daysUntilPayday = payday.daysUntil;
  const thisMonthLog =
    savingsLogs.find((log) => log.periodKey === month.start) ?? null;
  const accumulatedSaved = savingsLogs.reduce((s, log) => s + log.savedAmount, 0);
  const accumulatedInvest = savingsLogs.reduce((s, log) => s + log.investAmount, 0);
  const accumulatedEmergency = savingsLogs.reduce(
    (s, log) => s + log.emergencyAmount,
    0,
  );
  const monthByName = (name: string) =>
    monthItems
      .filter((t) => t.type === "expense" && countable(t) && t.categoryName === name)
      .reduce((s, t) => s + t.amount, 0);
  const diagnosisBars: DiagnosisBar[] = [
    { key: "food", name: "식비", spent: monthFood },
    { key: "shop", name: "쇼핑", spent: monthByName("쇼핑") },
    { key: "coupang", name: "쿠팡", spent: monthByName("쿠팡") },
    { key: "subs", name: "구독", spent: subscriptionMonthly },
  ].map((bar) => ({
    ...bar,
    salaryRatio:
      settings.salaryAmount > 0 ? bar.spent / settings.salaryAmount : 0,
  }));

  const [year, monthIndex] = today.split("-").map(Number);
  const grid = calendarGrid(year!, monthIndex! - 1).filter(
    (d): d is string => Boolean(d),
  );
  const monthPayday = paydayForMonth(year!, monthIndex! - 1, settings.payday);

  // ---------- 참음 도감 · 빚 · 저금통 · 0원 예산 · 순자산 ----------
  const inDateRange = (date: string, start: string, end: string) =>
    date >= start && date <= end;
  const resistTotal = resistAll.reduce((s, r) => s + r.amount, 0);
  const monthResist = resistAll
    .filter((r) => inDateRange(r.date, month.start, month.end))
    .reduce((s, r) => s + r.amount, 0);
  const resistCore = milestoneSummary(
    resistTotal,
    mergeMilestones(settings.milestoneLabels),
  );
  const resistSummary: ResistSummary = { ...resistCore, thisMonth: monthResist };

  const debtState = {
    initialAmount: settings.debtInitialAmount,
    remainingAmount: settings.debtRemainingAmount,
    monthlyTarget: settings.debtMonthlyTarget,
    payday: settings.debtPayday,
  };
  const monthDebtRepaid = debtRepaymentsAll
    .filter((r) => inDateRange(r.date, month.start, month.end))
    .reduce((s, r) => s + r.amount, 0);
  const debt: DebtSummary = {
    initialAmount: debtState.initialAmount,
    remainingAmount: debtState.remainingAmount,
    monthlyTarget: debtState.monthlyTarget,
    payday: debtState.payday,
    repaidAmount: debtRepaidAmount(debtState),
    progress: debtProgress(debtState),
    milestone: debtMilestone(debtState),
    monthsLeft: monthsToPayoff(debtState.remainingAmount, debtState.monthlyTarget),
    payoffLabel: payoffLabel(debtState.remainingAmount, debtState.monthlyTarget, today),
    repaidThisMonth: monthDebtRepaid,
    repayments: [...debtRepaymentsAll].reverse().slice(0, MAX_DEBT_REPAYMENTS),
  };

  const monthJarAdded = jarEntriesAll
    .filter((e) => inDateRange(e.date, month.start, month.end) && e.kind !== "withdraw")
    .reduce((s, e) => s + e.amount, 0);

  const allocationDefs: Array<{ id: string; label: string }> = [
    { id: "living", label: "생활비" },
    { id: "card", label: "카드결제" },
    { id: "debt", label: "빚 갚기" },
    ...savingsJars.map((jar) => ({ id: `jar:${jar.id}`, label: jar.name })),
    { id: "savings", label: "저축" },
  ];
  const allocationBuckets: BudgetAllocationBucket[] = allocationDefs.map((def) => ({
    ...def,
    amount: budgetAllocationData.map[def.id] ?? 0,
  }));
  const allocationAssigned = allocationBuckets.reduce((s, b) => s + b.amount, 0);
  const expectedSalaryIncome =
    monthSalaryIncome > 0 ? monthSalaryIncome : settings.salaryAmount;
  const expectedIncome =
    expectedSalaryIncome + Math.max(0, sumIncome(monthItems) - monthSalaryIncome);
  const budgetPlan: BudgetPlan = {
    periodKey: month.start,
    expectedIncome,
    assigned: allocationAssigned,
    unassigned: expectedIncome - allocationAssigned,
    buckets: allocationBuckets,
    updatedAt: budgetAllocationData.updatedAt,
  };

  const jarsTotalNow = savingsJars.reduce((s, jar) => s + jar.balance, 0);
  const jarSignedAll = jarEntriesAll.reduce(
    (s, e) => s + (e.kind === "withdraw" ? -e.amount : e.amount),
    0,
  );
  const jarsBaseOffset = jarsTotalNow - jarSignedAll;
  const netWorthPoints = historyMonths.map((hm) => {
    const isCurrent = hm.periodKey === month.start;
    const jarsAt =
      jarsBaseOffset +
      jarEntriesAll
        .filter((e) => e.date <= hm.end)
        .reduce((s, e) => s + (e.kind === "withdraw" ? -e.amount : e.amount), 0);
    const debtAt = isCurrent
      ? settings.debtRemainingAmount
      : Math.max(
          0,
          settings.debtRemainingAmount +
            debtRepaymentsAll
              .filter((r) => r.date > hm.end)
              .reduce((s, r) => s + r.amount, 0),
        );
    const savingsAt = savingsLogs
      .filter((log) => log.periodKey <= hm.end)
      .reduce(
        (s, log) => s + log.savedAmount + log.investAmount + log.emergencyAmount,
        0,
      );
    const cardAt = isCurrent
      ? cardDueTotal
      : billingTotalForMonth(cardBillingItems, hm.monthKey);
    const monthNumber = Number(hm.monthKey.slice(5, 7));
    return {
      month: hm.monthKey,
      label: `${monthNumber}월`,
      jars: Math.max(0, jarsAt),
      savings: savingsAt,
      debt: debtAt,
      card: Math.max(0, cardAt),
    };
  });
  const netWorthHistory: NetWorthPoint[] = buildNetWorthSeries(netWorthPoints);

  const calendarDays = grid.map((date) => {
    const dayItem = (t: Transaction) => t.date === date && countable(t);
    const dayItems = items.filter(
      (t) => dayItem(t) && t.type === "expense",
    );
    const expense = dayItems.reduce((s, t) => s + t.amount, 0);
    const income = items
      .filter((t) => dayItem(t) && t.type === "income")
      .reduce((s, t) => s + t.amount, 0);
    const weekForDay = weekRange(date, settings.weekStartDay);
    const overLimit =
      budgetActive &&
      categories.some((c) => {
        if (c.kind !== "expense" || c.weeklyLimit <= 0) return false;
        const spentThroughDay = items
          .filter(
            (t) =>
              t.type === "expense" &&
              countable(t) &&
              t.categoryId === c.id &&
              t.date >= weekForDay.start &&
              t.date <= date,
          )
          .reduce((s, t) => s + t.amount, 0);
        return spentThroughDay > c.weeklyLimit;
      });
    const dayNum = Number(date.slice(8));
    return {
      date,
      expense,
      income,
      overLimit,
      payday: date === monthPayday.actualDate,
      paydayAdjusted: monthPayday.adjusted,
      cardDue: cards.some((card) => card.active && card.billingDay === dayNum),
      bill:
        subscriptions.some((sub) => sub.active && sub.billingDay === dayNum) ||
        fixedCosts.some((item) => item.active && item.billingDay === dayNum),
      noSpend:
        date >= month.start &&
        date <= realToday &&
        firstRecordDate !== null &&
        date >= firstRecordDate &&
        !anyExpenseDates.has(date),
      resist: resistAll.some((r) => r.date === date),
      debtRepay: settings.debtPayday === dayNum,
    };
  });

  return {
    today,
    weekStart: week.start,
    weekEnd: week.end,
    monthStart: month.start,
    monthEnd: month.end,
    monthLabel: month.label,
    periodKey: month.start,
    budgetStartMonth: settings.budgetStartMonth,
    budgetActive,
    settings,
    categories,
    todayExpense: sumExpense(todayItems),
    todayFood: sumFood(todayItems),
    weekExpense,
    weekProjectedExpense,
    weekFood: sumFood(weekItems),
    weekReward: weekItems
      .filter((t) => t.type === "expense" && countable(t) && t.isReward)
      .reduce((s, t) => s + t.amount, 0),
    weekResist: resists.reduce((s, r) => s + r.amount, 0),
    monthExpense,
    expectedBillIncluded,
    monthIncome: sumIncome(monthItems),
    monthSalaryIncome,
    monthSideIncome,
    monthOtherIncome: sumIncome(monthItems) - monthSalaryIncome,
    salaryReceived: monthSalaryIncome > 0,
    cardDueTotal,
    monthFood,
    prevWeekExpense: sumExpense(prevWeekItems),
    prevMonthSamePeriodExpense,
    dailyAverageSpend,
    elapsedDays,
    topSpendName,
    topSpendAmount,
    topSpendRatio,
    noSpendDays,
    livingBudget,
    livingLeft,
    weeklyLivingBudget,
    weekLivingLeft,
    subscriptionMonthly,
    fixedCostMonthly,
    investMonthly,
    transferSavings,
    foodMonthLimit,
    foodMonthLeft,
    foodSalaryRatio,
    spendRatio,
    spendLevel: spendLevel(settings.salaryAmount, monthExpense),
    diagnosisBars,
    savingsGoalRemaining,
    savingsGoalMonthsLeft,
    savingsGoals,
    emergencyTarget,
    emergencyRemaining,
    paydayDate,
    paydayAdjusted,
    paydayNominalDate,
    daysUntilPayday,
    paydayCheck,
    savingsLogs,
    accumulatedSaved,
    accumulatedInvest,
    accumulatedEmergency,
    thisMonthLog,
    categorySpend,
    foodSpend,
    todayItems,
    weekItems,
    monthItems,
    recentItems: items,
    subscriptions,
    fixedCosts,
    cards,
    cardSpend,
    cardPaybacks,
    cardMonthTotal,
    unassignedCardSpend,
    resists,
    resistAll,
    resistTotal,
    monthResist,
    resistSummary,
    debt,
    savingsJars,
    monthJarAdded,
    monthDebtRepaid,
    budgetPlan,
    netWorthHistory,
    splitSideIncomeIds,
    resellItems,
    quickPresets,
    cheerPhotos,
    todayRecap,
    calendarDays,
  };
}

async function requireCategory(
  userId: string,
  categoryId: string,
  type: TxType,
): Promise<Category> {
  const rows = await sql<CategoryRow>(
    `select id::text, name, color, kind, sort_order, weekly_limit, food_group, food_bucket
       from categories
      where user_id = $1::uuid and id = $2::uuid
      limit 1`,
    [userId, categoryId],
  );
  const cat = rows[0] ? mapCategory(rows[0]) : null;
  if (!cat) throw new Error("항목을 선택해 주세요.");
  if (cat.kind !== type) throw new Error("수입/지출과 항목이 맞지 않습니다.");
  return cat;
}

export async function addTransaction(
  sub: string,
  input: {
    date?: string;
    type?: string;
    amount?: unknown;
    categoryId?: string;
    cardId?: unknown;
    memo?: unknown;
    item?: unknown;
    isReward?: unknown;
    excludedFromBudget?: unknown;
    prepaid?: unknown;
    prepaidSource?: unknown;
    installmentMonths?: unknown;
  },
): Promise<Transaction> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  await ensureItemPresetSchema();
  const date = typeof input.date === "string" && isDateKey(input.date)
    ? input.date
    : todayKeyKst();
  const type: TxType = input.type === "income" ? "income" : "expense";
  const amount = clampAmount(input.amount);
  const categoryId = typeof input.categoryId === "string" ? input.categoryId : "";
  const memo = clampMemo(input.memo);
  const item = clampItem(input.item);
  const isReward = type === "expense" && asBool(input.isReward);
  const excludedFromBudget = asBool(input.excludedFromBudget);
  const prepaid = type === "expense" && asBool(input.prepaid);
  const prepaidSource = prepaid ? clampPrepaidSource(input.prepaidSource) : "";
  const prepaidAt = prepaid ? new Date().toISOString() : null;
  const installmentMonths =
    type === "expense" ? clampInstallmentMonths(input.installmentMonths ?? 1) : 1;
  const category = await requireCategory(userId, categoryId, type);
  const card =
    type === "expense" ? await requireCard(userId, input.cardId) : null;

  const dup = await sql<{ id: string }>(
    `select id::text from transactions
      where user_id = $1::uuid and date = $2 and type = $3
        and amount = $4 and category_id = $5::uuid and memo = $6
        and coalesce(item, '') = $7
        and card_id is not distinct from $8::uuid
        and excluded_from_budget = $9
      limit 1`,
    [
      userId,
      date,
      type,
      amount,
      category.id,
      memo,
      item,
      card?.id ?? null,
      excludedFromBudget,
    ],
  );
  if (dup[0]) throw new Error("같은 내역이 이미 있습니다.");

  const id = randomUUID();
  await sql(
    `insert into transactions
       (id, user_id, date, type, amount, category_id, memo, item, is_reward, card_id, excluded_from_budget,
        prepaid, prepaid_source, prepaid_at, installment_months)
     values ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, $7, $8, $9, $10::uuid, $11, $12, $13, $14, $15)`,
    [
      id,
      userId,
      date,
      type,
      amount,
      category.id,
      memo,
      item,
      isReward,
      card?.id ?? null,
      excludedFromBudget,
      prepaid,
      prepaidSource,
      prepaidAt,
      installmentMonths,
    ],
  );
  return {
    id,
    date,
    type,
    amount,
    categoryId: category.id,
    categoryName: category.name,
    categoryColor: category.color,
    foodGroup: category.foodGroup,
    foodBucket: category.foodBucket,
    memo,
    item,
    isReward,
    excludedFromBudget,
    cardId: card?.id ?? null,
    cardName: card?.name ?? null,
    prepaid,
    prepaidSource,
    prepaidAt,
    installmentMonths,
    resellBuy: false,
  };
}

async function requireCard(
  userId: string,
  raw: unknown,
): Promise<CardAccount | null> {
  if (raw == null || raw === "") return null;
  const id = typeof raw === "string" ? raw : "";
  if (!id) return null;
  const rows = await sql<CardRow>(
    `select id::text, name, color, month_limit, performance_target, benefit,
            billing_day, statement_amount, include_expected_bill, sort_order, active
       from cards
      where user_id = $1::uuid and id = $2::uuid
      limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("카드를 선택해 주세요.");
  const card = mapCard(rows[0]);
  if (!card.active) throw new Error("중지된 카드입니다.");
  return card;
}

export async function updateTransaction(
  sub: string,
  input: {
    id?: string;
    date?: string;
    type?: string;
    amount?: unknown;
    categoryId?: string;
    cardId?: unknown;
    memo?: unknown;
    item?: unknown;
    isReward?: unknown;
    excludedFromBudget?: unknown;
    prepaid?: unknown;
    prepaidSource?: unknown;
    installmentMonths?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id) throw new Error("내역을 선택해 주세요.");
  await ensureItemPresetSchema();
  const existing = await sql<{
    id: string;
    item: string | null;
    prepaid: boolean | string;
    prepaid_source: string;
    prepaid_at: string | Date | null;
    installment_months: number | string;
  }>(
    `select id::text, item, prepaid, prepaid_source, prepaid_at, installment_months
       from transactions
      where user_id = $1::uuid and id = $2::uuid
      limit 1`,
    [userId, id],
  );
  if (!existing[0]) throw new Error("내역을 찾을 수 없습니다.");
  await ensureResellSchema();
  const resellLinked = await sql<{ id: string }>(
    `select id::text from resell_items
      where user_id = $1::uuid and (cost_tx_id = $2::uuid or sale_tx_id = $2::uuid)
      limit 1`,
    [userId, id],
  );
  if (resellLinked[0]) {
    throw new Error("리셀 항목에서 관리해 주세요. 금액·삭제는 리셀 정산에서 바꿀 수 있어요.");
  }
  const prev = existing[0];
  const wasPrepaid = asBool(prev.prepaid);
  const date =
    typeof input.date === "string" && isDateKey(input.date)
      ? input.date
      : todayKeyKst();
  const type: TxType = input.type === "income" ? "income" : "expense";
  const amount = clampAmount(input.amount);
  const categoryId = typeof input.categoryId === "string" ? input.categoryId : "";
  const memo = clampMemo(input.memo);
  const item =
    input.item === undefined ? clampItem(prev.item) : clampItem(input.item);
  const isReward = type === "expense" && asBool(input.isReward);
  const excludedFromBudget = asBool(input.excludedFromBudget);
  const prepaid =
    type === "expense" &&
    (input.prepaid === undefined ? wasPrepaid : asBool(input.prepaid));
  const prepaidSource = prepaid
    ? input.prepaidSource === undefined
      ? wasPrepaid
        ? clampPrepaidSource(prev.prepaid_source)
        : ""
      : clampPrepaidSource(input.prepaidSource)
    : "";
  const prevPrepaidAt = prev.prepaid_at ? isoFromDb(prev.prepaid_at) : null;
  const prepaidAt = prepaid
    ? wasPrepaid && prevPrepaidAt
      ? prevPrepaidAt
      : new Date().toISOString()
    : null;
  const installmentMonths =
    type === "expense"
      ? clampInstallmentMonths(
          input.installmentMonths === undefined
            ? prev.installment_months
            : input.installmentMonths,
        )
      : 1;
  const category = await requireCategory(userId, categoryId, type);
  const card =
    type === "expense" ? await requireCard(userId, input.cardId) : null;
  const dup = await sql<{ id: string }>(
    `select id::text from transactions
      where user_id = $1::uuid and date = $2 and type = $3
        and amount = $4 and category_id = $5::uuid and memo = $6
        and coalesce(item, '') = $7
        and card_id is not distinct from $8::uuid
        and excluded_from_budget = $9
        and id <> $10::uuid
      limit 1`,
    [
      userId,
      date,
      type,
      amount,
      category.id,
      memo,
      item,
      card?.id ?? null,
      excludedFromBudget,
      id,
    ],
  );
  if (dup[0]) throw new Error("같은 내역이 이미 있습니다.");
  await sql(
    `update transactions
        set date = $3, type = $4, amount = $5, category_id = $6::uuid,
            memo = $7, item = $8, is_reward = $9, card_id = $10::uuid,
            excluded_from_budget = $11, prepaid = $12, prepaid_source = $13,
            prepaid_at = $14, installment_months = $15
      where user_id = $1::uuid and id = $2::uuid`,
    [
      userId,
      id,
      date,
      type,
      amount,
      category.id,
      memo,
      item,
      isReward,
      card?.id ?? null,
      excludedFromBudget,
      prepaid,
      prepaidSource,
      prepaidAt,
      installmentMonths,
    ],
  );
}

export async function bulkUpdateTransactions(
  sub: string,
  input: {
    ids?: unknown;
    op?: unknown;
    payload?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const rawIds = Array.isArray(input.ids) ? input.ids : [];
  const ids = [
    ...new Set(
      rawIds
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  if (ids.length === 0) throw new Error("내역을 선택해 주세요.");
  if (ids.length > MAX_BULK_IDS) {
    throw new Error(`한 번에 ${MAX_BULK_IDS}건까지 처리할 수 있습니다.`);
  }
  if (ids.some((id) => !UUID_RE.test(id))) {
    throw new Error("내역을 찾을 수 없습니다.");
  }
  const op = typeof input.op === "string" ? input.op : "";
  const payload = (
    input.payload && typeof input.payload === "object" ? input.payload : {}
  ) as Record<string, unknown>;

  const card = op === "card" ? await requireCard(userId, payload.cardId) : null;
  const source = op === "prepaid" ? clampPrepaidSource(payload.source) : "";
  const excluded = op === "exclude" ? (payload.excluded == null ? true : asBool(payload.excluded)) : true;

  await withTransaction(async (tx) => {
    const owned = await tx<{ id: string }>(
      `select id::text from transactions
        where user_id = $1::uuid and id = any($2::uuid[])
        for update`,
      [userId, ids],
    );
    if (owned.length !== ids.length) {
      throw new Error("내역을 찾을 수 없습니다.");
    }
    if (op === "prepaid") {
      await tx(
        `update transactions
            set prepaid = true, prepaid_source = $3,
                prepaid_at = coalesce(prepaid_at, now())
          where user_id = $1::uuid and id = any($2::uuid[]) and type = 'expense'`,
        [userId, ids, source],
      );
    } else if (op === "unprepaid") {
      await tx(
        `update transactions
            set prepaid = false, prepaid_source = '', prepaid_at = null
          where user_id = $1::uuid and id = any($2::uuid[]) and type = 'expense'`,
        [userId, ids],
      );
    } else if (op === "exclude") {
      await tx(
        `update transactions
            set excluded_from_budget = $3
          where user_id = $1::uuid and id = any($2::uuid[])`,
        [userId, ids, excluded],
      );
    } else if (op === "card") {
      await tx(
        `update transactions
            set card_id = $3::uuid
          where user_id = $1::uuid and id = any($2::uuid[]) and type = 'expense'`,
        [userId, ids, card?.id ?? null],
      );
    } else {
      throw new Error("알 수 없는 요청입니다.");
    }
  });
}

export async function deleteTransaction(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureResellSchema();
  const resellLinked = await sql<{ id: string }>(
    `select id::text from resell_items
      where user_id = $1::uuid and (cost_tx_id = $2::uuid or sale_tx_id = $2::uuid)
      limit 1`,
    [userId, id],
  );
  if (resellLinked[0]) {
    throw new Error("리셀 항목에서 삭제해 주세요.");
  }
  const rows = await sql<{ id: string }>(
    `delete from transactions
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("내역을 찾을 수 없습니다.");
}

export async function addQuickPreset(
  sub: string,
  input: {
    kind?: unknown;
    amount?: unknown;
    categoryId?: unknown;
    cardId?: unknown;
    memo?: unknown;
    item?: unknown;
  },
): Promise<QuickPreset> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  await ensureItemPresetSchema();
  const kind: TxType = input.kind === "income" ? "income" : "expense";
  const amount = clampAmount(input.amount);
  const categoryId = typeof input.categoryId === "string" ? input.categoryId : "";
  const category = await requireCategory(userId, categoryId, kind);
  const card = kind === "expense" ? await requireCard(userId, input.cardId) : null;
  const memo = clampMemo(input.memo);
  const item = clampItem(input.item);
  if (!memo) throw new Error("사용처를 입력해 주세요.");
  const key = normalizePresetText(memo);
  const existingRows = await sql<{ id: string; memo: string }>(
    `select id::text, memo from quick_presets
      where user_id = $1::uuid and kind = $2 and amount = $3`,
    [userId, kind, amount],
  );
  const dup = existingRows.find(
    (row) => normalizePresetText(row.memo ?? "") === key,
  );
  if (dup) {
    const existing = await loadQuickPresetById(userId, dup.id);
    if (existing) return existing;
  }
  const id = randomUUID();
  await sql(
    `insert into quick_presets
       (id, user_id, kind, amount, category_id, card_id, memo, item)
     values ($1::uuid, $2::uuid, $3, $4, $5::uuid, $6::uuid, $7, $8)`,
    [id, userId, kind, amount, category.id, card?.id ?? null, memo, item],
  );
  const created = await loadQuickPresetById(userId, id);
  if (!created) throw new Error("자주 쓰는 내역을 저장하지 못했습니다.");
  return created;
}

export async function deleteQuickPreset(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureItemPresetSchema();
  if (!id || !UUID_RE.test(id)) {
    throw new Error("자주 쓰는 내역을 찾을 수 없습니다.");
  }
  const rows = await sql<{ id: string }>(
    `delete from quick_presets
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("자주 쓰는 내역을 찾을 수 없습니다.");
}

/**
 * 방금 저장한 거래가 같은 kind+amount+정규화 memo(공백/대소문자 무시)로
 * 기존 거래를 포함해 2회 이상이고 아직 quick_presets에 없으면 등록을 제안한다.
 */
export async function findPresetSuggestion(
  sub: string,
  input: {
    kind: TxType;
    amount: number;
    memo: string;
    item: string;
    categoryId: string;
    cardId: string | null;
  },
): Promise<PresetSuggestion | null> {
  const userId = userIdFromSub(sub);
  const key = normalizePresetText(input.memo);
  if (!key) return null;
  await ensureItemPresetSchema();
  const txRows = await sql<{ memo: string }>(
    `select memo from transactions
      where user_id = $1::uuid and type = $2 and amount = $3`,
    [userId, input.kind, input.amount],
  );
  const count = txRows.filter(
    (row) => normalizePresetText(row.memo ?? "") === key,
  ).length;
  if (count < 2) return null;
  const presetRows = await sql<{ memo: string }>(
    `select memo from quick_presets
      where user_id = $1::uuid and kind = $2 and amount = $3`,
    [userId, input.kind, input.amount],
  );
  if (
    presetRows.some((row) => normalizePresetText(row.memo ?? "") === key)
  ) {
    return null;
  }
  return {
    kind: input.kind,
    amount: input.amount,
    categoryId: input.categoryId,
    cardId: input.cardId,
    memo: input.memo,
    item: input.item,
    count,
  };
}

export async function updateSettings(
  sub: string,
  input: Partial<UserSettings>,
): Promise<UserSettings> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const current = await loadSettings(userId);
  const splitProvided =
    input.sideSplitDebt != null ||
    input.sideSplitJar1 != null ||
    input.sideSplitJar2 != null;
  const nextSplit = {
    debt:
      input.sideSplitDebt == null
        ? current.sideSplitDebt
        : parseSplitPercent(input.sideSplitDebt, "빚 분배 비율"),
    jar1:
      input.sideSplitJar1 == null
        ? current.sideSplitJar1
        : parseSplitPercent(input.sideSplitJar1, "원필이 저금통 분배 비율"),
    jar2:
      input.sideSplitJar2 == null
        ? current.sideSplitJar2
        : parseSplitPercent(input.sideSplitJar2, "여행 저금통 분배 비율"),
  };
  if (splitProvided) {
    const splitError = validateSideSplit(nextSplit);
    if (splitError) throw new Error(splitError);
  }
  const next: UserSettings = {
    monthStartDay:
      input.monthStartDay == null
        ? current.monthStartDay
        : clampMonthStartDay(Number(input.monthStartDay)),
    weekStartDay:
      input.weekStartDay == null
        ? current.weekStartDay
        : clampWeekStartDay(Number(input.weekStartDay)),
    payday:
      input.payday == null
        ? current.payday
        : clampPaydayDay(Number(input.payday)),
    salaryAmount:
      input.salaryAmount == null
        ? current.salaryAmount
        : clampAmount(input.salaryAmount, true),
    savingsAmount:
      input.savingsAmount == null
        ? current.savingsAmount
        : clampAmount(input.savingsAmount, true),
    emergencyAmount:
      input.emergencyAmount == null
        ? current.emergencyAmount
        : clampAmount(input.emergencyAmount, true),
    hideAmounts:
      input.hideAmounts == null ? current.hideAmounts : Boolean(input.hideAmounts),
    investAmount:
      input.investAmount == null
        ? current.investAmount
        : clampAmount(input.investAmount, true),
    investName:
      input.investName == null
        ? current.investName
        : typeof input.investName === "string" && input.investName.trim()
          ? clampName(input.investName, 30, "투자 이름")
          : DEFAULT_INVEST_NAME,
    foodMonthLimit:
      input.foodMonthLimit == null
        ? current.foodMonthLimit
        : clampAmount(input.foodMonthLimit, true),
    savingsGoalName:
      input.savingsGoalName == null
        ? current.savingsGoalName
        : clampOptionalName(input.savingsGoalName, 30, "저축 목표 이름"),
    savingsGoalAmount:
      input.savingsGoalAmount == null
        ? current.savingsGoalAmount
        : clampAmount(input.savingsGoalAmount, true),
    savingsGoalSaved:
      input.savingsGoalSaved == null
        ? current.savingsGoalSaved
        : clampAmount(input.savingsGoalSaved, true),
    emergencyMonths:
      input.emergencyMonths == null
        ? current.emergencyMonths
        : clampMonths(input.emergencyMonths),
    emergencySaved:
      input.emergencySaved == null
        ? current.emergencySaved
        : clampAmount(input.emergencySaved, true),
    existingSavingsAmount:
      input.existingSavingsAmount == null
        ? current.existingSavingsAmount
        : clampAmount(input.existingSavingsAmount, true),
    existingSavingsNote:
      input.existingSavingsNote == null
        ? current.existingSavingsNote
        : clampOptionalName(input.existingSavingsNote, 40, "기존 저축 메모"),
    budgetStartMonth:
      input.budgetStartMonth == null
        ? current.budgetStartMonth
        : parseBudgetStartMonth(input.budgetStartMonth),
    debtInitialAmount: current.debtInitialAmount,
    debtRemainingAmount: current.debtRemainingAmount,
    debtMonthlyTarget: current.debtMonthlyTarget,
    debtPayday: current.debtPayday,
    milestoneLabels: current.milestoneLabels,
    sideSplitDebt: nextSplit.debt,
    sideSplitJar1: nextSplit.jar1,
    sideSplitJar2: nextSplit.jar2,
    cheerQuotes:
      input.cheerQuotes == null
        ? current.cheerQuotes
        : sanitizeCheerQuotes(input.cheerQuotes as unknown),
  };
  await sql(
    `update user_settings set
        month_start_day = $2,
        week_start_day = $3,
        payday = $4,
        salary_amount = $5,
        savings_amount = $6,
        emergency_amount = $7,
        hide_amounts = $8,
        invest_amount = $9,
        invest_name = $10,
        food_month_limit = $11,
        savings_goal_name = $12,
        savings_goal_amount = $13,
        savings_goal_saved = $14,
        emergency_months = $15,
        emergency_saved = $16,
        existing_savings_amount = $17,
        existing_savings_note = $18,
        budget_start_month = $19,
        side_split_debt = $20,
        side_split_jar1 = $21,
        side_split_jar2 = $22,
        cheer_quotes = $23::jsonb,
        updated_at = now()
      where user_id = $1::uuid`,
    [
      userId,
      next.monthStartDay,
      next.weekStartDay,
      next.payday,
      next.salaryAmount,
      next.savingsAmount,
      next.emergencyAmount,
      next.hideAmounts,
      next.investAmount,
      next.investName,
      next.foodMonthLimit,
      next.savingsGoalName,
      next.savingsGoalAmount,
      next.savingsGoalSaved,
      next.emergencyMonths,
      next.emergencySaved,
      next.existingSavingsAmount,
      next.existingSavingsNote,
      next.budgetStartMonth,
      next.sideSplitDebt,
      next.sideSplitJar1,
      next.sideSplitJar2,
      JSON.stringify(next.cheerQuotes),
    ],
  );
  return next;
}

export async function addCategory(
  sub: string,
  input: {
    name?: unknown;
    kind?: unknown;
    color?: unknown;
    weeklyLimit?: unknown;
    foodGroup?: unknown;
    foodBucket?: unknown;
  },
): Promise<Category> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const name = clampName(input.name, 20, "항목 이름");
  const kind: TxType = input.kind === "income" ? "income" : "expense";
  const color =
    typeof input.color === "string" && /^#[0-9a-fA-F]{6}$/.test(input.color)
      ? input.color
      : "#1f9d6a";
  const weeklyLimit =
    kind === "expense" && input.weeklyLimit != null
      ? clampAmount(input.weeklyLimit, true)
      : 0;
  const foodBucket =
    kind === "expense"
      ? input.foodBucket !== undefined
        ? parseFoodBucket(input.foodBucket)
        : bucketFromGroup(parseFoodGroup(input.foodGroup))
      : null;
  const foodGroup =
    kind === "expense"
      ? input.foodGroup !== undefined
        ? parseFoodGroup(input.foodGroup)
        : groupFromBucket(foodBucket, null)
      : null;
  const maxOrder = await sql<{ n: string }>(
    `select coalesce(max(sort_order), -1)::text as n
       from categories where user_id = $1::uuid and kind = $2`,
    [userId, kind],
  );
  const id = randomUUID();
  try {
    await sql(
      `insert into categories
         (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
       values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9)`,
      [
        id,
        userId,
        name,
        color,
        kind,
        asInt(maxOrder[0]?.n, -1) + 1,
        weeklyLimit,
        foodGroup,
        foodBucket,
      ],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("같은 이름의 항목이 이미 있습니다.");
    }
    throw error;
  }
  return {
    id,
    name,
    color,
    kind,
    sortOrder: asInt(maxOrder[0]?.n, -1) + 1,
    weeklyLimit,
    foodGroup,
    foodBucket,
  };
}

export async function updateCategory(
  sub: string,
  input: {
    id?: string;
    name?: unknown;
    weeklyLimit?: unknown;
    foodGroup?: unknown;
    foodBucket?: unknown;
    color?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id) throw new Error("항목을 선택해 주세요.");
  const rows = await sql<CategoryRow>(
    `select id::text, name, color, kind, sort_order, weekly_limit, food_group, food_bucket
       from categories where user_id = $1::uuid and id = $2::uuid limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("항목을 찾을 수 없습니다.");
  const current = mapCategory(rows[0]);
  const name =
    input.name == null ? current.name : clampName(input.name, 20, "항목 이름");
  const weeklyLimit =
    current.kind === "expense" && input.weeklyLimit != null
      ? clampAmount(input.weeklyLimit, true)
      : current.weeklyLimit;
  const foodBucket =
    current.kind === "expense" && input.foodBucket !== undefined
      ? parseFoodBucket(input.foodBucket)
      : current.kind === "expense" && input.foodGroup !== undefined
        ? bucketFromGroup(parseFoodGroup(input.foodGroup))
        : current.foodBucket;
  const foodGroup =
    current.kind === "expense" && input.foodGroup !== undefined
      ? parseFoodGroup(input.foodGroup)
      : current.kind === "expense" && input.foodBucket !== undefined
        ? groupFromBucket(foodBucket, current.foodGroup)
        : current.foodGroup;
  const color =
    typeof input.color === "string" && /^#[0-9a-fA-F]{6}$/.test(input.color)
      ? input.color
      : current.color;
  try {
    await sql(
      `update categories
          set name = $3, weekly_limit = $4, food_group = $5, food_bucket = $6, color = $7
        where user_id = $1::uuid and id = $2::uuid`,
      [userId, id, name, weeklyLimit, foodGroup, foodBucket, color],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("같은 이름의 항목이 이미 있습니다.");
    }
    throw error;
  }
}

export async function deleteCategory(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id) throw new Error("항목을 선택해 주세요.");
  const rows = await sql<CategoryRow>(
    `select id::text, name, color, kind, sort_order, weekly_limit, food_group, food_bucket
       from categories where user_id = $1::uuid and id = $2::uuid limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("항목을 찾을 수 없습니다.");
  const current = mapCategory(rows[0]);
  const used = await sql<{ n: string }>(
    `select count(*)::text as n from transactions
      where user_id = $1::uuid and category_id = $2::uuid`,
    [userId, id],
  );
  if (asInt(used[0]?.n, 0) > 0) {
    throw new Error("기록이 있는 항목은 삭제할 수 없습니다.");
  }
  const count = await sql<{ n: string }>(
    `select count(*)::text as n from categories
      where user_id = $1::uuid and kind = $2`,
    [userId, current.kind],
  );
  if (asInt(count[0]?.n, 0) <= 1) {
    throw new Error("항목은 하나 이상 남겨 주세요.");
  }
  await sql(
    `delete from categories where user_id = $1::uuid and id = $2::uuid`,
    [userId, id],
  );
}

export async function addSubscription(
  sub: string,
  input: {
    name?: unknown;
    amount?: unknown;
    cycle?: unknown;
    billingDay?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const name = clampName(input.name, 30, "구독 이름");
  const amount = clampAmount(input.amount);
  const cycle: SubCycle = input.cycle === "yearly" ? "yearly" : "monthly";
  const billingDay = clampMonthStartDay(Number(input.billingDay ?? 1));
  await sql(
    `insert into subscriptions
       (id, user_id, name, amount, cycle, billing_day)
     values ($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    [randomUUID(), userId, name, amount, cycle, billingDay],
  );
}

export async function updateSubscription(
  sub: string,
  input: {
    id?: string;
    name?: unknown;
    amount?: unknown;
    cycle?: unknown;
    billingDay?: unknown;
    cancelCandidate?: unknown;
    active?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id) throw new Error("구독을 선택해 주세요.");
  const rows = await sql<SubRow>(
    `select id::text, name, amount, cycle, billing_day, cancel_candidate, active
       from subscriptions where user_id = $1::uuid and id = $2::uuid limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("구독을 찾을 수 없습니다.");
  const current = mapSub(rows[0], todayKeyKst());
  const name =
    input.name == null ? current.name : clampName(input.name, 30, "구독 이름");
  const amount =
    input.amount == null ? current.amount : clampAmount(input.amount);
  const cycle: SubCycle =
    input.cycle == null
      ? current.cycle
      : input.cycle === "yearly"
        ? "yearly"
        : "monthly";
  const billingDay =
    input.billingDay == null
      ? current.billingDay
      : clampMonthStartDay(Number(input.billingDay));
  const cancelCandidate =
    input.cancelCandidate == null
      ? current.cancelCandidate
      : Boolean(input.cancelCandidate);
  const active = input.active == null ? current.active : Boolean(input.active);
  await sql(
    `update subscriptions
        set name = $3, amount = $4, cycle = $5, billing_day = $6,
            cancel_candidate = $7, active = $8
      where user_id = $1::uuid and id = $2::uuid`,
    [userId, id, name, amount, cycle, billingDay, cancelCandidate, active],
  );
}

export async function deleteSubscription(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  const rows = await sql<{ id: string }>(
    `delete from subscriptions
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("구독을 찾을 수 없습니다.");
}

export async function addResist(
  sub: string,
  input: { date?: string; amount?: unknown; memo?: unknown; target?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const date = parseLocalDate(input.date);
  const amount = clampAmount(input.amount);
  const memo = clampMemo(input.memo);
  const rawTarget = typeof input.target === "string" ? input.target.trim() : "";
  const resistId = randomUUID();

  if (rawTarget === "debt") {
    await withTransaction(async (tx) => {
      const rows = await tx<{ debt_remaining_amount: number | string }>(
        `select debt_remaining_amount from user_settings
          where user_id = $1::uuid for update`,
        [userId],
      );
      const remaining = Math.max(0, asInt(rows[0]?.debt_remaining_amount, 0));
      if (remaining <= 0) {
        throw new Error("남은 빚이 없어요.");
      }
      const applied = Math.min(amount, remaining);
      await tx(
        `insert into resist_logs
           (id, user_id, date, amount, memo, allocation_kind, allocation_jar_id, allocation_amount)
         values ($1::uuid, $2::uuid, $3, $4, $5, 'debt', null, $6)`,
        [resistId, userId, date, amount, memo, applied],
      );
      await tx(
        `update user_settings
            set debt_remaining_amount = $2, updated_at = now()
          where user_id = $1::uuid`,
        [userId, remaining - applied],
      );
      await tx(
        `insert into debt_repayments
           (id, user_id, amount, date, memo, source_kind, source_id)
         values ($1::uuid, $2::uuid, $3, $4, $5, 'resist', $6::uuid)`,
        [randomUUID(), userId, applied, date, memo || "참음이 빚으로", resistId],
      );
    });
    return;
  }

  if (rawTarget && rawTarget !== "none") {
    if (!UUID_RE.test(rawTarget)) throw new Error("저금통을 찾을 수 없습니다.");
    await withTransaction(async (tx) => {
      const rows = await tx<{ balance: number | string }>(
        `select balance from savings_jars
          where user_id = $1::uuid and id = $2::uuid for update`,
        [userId, rawTarget],
      );
      if (!rows[0]) throw new Error("저금통을 찾을 수 없습니다.");
      const balance = Math.max(0, asInt(rows[0].balance, 0));
      const nextBalance = balance + amount;
      if (nextBalance > MAX_AMOUNT) throw new Error("금액이 너무 큽니다.");
      await tx(
        `update savings_jars set balance = $3
          where user_id = $1::uuid and id = $2::uuid`,
        [userId, rawTarget, nextBalance],
      );
      await tx(
        `insert into resist_logs
           (id, user_id, date, amount, memo, allocation_kind, allocation_jar_id, allocation_amount)
         values ($1::uuid, $2::uuid, $3, $4, $5, 'jar', $6::uuid, $7)`,
        [resistId, userId, date, amount, memo, rawTarget, amount],
      );
      await tx(
        `insert into jar_entries
           (id, user_id, jar_id, kind, amount, memo, date, source_kind, source_id)
         values ($1::uuid, $2::uuid, $3::uuid, 'resist', $4, $5, $6, 'resist', $7::uuid)`,
        [randomUUID(), userId, rawTarget, amount, memo || "참음 적립", date, resistId],
      );
    });
    return;
  }

  await sql(
    `insert into resist_logs
       (id, user_id, date, amount, memo, allocation_kind, allocation_jar_id, allocation_amount)
     values ($1::uuid, $2::uuid, $3, $4, $5, 'none', null, 0)`,
    [resistId, userId, date, amount, memo],
  );
}

export async function deleteResist(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id || !UUID_RE.test(id)) throw new Error("참은 기록을 찾을 수 없습니다.");
  await withTransaction(async (tx) => {
    const rows = await tx<ResistRow>(
      `select id::text, date, amount, memo, allocation_kind,
              allocation_jar_id::text, allocation_amount,
              null::text as allocation_jar_name
         from resist_logs
        where user_id = $1::uuid and id = $2::uuid for update`,
      [userId, id],
    );
    const row = rows[0];
    if (!row) throw new Error("참은 기록을 찾을 수 없습니다.");
    const applied = Math.max(0, asInt(row.allocation_amount, 0));
    if (row.allocation_kind === "debt") {
      const settingsRows = await tx<{
        debt_initial_amount: number | string;
        debt_remaining_amount: number | string;
      }>(
        `select debt_initial_amount, debt_remaining_amount from user_settings
          where user_id = $1::uuid for update`,
        [userId],
      );
      if (settingsRows[0] && applied > 0) {
        const initial = Math.max(0, asInt(settingsRows[0].debt_initial_amount, 0));
        const restored = Math.min(
          initial,
          Math.max(0, asInt(settingsRows[0].debt_remaining_amount, 0)) + applied,
        );
        await tx(
          `update user_settings set debt_remaining_amount = $2, updated_at = now()
            where user_id = $1::uuid`,
          [userId, restored],
        );
      }
      await tx(
        `delete from debt_repayments
          where user_id = $1::uuid and source_kind = 'resist' and source_id = $2::uuid`,
        [userId, id],
      );
    } else if (row.allocation_kind === "jar" && row.allocation_jar_id && applied > 0) {
      await tx(
        `update savings_jars set balance = greatest(0, balance - $3)
          where user_id = $1::uuid and id = $2::uuid`,
        [userId, row.allocation_jar_id, applied],
      );
      await tx(
        `delete from jar_entries
          where user_id = $1::uuid and source_kind = 'resist' and source_id = $2::uuid`,
        [userId, id],
      );
    }
    await tx(`delete from resist_logs where user_id = $1::uuid and id = $2::uuid`, [
      userId,
      id,
    ]);
  });
}

export async function saveDebt(
  sub: string,
  input: {
    initialAmount?: unknown;
    remainingAmount?: unknown;
    monthlyTarget?: unknown;
    payday?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const current = await loadSettings(userId);
  const initialAmount =
    input.initialAmount === undefined
      ? current.debtInitialAmount
      : clampAmount(input.initialAmount, true);
  let remainingAmount =
    input.remainingAmount === undefined
      ? current.debtRemainingAmount
      : clampAmount(input.remainingAmount, true);
  if (remainingAmount > initialAmount) {
    if (input.remainingAmount === undefined) remainingAmount = initialAmount;
    else throw new Error("남은 빚은 처음 빚보다 클 수 없어요.");
  }
  const monthlyTarget =
    input.monthlyTarget === undefined
      ? current.debtMonthlyTarget
      : clampAmount(input.monthlyTarget, true);
  let payday: number | null;
  if (input.payday === undefined) {
    payday = current.debtPayday;
  } else if (input.payday === null || input.payday === "") {
    payday = null;
  } else {
    const n = Number(input.payday);
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      throw new Error("빚 상환일은 1~31일 사이로 입력해 주세요.");
    }
    payday = n;
  }
  await sql(
    `update user_settings set
        debt_initial_amount = $2,
        debt_remaining_amount = $3,
        debt_monthly_target = $4,
        debt_payday = $5,
        updated_at = now()
      where user_id = $1::uuid`,
    [userId, initialAmount, remainingAmount, monthlyTarget, payday],
  );
}

export async function addDebtRepayment(
  sub: string,
  input: { amount?: unknown; date?: unknown; memo?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const amount = clampAmount(input.amount);
  const date = parseLocalDate(input.date);
  const memo = clampMemo(input.memo);
  await withTransaction(async (tx) => {
    const rows = await tx<{ debt_remaining_amount: number | string }>(
      `select debt_remaining_amount from user_settings
        where user_id = $1::uuid for update`,
      [userId],
    );
    const remaining = Math.max(0, asInt(rows[0]?.debt_remaining_amount, 0));
    if (remaining <= 0) throw new Error("이미 완납했어요.");
    if (amount > remaining) throw new Error("남은 빚보다 많이 갚을 수 없어요.");
    const next = remainingAfterRepayment(remaining, amount);
    await tx(
      `update user_settings set debt_remaining_amount = $2, updated_at = now()
        where user_id = $1::uuid`,
      [userId, next],
    );
    await tx(
      `insert into debt_repayments
         (id, user_id, amount, date, memo, source_kind)
       values ($1::uuid, $2::uuid, $3, $4, $5, 'manual')`,
      [randomUUID(), userId, amount, date, memo],
    );
  });
}

export async function deleteDebtRepayment(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id || !UUID_RE.test(id)) throw new Error("상환 기록을 찾을 수 없습니다.");
  await withTransaction(async (tx) => {
    const rows = await tx<DebtRepaymentRow>(
      `select id::text, amount, date, memo, source_kind, created_at
         from debt_repayments
        where user_id = $1::uuid and id = $2::uuid for update`,
      [userId, id],
    );
    const row = rows[0];
    if (!row) throw new Error("상환 기록을 찾을 수 없습니다.");
    if (row.source_kind !== "manual") {
      throw new Error("참음·분배로 기록된 상환은 참음 기록이나 분배에서 되돌려 주세요.");
    }
    const amount = Math.max(0, asInt(row.amount, 0));
    const settingsRows = await tx<{
      debt_initial_amount: number | string;
      debt_remaining_amount: number | string;
    }>(
      `select debt_initial_amount, debt_remaining_amount from user_settings
        where user_id = $1::uuid for update`,
      [userId],
    );
    const initial = Math.max(0, asInt(settingsRows[0]?.debt_initial_amount, 0));
    const restored = Math.min(
      initial,
      Math.max(0, asInt(settingsRows[0]?.debt_remaining_amount, 0)) + amount,
    );
    await tx(
      `update user_settings set debt_remaining_amount = $2, updated_at = now()
        where user_id = $1::uuid`,
      [userId, restored],
    );
    await tx(`delete from debt_repayments where user_id = $1::uuid and id = $2::uuid`, [
      userId,
      id,
    ]);
  });
}

export async function addJar(
  sub: string,
  input: { name?: unknown; color?: unknown; targetAmount?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const name = clampName(input.name, JAR_NAME_MAX_LENGTH, "저금통 이름");
  const color = parseColor(input.color, JAR_DEFAULT_COLOR);
  const targetAmount =
    input.targetAmount == null ? 0 : clampAmount(input.targetAmount, true);
  const count = await sql<{ n: string }>(
    `select count(*)::text as n from savings_jars where user_id = $1::uuid`,
    [userId],
  );
  if (asInt(count[0]?.n, 0) >= MAX_JARS) {
    throw new Error(`저금통은 ${MAX_JARS}개까지 만들 수 있습니다.`);
  }
  const maxOrder = await sql<{ n: string }>(
    `select coalesce(max(sort_order), -1)::text as n
       from savings_jars where user_id = $1::uuid`,
    [userId],
  );
  await sql(
    `insert into savings_jars
       (id, user_id, name, color, balance, target_amount, sort_order)
     values ($1::uuid, $2::uuid, $3, $4, 0, $5, $6)`,
    [randomUUID(), userId, name, color, targetAmount, asInt(maxOrder[0]?.n, -1) + 1],
  );
}

export async function updateJar(
  sub: string,
  input: { id?: unknown; name?: unknown; color?: unknown; targetAmount?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id || !UUID_RE.test(id)) throw new Error("저금통을 선택해 주세요.");
  const rows = await sql<JarRow>(
    `select id::text, name, color, balance, target_amount, sort_order, created_at
       from savings_jars where user_id = $1::uuid and id = $2::uuid limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("저금통을 찾을 수 없습니다.");
  const current = rows[0];
  const name =
    input.name == null
      ? current.name
      : clampName(input.name, JAR_NAME_MAX_LENGTH, "저금통 이름");
  const color = parseColor(input.color, current.color);
  const targetAmount =
    input.targetAmount == null
      ? Math.max(0, asInt(current.target_amount, 0))
      : clampAmount(input.targetAmount, true);
  await sql(
    `update savings_jars set name = $3, color = $4, target_amount = $5
      where user_id = $1::uuid and id = $2::uuid`,
    [userId, id, name, color, targetAmount],
  );
}

export async function deleteJar(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id || !UUID_RE.test(id)) throw new Error("저금통을 선택해 주세요.");
  const rows = await sql<{ id: string }>(
    `delete from savings_jars where user_id = $1::uuid and id = $2::uuid returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("저금통을 찾을 수 없습니다.");
}

export async function addJarEntry(
  sub: string,
  input: {
    jarId?: unknown;
    kind?: unknown;
    amount?: unknown;
    memo?: unknown;
    date?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const jarId = typeof input.jarId === "string" ? input.jarId : "";
  if (!jarId || !UUID_RE.test(jarId)) throw new Error("저금통을 선택해 주세요.");
  const kind = input.kind === "withdraw" ? "withdraw" : "deposit";
  const amount = clampAmount(input.amount);
  const memo = clampMemo(input.memo);
  const date = parseLocalDate(input.date);
  await withTransaction(async (tx) => {
    const rows = await tx<{ balance: number | string }>(
      `select balance from savings_jars
        where user_id = $1::uuid and id = $2::uuid for update`,
      [userId, jarId],
    );
    if (!rows[0]) throw new Error("저금통을 찾을 수 없습니다.");
    const balance = Math.max(0, asInt(rows[0].balance, 0));
    if (kind === "withdraw" && amount > balance) {
      throw new Error("저금통 잔액보다 많이 꺼낼 수 없어요.");
    }
    const next = kind === "withdraw" ? balance - amount : balance + amount;
    if (next > MAX_AMOUNT) throw new Error("금액이 너무 큽니다.");
    await tx(
      `update savings_jars set balance = $3
        where user_id = $1::uuid and id = $2::uuid`,
      [userId, jarId, next],
    );
    await tx(
      `insert into jar_entries
         (id, user_id, jar_id, kind, amount, memo, date, source_kind)
       values ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, 'manual')`,
      [randomUUID(), userId, jarId, kind, amount, memo, date],
    );
  });
}

export async function deleteJarEntry(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id || !UUID_RE.test(id)) throw new Error("적립 기록을 찾을 수 없습니다.");
  await withTransaction(async (tx) => {
    const rows = await tx<JarEntryRow>(
      `select id::text, jar_id::text, kind, amount, memo, date, source_kind, created_at
         from jar_entries
        where user_id = $1::uuid and id = $2::uuid for update`,
      [userId, id],
    );
    const row = rows[0];
    if (!row) throw new Error("적립 기록을 찾을 수 없습니다.");
    if (row.source_kind !== "manual") {
      throw new Error("참음·분배로 적립된 돈은 참음 기록이나 분배에서 되돌려 주세요.");
    }
    const amount = Math.max(0, asInt(row.amount, 0));
    const isWithdraw = row.kind === "withdraw";
    if (isWithdraw) {
      await tx(
        `update savings_jars set balance = least($4, balance + $3)
          where user_id = $1::uuid and id = $2::uuid`,
        [userId, row.jar_id, amount, MAX_AMOUNT],
      );
    } else {
      await tx(
        `update savings_jars set balance = greatest(0, balance - $3)
          where user_id = $1::uuid and id = $2::uuid`,
        [userId, row.jar_id, amount],
      );
    }
    await tx(`delete from jar_entries where user_id = $1::uuid and id = $2::uuid`, [
      userId,
      id,
    ]);
  });
}

export async function processSideIncomeSplit(
  sub: string,
  input: { transactionId?: unknown; date?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const txId = typeof input.transactionId === "string" ? input.transactionId : "";
  if (!txId || !UUID_RE.test(txId)) throw new Error("내역을 찾을 수 없습니다.");
  const settings = await loadSettings(userId);
  const split = {
    debt: settings.sideSplitDebt,
    jar1: settings.sideSplitJar1,
    jar2: settings.sideSplitJar2,
  };
  const splitError = validateSideSplit(split);
  if (splitError) throw new Error(splitError);
  const date = parseLocalDate(input.date);

  await withTransaction(async (tx) => {
    const txRows = await tx<{
      id: string;
      type: string;
      amount: number | string;
      category_id: string;
    }>(
      `select id::text, type, amount, category_id::text
         from transactions
        where user_id = $1::uuid and id = $2::uuid for update`,
      [userId, txId],
    );
    const item = txRows[0];
    if (!item) throw new Error("내역을 찾을 수 없습니다.");
    const catRows = await tx<{ name: string }>(
      `select name from categories where user_id = $1::uuid and id = $2::uuid limit 1`,
      [userId, item.category_id],
    );
    if (item.type !== "income" || catRows[0]?.name !== SIDE_INCOME_CATEGORY_NAME) {
      throw new Error("부업 수입만 자동 분배할 수 있어요.");
    }
    const already = await tx<{ id: string }>(
      `select id::text from debt_repayments
        where user_id = $1::uuid and source_kind = 'side_split' and source_id = $2::uuid
        union all
       select id::text from jar_entries
        where user_id = $1::uuid and source_kind = 'side_split' and source_id = $2::uuid
        limit 1`,
      [userId, txId],
    );
    if (already[0]) throw new Error("이미 분배한 부업 수입이에요.");

    const jars = await tx<JarRow>(
      `select id::text, name, color, balance, target_amount, sort_order, created_at
         from savings_jars
        where user_id = $1::uuid
        order by sort_order, created_at, name
        for update`,
      [userId],
    );
    if (jars.length === 0) throw new Error("저금통이 필요해요.");
    const jar1 = jars[0]!;
    const jar2 = jars[1] ?? jars[0]!;

    const amount = Math.max(0, asInt(item.amount, 0));
    const parts = splitSideIncomeAmounts(amount, split);

    const settingsRows = await tx<{ debt_remaining_amount: number | string }>(
      `select debt_remaining_amount from user_settings
        where user_id = $1::uuid for update`,
      [userId],
    );
    const remaining = Math.max(0, asInt(settingsRows[0]?.debt_remaining_amount, 0));
    const debtApplied = Math.min(parts.debt, remaining);
    const leftover = parts.debt - debtApplied;
    if (debtApplied > 0) {
      await tx(
        `update user_settings set debt_remaining_amount = $2, updated_at = now()
          where user_id = $1::uuid`,
        [userId, remaining - debtApplied],
      );
      await tx(
        `insert into debt_repayments
           (id, user_id, amount, date, memo, source_kind, source_id)
         values ($1::uuid, $2::uuid, $3, $4, $5, 'side_split', $6::uuid)`,
        [randomUUID(), userId, debtApplied, date, SIDE_INCOME_SPLIT_MEMO, txId],
      );
    }

    const jar1Total = parts.jar1 + leftover;
    const jar2Total = parts.jar2;
    const applyJar = async (
      jar: JarRow,
      addAmount: number,
      memo: string,
    ): Promise<void> => {
      const balance = Math.max(0, asInt(jar.balance, 0));
      const next = balance + addAmount;
      if (next > MAX_AMOUNT) throw new Error("금액이 너무 큽니다.");
      await tx(
        `update savings_jars set balance = $3
          where user_id = $1::uuid and id = $2::uuid`,
        [userId, jar.id, next],
      );
      await tx(
        `insert into jar_entries
           (id, user_id, jar_id, kind, amount, memo, date, source_kind, source_id)
         values ($1::uuid, $2::uuid, $3::uuid, 'side_split', $4, $5, $6, 'side_split', $7::uuid)`,
        [randomUUID(), userId, jar.id, addAmount, memo, date, txId],
      );
    };
    if (jar1.id === jar2.id) {
      const combined = jar1Total + jar2Total;
      if (combined > 0) await applyJar(jar1, combined, SIDE_INCOME_SPLIT_MEMO);
    } else {
      if (jar1Total > 0) await applyJar(jar1, jar1Total, SIDE_INCOME_SPLIT_MEMO);
      if (jar2Total > 0) await applyJar(jar2, jar2Total, SIDE_INCOME_SPLIT_MEMO);
    }
  });
}

// ---------- 리셀(되팔기) 순수익 정산 ----------

/**
 * 부업 수입 한 건을 빚 50% · 원필이 저금통 30% · 여행 저금통 20% 비율로
 * 한 트랜잭션 안에서 분배한다. (수동 분배와 리셀 정산 자동 분배가 공유)
 */
async function applySideIncomeSplitTx(
  tx: TxQuery,
  userId: string,
  sourceTxId: string,
  rawAmount: number,
  date: string,
): Promise<void> {
  const total = Math.max(0, asInt(rawAmount, 0));
  if (total <= 0) return;
  const settingsRows = await tx<{
    side_split_debt: number | string;
    side_split_jar1: number | string;
    side_split_jar2: number | string;
    debt_remaining_amount: number | string;
  }>(
    `select side_split_debt, side_split_jar1, side_split_jar2, debt_remaining_amount
       from user_settings
      where user_id = $1::uuid for update`,
    [userId],
  );
  const setting = settingsRows[0];
  const split = {
    debt: asInt(setting?.side_split_debt, 50),
    jar1: asInt(setting?.side_split_jar1, 30),
    jar2: asInt(setting?.side_split_jar2, 20),
  };
  const splitError = validateSideSplit(split);
  if (splitError) throw new Error(splitError);

  const jars = await tx<JarRow>(
    `select id::text, name, color, balance, target_amount, sort_order, created_at
       from savings_jars
      where user_id = $1::uuid
      order by sort_order, created_at, name
      for update`,
    [userId],
  );
  if (jars.length === 0) throw new Error("저금통이 필요해요.");
  const jar1 = jars[0]!;
  const jar2 = jars[1] ?? jars[0]!;

  const parts = splitSideIncomeAmounts(total, split);
  const remaining = Math.max(0, asInt(setting?.debt_remaining_amount, 0));
  const debtApplied = Math.min(parts.debt, remaining);
  const leftover = parts.debt - debtApplied;
  if (debtApplied > 0) {
    await tx(
      `update user_settings set debt_remaining_amount = $2, updated_at = now()
        where user_id = $1::uuid`,
      [userId, remaining - debtApplied],
    );
    await tx(
      `insert into debt_repayments
         (id, user_id, amount, date, memo, source_kind, source_id)
       values ($1::uuid, $2::uuid, $3, $4, $5, 'side_split', $6::uuid)`,
      [randomUUID(), userId, debtApplied, date, SIDE_INCOME_SPLIT_MEMO, sourceTxId],
    );
  }

  const jar1Total = parts.jar1 + leftover;
  const jar2Total = parts.jar2;
  const applyJar = async (
    jar: JarRow,
    addAmount: number,
    memo: string,
  ): Promise<void> => {
    const balance = Math.max(0, asInt(jar.balance, 0));
    const next = balance + addAmount;
    if (next > MAX_AMOUNT) throw new Error("금액이 너무 큽니다.");
    await tx(
      `update savings_jars set balance = $3
        where user_id = $1::uuid and id = $2::uuid`,
      [userId, jar.id, next],
    );
    await tx(
      `insert into jar_entries
         (id, user_id, jar_id, kind, amount, memo, date, source_kind, source_id)
       values ($1::uuid, $2::uuid, $3::uuid, 'side_split', $4, $5, $6, 'side_split', $7::uuid)`,
      [randomUUID(), userId, jar.id, addAmount, memo, date, sourceTxId],
    );
  };
  if (jar1.id === jar2.id) {
    const combined = jar1Total + jar2Total;
    if (combined > 0) await applyJar(jar1, combined, SIDE_INCOME_SPLIT_MEMO);
  } else {
    if (jar1Total > 0) await applyJar(jar1, jar1Total, SIDE_INCOME_SPLIT_MEMO);
    if (jar2Total > 0) await applyJar(jar2, jar2Total, SIDE_INCOME_SPLIT_MEMO);
  }
}

/**
 * 리셀 매입 등록: 지출 거래 하나(excluded_from_budget = true)와
 * resell_items(pending) 행을 한 트랜잭션으로 만든다.
 * 카드 사용액·실적은 resell_items.cost_tx_id 로 이어져 그대로 반영된다.
 */
export async function addResellBuy(
  sub: string,
  input: {
    title?: unknown;
    memo?: unknown;
    amount?: unknown;
    costAmount?: unknown;
    categoryId?: unknown;
    cardId?: unknown;
    date?: unknown;
    boughtAt?: unknown;
  },
): Promise<{ id: string; txId: string }> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const date = parseLocalDate(input.date ?? input.boughtAt);
  const rawTitle =
    typeof input.title === "string" && input.title.trim()
      ? input.title
      : typeof input.memo === "string" && input.memo.trim()
        ? input.memo
        : RESELL_BUY_MEMO_PREFIX;
  const title = clampName(rawTitle, RESELL_TITLE_MAX_LENGTH, "품목명");
  const costAmount = clampAmount(input.costAmount ?? input.amount);
  const card = await requireCard(userId, input.cardId);
  const categories = await loadCategories(userId);
  const expenseCats = categories.filter(
    (c) => c.kind === "expense" && c.name !== RESELL_LOSS_CATEGORY_NAME,
  );
  const requestedCat =
    typeof input.categoryId === "string"
      ? (expenseCats.find((c) => c.id === input.categoryId) ?? null)
      : null;
  const category =
    requestedCat ??
    expenseCats.find((c) => c.name === "쇼핑") ??
    expenseCats[0];
  if (!category) throw new Error("항목을 선택해 주세요.");
  await ensureResellSchema();

  const txId = randomUUID();
  const itemId = randomUUID();
  await withTransaction(async (tx) => {
    await tx(
      `insert into transactions
         (id, user_id, date, type, amount, category_id, memo, is_reward, card_id, excluded_from_budget,
          prepaid, prepaid_source, prepaid_at, installment_months)
       values ($1::uuid, $2::uuid, $3, 'expense', $4, $5::uuid, $6, false, $7::uuid, true,
               false, '', null, 1)`,
      [txId, userId, date, costAmount, category.id, title, card?.id ?? null],
    );
    await tx(
      `insert into resell_items
         (id, user_id, title, cost_amount, card_id, cost_tx_id, bought_at, status)
       values ($1::uuid, $2::uuid, $3, $4, $5::uuid, $6::uuid, $7, 'pending')`,
      [itemId, userId, title, costAmount, card?.id ?? null, txId, date],
    );
  });
  return { id: itemId, txId };
}

/**
 * 리셀 판매 정산: net_profit = saleAmount - cost_amount.
 * - 순수익 > 0: 순수익만 '부업' 수입으로 기록. autoSplit은 기본 false이며,
 *   기존 호출 호환을 위해 true를 명시로 보낸 경우에만 자동 분배한다.
 * - 손익 = 0: 수입·지출 기록 없이 sold로 마감.
 * - 손실 < 0: '리셀 손실' 지출로 표시(생활비 예산에서는 제외).
 */
export async function settleResellSale(
  sub: string,
  input: {
    id?: unknown;
    saleAmount?: unknown;
    soldAt?: unknown;
    date?: unknown;
    autoSplit?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id || !UUID_RE.test(id)) throw new Error("리셀 항목을 찾을 수 없습니다.");
  const soldAt = parseLocalDate(input.soldAt ?? input.date);
  const saleAmount = clampAmount(input.saleAmount, true);
  const autoSplit = input.autoSplit === undefined ? false : asBool(input.autoSplit);
  await ensureResellSchema();

  await withTransaction(async (tx) => {
    const rows = await tx<ResellRow>(
      `select r.id::text, r.title, r.cost_amount, r.card_id::text, c.name as card_name,
              r.cost_tx_id::text, r.bought_at, r.sale_amount, r.sold_at, r.status,
              r.net_profit, r.sale_tx_id::text, r.created_at
         from resell_items r
         left join cards c on c.id = r.card_id
        where r.user_id = $1::uuid and r.id = $2::uuid
        for update of r`,
      [userId, id],
    );
    const item = rows[0];
    if (!item) throw new Error("리셀 항목을 찾을 수 없습니다.");
    if (item.status === "sold") throw new Error("이미 정산한 리셀 항목이에요.");

    const cost = Math.max(0, asInt(item.cost_amount, 0));
    const netProfit = saleAmount - cost;
    let saleTxId: string | null = null;

    if (netProfit > 0) {
      const catRows = await tx<{ id: string }>(
        `select id::text from categories
          where user_id = $1::uuid and kind = 'income' and lower(name) = lower($2)
          limit 1`,
        [userId, SIDE_INCOME_CATEGORY_NAME],
      );
      if (!catRows[0]) throw new Error("부업 항목을 찾을 수 없어요.");
      saleTxId = randomUUID();
      await tx(
        `insert into transactions
           (id, user_id, date, type, amount, category_id, memo, is_reward, card_id, excluded_from_budget,
            prepaid, prepaid_source, prepaid_at, installment_months)
         values ($1::uuid, $2::uuid, $3, 'income', $4, $5::uuid, $6, false, null, false,
                 false, '', null, 1)`,
        [
          saleTxId,
          userId,
          soldAt,
          netProfit,
          catRows[0].id,
          `${RESELL_SALE_MEMO_PREFIX} · ${item.title}`.slice(0, 80),
        ],
      );
      if (autoSplit) {
        // 같은 수입이 이미 분배됐는지 확인 (새 거래라 보통 없음)
        const already = await tx<{ id: string }>(
          `select id::text from debt_repayments
            where user_id = $1::uuid and source_kind = 'side_split' and source_id = $2::uuid
            union all
           select id::text from jar_entries
            where user_id = $1::uuid and source_kind = 'side_split' and source_id = $2::uuid
            limit 1`,
          [userId, saleTxId],
        );
        if (!already[0]) {
          await applySideIncomeSplitTx(tx, userId, saleTxId, netProfit, soldAt);
        }
      }
    } else if (netProfit < 0) {
      const catRows = await tx<{ id: string }>(
        `select id::text from categories
          where user_id = $1::uuid and kind = 'expense' and lower(name) = lower($2)
          limit 1`,
        [userId, RESELL_LOSS_CATEGORY_NAME],
      );
      let lossCatId = catRows[0]?.id;
      if (!lossCatId) {
        lossCatId = randomUUID();
        const maxOrder = await tx<{ n: string }>(
          `select coalesce(max(sort_order), -1)::text as n
             from categories where user_id = $1::uuid and kind = 'expense'`,
          [userId],
        );
        await tx(
          `insert into categories
             (id, user_id, name, color, kind, sort_order, weekly_limit, food_group, food_bucket)
           values ($1::uuid, $2::uuid, $3, $4, 'expense', $5, 0, null, null)`,
          [
            lossCatId,
            userId,
            RESELL_LOSS_CATEGORY_NAME,
            RESELL_LOSS_CATEGORY_COLOR,
            asInt(maxOrder[0]?.n, -1) + 1,
          ],
        );
      }
      saleTxId = randomUUID();
      await tx(
        `insert into transactions
           (id, user_id, date, type, amount, category_id, memo, is_reward, card_id, excluded_from_budget,
            prepaid, prepaid_source, prepaid_at, installment_months)
         values ($1::uuid, $2::uuid, $3, 'expense', $4, $5::uuid, $6, false, null, true,
                 false, '', null, 1)`,
        [
          saleTxId,
          userId,
          soldAt,
          -netProfit,
          lossCatId,
          `${RESELL_LOSS_MEMO_PREFIX} · ${item.title}`.slice(0, 80),
        ],
      );
    }

    await tx(
      `update resell_items
          set sale_amount = $3, sold_at = $4, status = 'sold', net_profit = $5,
              sale_tx_id = $6::uuid
        where user_id = $1::uuid and id = $2::uuid`,
      [userId, id, saleAmount, soldAt, netProfit, saleTxId],
    );
  });
}

/**
 * 리셀 항목 삭제 (정산 전·후 모두 안전).
 * - 정산 전: 연결된 매입 거래(cost_tx_id)와 항목 삭제
 * - 정산 후: 수입/손실 거래 삭제 + 자동·수동 분배된 빚·저금통 원장까지 정확히 복원
 */
export async function deleteResellItem(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id || !UUID_RE.test(id)) throw new Error("리셀 항목을 찾을 수 없습니다.");
  await ensureResellSchema();
  await withTransaction(async (tx) => {
    const rows = await tx<ResellRow>(
      `select id::text, title, cost_amount, card_id::text, null::text as card_name,
              cost_tx_id::text, bought_at, sale_amount, sold_at, status, net_profit,
              sale_tx_id::text, created_at
         from resell_items
        where user_id = $1::uuid and id = $2::uuid
        for update`,
      [userId, id],
    );
    const item = rows[0];
    if (!item) throw new Error("리셀 항목을 찾을 수 없습니다.");

    if (item.sale_tx_id) {
      const splitDebt = await tx<{ id: string; amount: number | string }>(
        `select id::text, amount from debt_repayments
          where user_id = $1::uuid and source_kind = 'side_split' and source_id = $2::uuid`,
        [userId, item.sale_tx_id],
      );
      const splitJars = await tx<{ id: string; jar_id: string; amount: number | string }>(
        `select id::text, jar_id::text, amount from jar_entries
          where user_id = $1::uuid and source_kind = 'side_split' and source_id = $2::uuid`,
        [userId, item.sale_tx_id],
      );
      const debtBack = splitDebt.reduce((s, r) => s + Math.max(0, asInt(r.amount, 0)), 0);
      if (debtBack > 0) {
        await tx(
          `update user_settings
              set debt_remaining_amount = least($3, debt_remaining_amount + $2),
                  updated_at = now()
            where user_id = $1::uuid`,
          [userId, debtBack, MAX_AMOUNT],
        );
      }
      if (splitDebt.length > 0) {
        await tx(
          `delete from debt_repayments where user_id = $1::uuid and id = any($2::uuid[])`,
          [userId, splitDebt.map((r) => r.id)],
        );
      }
      for (const row of splitJars) {
        await tx(
          `update savings_jars set balance = greatest(0, balance - $3)
            where user_id = $1::uuid and id = $2::uuid`,
          [userId, row.jar_id, Math.max(0, asInt(row.amount, 0))],
        );
      }
      if (splitJars.length > 0) {
        await tx(
          `delete from jar_entries where user_id = $1::uuid and id = any($2::uuid[])`,
          [userId, splitJars.map((r) => r.id)],
        );
      }
      await tx(
        `delete from transactions where user_id = $1::uuid and id = $2::uuid`,
        [userId, item.sale_tx_id],
      );
    }
    if (item.cost_tx_id) {
      await tx(
        `delete from transactions where user_id = $1::uuid and id = $2::uuid`,
        [userId, item.cost_tx_id],
      );
    }
    await tx(`delete from resell_items where user_id = $1::uuid and id = $2::uuid`, [
      userId,
      id,
    ]);
  });
}

export async function saveMilestoneLabels(
  sub: string,
  input: { labels?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const labels = sanitizeMilestoneLabels(input.labels);
  await sql(
    `update user_settings set milestone_labels = $2::jsonb, updated_at = now()
      where user_id = $1::uuid`,
    [userId, JSON.stringify(labels)],
  );
}

export async function setBudgetAllocations(
  sub: string,
  input: { periodKey?: unknown; allocations?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const settings = await loadSettings(userId);
  const today = todayKeyKst();
  const periodKey =
    typeof input.periodKey === "string" && isDateKey(input.periodKey)
      ? input.periodKey
      : budgetMonthRange(today, settings.monthStartDay).start;
  const raw =
    input.allocations &&
    typeof input.allocations === "object" &&
    !Array.isArray(input.allocations)
      ? (input.allocations as Record<string, unknown>)
      : {};
  const jars = await loadSavingsJars(userId);
  const validBuckets = new Set([
    "living",
    "card",
    "debt",
    "savings",
    ...jars.map((jar) => `jar:${jar.id}`),
  ]);
  const entries = Object.entries(raw);
  if (entries.length > 30) throw new Error("배분 항목이 너무 많습니다.");
  const cleaned: Array<[string, number]> = [];
  for (const [bucket, value] of entries) {
    if (bucket.length < 1 || bucket.length > ALLOCATION_BUCKET_MAX_LENGTH) {
      throw new Error("배분 항목을 확인해 주세요.");
    }
    if (!validBuckets.has(bucket)) throw new Error("배분 항목을 확인해 주세요.");
    cleaned.push([bucket, clampAmount(value ?? 0, true)]);
  }
  await withTransaction(async (tx) => {
    await tx(`delete from budget_allocations where user_id = $1::uuid and period_key = $2`, [
      userId,
      periodKey,
    ]);
    for (const [bucket, amount] of cleaned) {
      await tx(
        `insert into budget_allocations (id, user_id, period_key, bucket, amount)
         values ($1::uuid, $2::uuid, $3, $4, $5)`,
        [randomUUID(), userId, periodKey, bucket, amount],
      );
    }
  });
}

export async function addFixedCost(
  sub: string,
  input: { name?: unknown; amount?: unknown; billingDay?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const name = clampName(input.name, 30, "고정비 이름");
  const amount = clampAmount(input.amount);
  const billingDay = clampMonthStartDay(Number(input.billingDay ?? 1));
  await sql(
    `insert into fixed_costs (id, user_id, name, amount, billing_day)
     values ($1::uuid, $2::uuid, $3, $4, $5)`,
    [randomUUID(), userId, name, amount, billingDay],
  );
}

export async function updateFixedCost(
  sub: string,
  input: {
    id?: string;
    name?: unknown;
    amount?: unknown;
    billingDay?: unknown;
    active?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id) throw new Error("고정비를 선택해 주세요.");
  const rows = await sql<FixedRow>(
    `select id::text, name, amount, billing_day, active
       from fixed_costs where user_id = $1::uuid and id = $2::uuid limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("고정비를 찾을 수 없습니다.");
  const current = mapFixed(rows[0], todayKeyKst());
  const name =
    input.name == null ? current.name : clampName(input.name, 30, "고정비 이름");
  const amount =
    input.amount == null ? current.amount : clampAmount(input.amount);
  const billingDay =
    input.billingDay == null
      ? current.billingDay
      : clampMonthStartDay(Number(input.billingDay));
  const active = input.active == null ? current.active : Boolean(input.active);
  await sql(
    `update fixed_costs
        set name = $3, amount = $4, billing_day = $5, active = $6
      where user_id = $1::uuid and id = $2::uuid`,
    [userId, id, name, amount, billingDay, active],
  );
}

export async function deleteFixedCost(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  const rows = await sql<{ id: string }>(
    `delete from fixed_costs
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("고정비를 찾을 수 없습니다.");
}

export async function updatePaydayCheck(
  sub: string,
  input: {
    periodKey?: unknown;
    savingsDone?: unknown;
    emergencyDone?: unknown;
    investDone?: unknown;
    subsReviewed?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const settings = await loadSettings(userId);
  const today = todayKeyKst();
  const periodKey =
    typeof input.periodKey === "string" && isDateKey(input.periodKey)
      ? input.periodKey
      : budgetMonthRange(today, settings.monthStartDay).start;
  const current = await loadPaydayCheck(userId, periodKey);
  const next = {
    savingsDone:
      input.savingsDone == null ? current.savingsDone : Boolean(input.savingsDone),
    emergencyDone:
      input.emergencyDone == null
        ? current.emergencyDone
        : Boolean(input.emergencyDone),
    investDone:
      input.investDone == null ? current.investDone : Boolean(input.investDone),
    subsReviewed:
      input.subsReviewed == null
        ? current.subsReviewed
        : Boolean(input.subsReviewed),
  };
  await sql(
    `insert into payday_checks
       (user_id, period_key, savings_done, emergency_done, invest_done, subs_reviewed, updated_at)
     values ($1::uuid, $2, $3, $4, $5, $6, now())
     on conflict (user_id, period_key) do update set
       savings_done = excluded.savings_done,
       emergency_done = excluded.emergency_done,
       invest_done = excluded.invest_done,
       subs_reviewed = excluded.subs_reviewed,
       updated_at = now()`,
    [
      userId,
      periodKey,
      next.savingsDone,
      next.emergencyDone,
      next.investDone,
      next.subsReviewed,
    ],
  );
}

export async function saveSavingsLog(
  sub: string,
  input: {
    periodKey?: unknown;
    savedAmount?: unknown;
    investAmount?: unknown;
    emergencyAmount?: unknown;
    memo?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const settings = await loadSettings(userId);
  const today = todayKeyKst();
  const periodKey =
    typeof input.periodKey === "string" && isDateKey(input.periodKey)
      ? input.periodKey
      : budgetMonthRange(today, settings.monthStartDay).start;
  const savedAmount = clampAmount(input.savedAmount ?? 0, true);
  const investAmount = clampAmount(input.investAmount ?? 0, true);
  const emergencyAmount = clampAmount(input.emergencyAmount ?? 0, true);
  const memo = clampMemo(input.memo);
  const existing = await sql<SavingsLogRow>(
    `select id::text, period_key, saved_amount, invest_amount, emergency_amount, memo
       from savings_logs
      where user_id = $1::uuid and period_key = $2
      limit 1`,
    [userId, periodKey],
  );
  const prev = existing[0] ? mapSavingsLog(existing[0]) : null;
  if (prev) {
    await sql(
      `update savings_logs
          set saved_amount = $3, invest_amount = $4, emergency_amount = $5, memo = $6
        where user_id = $1::uuid and period_key = $2`,
      [userId, periodKey, savedAmount, investAmount, emergencyAmount, memo],
    );
  } else {
    await sql(
      `insert into savings_logs
         (id, user_id, period_key, saved_amount, invest_amount, emergency_amount, memo)
       values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7)`,
      [
        randomUUID(),
        userId,
        periodKey,
        savedAmount,
        investAmount,
        emergencyAmount,
        memo,
      ],
    );
  }
  const deltaSaved = savedAmount - (prev?.savedAmount ?? 0);
  const deltaEmergency = emergencyAmount - (prev?.emergencyAmount ?? 0);
  await sql(
    `update user_settings set
        savings_goal_saved = greatest(0, savings_goal_saved + $2),
        emergency_saved = greatest(0, emergency_saved + $3),
        updated_at = now()
      where user_id = $1::uuid`,
    [userId, deltaSaved, deltaEmergency],
  );
  if (savedAmount > 0 || investAmount > 0 || emergencyAmount > 0) {
    await updatePaydayCheck(sub, {
      periodKey,
      savingsDone: savedAmount > 0 ? true : undefined,
      investDone: investAmount > 0 ? true : undefined,
      emergencyDone: emergencyAmount > 0 ? true : undefined,
    });
  }
}

/**
 * 모두의카드 후불교통 페이백 차감 기록.
 * 수입/지출 거래가 아니라 결제일 납부액에서만 빠지는 전용 원장이라
 * 생활비 예산·소비 통계는 건드리지 않는다.
 */
export async function addCardPayback(
  sub: string,
  input: {
    cardId?: unknown;
    amount?: unknown;
    monthKey?: unknown;
    date?: unknown;
    memo?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  await ensureCardPaybackSchema();
  const cardId = typeof input.cardId === "string" ? input.cardId.trim() : "";
  if (!cardId || !UUID_RE.test(cardId)) throw new Error("카드를 선택해 주세요.");
  const owned = await sql<{ id: string }>(
    `select id::text from cards
      where user_id = $1::uuid and id = $2::uuid
      limit 1`,
    [userId, cardId],
  );
  if (!owned[0]) throw new Error("카드를 선택해 주세요.");
  const amount = clampAmount(input.amount);
  const rawMonth = typeof input.monthKey === "string" ? input.monthKey.trim() : "";
  if (rawMonth && !isValidMonthKey(rawMonth)) {
    throw new Error("정산 월은 YYYY-MM 형식으로 입력해 주세요.");
  }
  const monthKey = rawMonth || todayKeyKst().slice(0, 7);
  const date = parseLocalDate(input.date);
  const memo = clampMemo(input.memo);
  await sql(
    `insert into card_paybacks (id, user_id, card_id, amount, month_key, date, memo)
     values ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7)`,
    [randomUUID(), userId, cardId, amount, monthKey, date, memo],
  );
}

export async function deleteCardPayback(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id || !UUID_RE.test(id)) throw new Error("페이백 내역을 찾을 수 없습니다.");
  await ensureCardPaybackSchema();
  const rows = await sql<{ id: string }>(
    `select id::text from card_paybacks
      where user_id = $1::uuid and id = $2::uuid
      limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("페이백 내역을 찾을 수 없습니다.");
  await sql(
    `delete from card_paybacks where user_id = $1::uuid and id = $2::uuid`,
    [userId, id],
  );
}

export async function addCard(
  sub: string,
  input: {
    name?: unknown;
    color?: unknown;
    monthLimit?: unknown;
    performanceTarget?: unknown;
    benefit?: unknown;
    billingDay?: unknown;
    statementAmount?: unknown;
    includeExpectedBill?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const name = clampName(input.name, 20, "카드 이름");
  const monthLimit =
    input.monthLimit == null ? 0 : clampAmount(input.monthLimit, true);
  const performanceTarget =
    input.performanceTarget == null
      ? 0
      : clampAmount(input.performanceTarget, true);
  const benefit = clampOptionalName(input.benefit, CARD_BENEFIT_MAX_LENGTH, "혜택");
  const billingDay = Math.max(0, Math.min(28, asInt(input.billingDay, 0)));
  const statementAmount =
    input.statementAmount == null ? 0 : clampAmount(input.statementAmount, true);
  const includeExpectedBill = asBool(input.includeExpectedBill);
  const existing = await loadCards(userId);
  const color = parseColor(
    input.color,
    CARD_COLORS[existing.length % CARD_COLORS.length]!,
  );
  try {
    await sql(
      `insert into cards
         (id, user_id, name, color, month_limit, performance_target, benefit,
          billing_day, statement_amount, include_expected_bill, sort_order)
       values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        randomUUID(),
        userId,
        name,
        color,
        monthLimit,
        performanceTarget,
        benefit,
        billingDay,
        statementAmount,
        includeExpectedBill,
        existing.length,
      ],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("같은 이름의 카드가 이미 있습니다.");
    }
    throw error;
  }
}

export async function updateCard(
  sub: string,
  input: {
    id?: string;
    name?: unknown;
    color?: unknown;
    monthLimit?: unknown;
    performanceTarget?: unknown;
    benefit?: unknown;
    billingDay?: unknown;
    statementAmount?: unknown;
    active?: unknown;
    includeExpectedBill?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id) throw new Error("카드를 선택해 주세요.");
  const rows = await sql<CardRow>(
    `select id::text, name, color, month_limit, performance_target, benefit,
            billing_day, statement_amount, include_expected_bill, sort_order, active
       from cards where user_id = $1::uuid and id = $2::uuid limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("카드를 찾을 수 없습니다.");
  const current = mapCard(rows[0]);
  const name =
    input.name == null ? current.name : clampName(input.name, 20, "카드 이름");
  const color = parseColor(input.color, current.color);
  const monthLimit =
    input.monthLimit == null
      ? current.monthLimit
      : clampAmount(input.monthLimit, true);
  const performanceTarget =
    input.performanceTarget == null
      ? current.performanceTarget
      : clampAmount(input.performanceTarget, true);
  const benefit =
    input.benefit == null
      ? current.benefit
      : clampOptionalName(input.benefit, CARD_BENEFIT_MAX_LENGTH, "혜택");
  const billingDay =
    input.billingDay == null
      ? current.billingDay
      : Math.max(0, Math.min(28, asInt(input.billingDay, 0)));
  const statementAmount =
    input.statementAmount == null
      ? current.statementAmount
      : clampAmount(input.statementAmount, true);
  const active = input.active == null ? current.active : Boolean(input.active);
  const includeExpectedBill =
    input.includeExpectedBill == null
      ? current.includeExpectedBill
      : asBool(input.includeExpectedBill);
  try {
    await sql(
      `update cards
          set name = $3, color = $4, month_limit = $5, performance_target = $6,
              benefit = $7, billing_day = $8, statement_amount = $9, active = $10,
              include_expected_bill = $11
        where user_id = $1::uuid and id = $2::uuid`,
      [
        userId,
        id,
        name,
        color,
        monthLimit,
        performanceTarget,
        benefit,
        billingDay,
        statementAmount,
        active,
        includeExpectedBill,
      ],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("같은 이름의 카드가 이미 있습니다.");
    }
    throw error;
  }
}

export async function deleteCard(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  const rows = await sql<{ id: string }>(
    `delete from cards
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("카드를 찾을 수 없습니다.");
}

export async function addSavingsGoal(
  sub: string,
  input: {
    name?: unknown;
    targetAmount?: unknown;
    savedAmount?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const name = clampName(input.name, 30, "저축 목표 이름");
  const targetAmount = clampAmount(input.targetAmount ?? 0, true);
  const savedAmount = clampAmount(input.savedAmount ?? 0, true);
  const count = await sql<{ n: string }>(
    `select count(*)::text as n from savings_goals where user_id = $1::uuid`,
    [userId],
  );
  if (asInt(count[0]?.n, 0) >= 12) {
    throw new Error("저축 목표는 12개까지 넣을 수 있습니다.");
  }
  const maxOrder = await sql<{ n: string }>(
    `select coalesce(max(sort_order), -1)::text as n
       from savings_goals where user_id = $1::uuid`,
    [userId],
  );
  await sql(
    `insert into savings_goals
       (id, user_id, name, target_amount, saved_amount, sort_order)
     values ($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    [
      randomUUID(),
      userId,
      name,
      targetAmount,
      savedAmount,
      asInt(maxOrder[0]?.n, -1) + 1,
    ],
  );
}

export async function updateSavingsGoal(
  sub: string,
  input: {
    id?: string;
    name?: unknown;
    targetAmount?: unknown;
    savedAmount?: unknown;
  },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const id = typeof input.id === "string" ? input.id : "";
  if (!id) throw new Error("저축 목표를 선택해 주세요.");
  const rows = await sql<SavingsGoalRow>(
    `select id::text, name, target_amount, saved_amount, sort_order
       from savings_goals
      where user_id = $1::uuid and id = $2::uuid
      limit 1`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("저축 목표를 찾을 수 없습니다.");
  const name =
    input.name == null ? rows[0].name : clampName(input.name, 30, "저축 목표 이름");
  const targetAmount =
    input.targetAmount == null
      ? Math.max(0, asInt(rows[0].target_amount, 0))
      : clampAmount(input.targetAmount, true);
  const savedAmount =
    input.savedAmount == null
      ? Math.max(0, asInt(rows[0].saved_amount, 0))
      : clampAmount(input.savedAmount, true);
  await sql(
    `update savings_goals
        set name = $3, target_amount = $4, saved_amount = $5
      where user_id = $1::uuid and id = $2::uuid`,
    [userId, id, name, targetAmount, savedAmount],
  );
}

export async function deleteSavingsGoal(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id) throw new Error("저축 목표를 선택해 주세요.");
  const rows = await sql<{ id: string }>(
    `delete from savings_goals
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("저축 목표를 찾을 수 없습니다.");
}

export function previewBuyImpact(
  weeklyLimit: number,
  spent: number,
  amount: number,
): { remainingAfter: number; status: LimitStatus } {
  const nextSpent = spent + amount;
  return {
    remainingAfter: weeklyLimit > 0 ? weeklyLimit - nextSpent : 0,
    status: limitStatus(nextSpent, weeklyLimit),
  };
}

const CHEER_PHOTO_DATA_URL_RE =
  /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

function parseCheerPhotoDataUrl(raw: unknown): string {
  if (typeof raw !== "string" || !CHEER_PHOTO_DATA_URL_RE.test(raw)) {
    throw new Error("이미지 파일을 선택해 주세요.");
  }
  if (raw.length > MAX_CHEER_PHOTO_DATA_URL_LENGTH) {
    throw new Error("사진 용량이 너무 큽니다.");
  }
  return raw;
}

export async function addCheerPhoto(
  sub: string,
  input: { dataUrl?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const dataUrl = parseCheerPhotoDataUrl(input.dataUrl);
  const count = await sql<{ n: string }>(
    `select count(*)::text as n from cheer_photos where user_id = $1::uuid`,
    [userId],
  );
  if (asInt(count[0]?.n, 0) >= MAX_CHEER_PHOTOS) {
    throw new Error(`응원 사진은 ${MAX_CHEER_PHOTOS}장까지 보관할 수 있습니다.`);
  }
  const maxOrder = await sql<{ n: string }>(
    `select coalesce(max(sort_order), -1)::text as n
       from cheer_photos where user_id = $1::uuid`,
    [userId],
  );
  await sql(
    `insert into cheer_photos (id, user_id, data_url, sort_order)
     values ($1::uuid, $2::uuid, $3, $4)`,
    [randomUUID(), userId, dataUrl, asInt(maxOrder[0]?.n, -1) + 1],
  );
}

export async function deleteCheerPhoto(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  if (!id) throw new Error("사진을 선택해 주세요.");
  const rows = await sql<{ id: string }>(
    `delete from cheer_photos
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("사진을 찾을 수 없습니다.");
}

export async function closeDay(
  sub: string,
  input: { date?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const date =
    typeof input.date === "string" && isDateKey(input.date)
      ? input.date
      : todayKeyKst();
  await sql(
    `insert into daily_recaps (user_id, date, closed_at)
     values ($1::uuid, $2, now())
     on conflict (user_id, date) do update set closed_at = now()`,
    [userId, date],
  );
}

export async function reopenDay(
  sub: string,
  input: { date?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const date =
    typeof input.date === "string" && isDateKey(input.date)
      ? input.date
      : todayKeyKst();
  await sql(
    `delete from daily_recaps where user_id = $1::uuid and date = $2`,
    [userId, date],
  );
}

export { addDaysKey, weekdayIndex };
