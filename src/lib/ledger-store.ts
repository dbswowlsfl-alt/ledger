import { randomUUID } from "node:crypto";
import { accountIdFromSub } from "@/lib/account-store";
import { CARD_BENEFIT_MAX_LENGTH } from "@/lib/benefit-tags";
import { sql, withTransaction } from "@/lib/db";
import {
  MAX_INSTALLMENT_MONTHS,
  addMonthsKey,
  clampInstallmentMonths,
  summarizeCardBill,
  type BillingTx,
} from "@/lib/installment";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_INVEST_NAME,
  SALARY_CATEGORY_NAME,
  SIDE_INCOME_CATEGORY_NAME,
  CARD_COLORS,
  type CardAccount,
  type CardSpend,
  type Category,
  type CategorySpend,
  type CheerPhoto,
  type DailyRecap,
  type Dashboard,
  type DiagnosisBar,
  type FixedCost,
  type FoodBucket,
  type FoodGroup,
  type LimitStatus,
  type PaydayCheck,
  type ResistLog,
  type SavingsGoal,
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
} from "@/lib/recap";
import {
  addDaysKey,
  budgetMonthRange,
  calendarGrid,
  clampMonthKey,
  clampMonthStartDay,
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
  is_reward: boolean | string;
  excluded_from_budget: boolean | string;
  card_id: string | null;
  card_name: string | null;
  prepaid: boolean | string;
  prepaid_source: string;
  prepaid_at: string | Date | null;
  installment_months: number | string;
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

function mapSettings(row: SettingsRow | undefined): UserSettings {
  const investName = (row?.invest_name ?? DEFAULT_INVEST_NAME).trim();
  return {
    monthStartDay: clampMonthStartDay(asInt(row?.month_start_day, 1)),
    weekStartDay: clampWeekStartDay(asInt(row?.week_start_day, 1)),
    payday: clampMonthStartDay(asInt(row?.payday, 25)),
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
    isReward: asBool(row.is_reward),
    excludedFromBudget: asBool(row.excluded_from_budget),
    cardId: row.card_id,
    cardName: row.card_name,
    prepaid: asBool(row.prepaid),
    prepaidSource: (row.prepaid_source ?? "").trim(),
    prepaidAt: row.prepaid_at ? isoFromDb(row.prepaid_at) : null,
    installmentMonths: clampInstallmentMonths(row.installment_months),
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
            existing_savings_amount, existing_savings_note, budget_start_month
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
            t.memo, t.is_reward, t.excluded_from_budget, t.card_id::text, cards.name as card_name,
            t.prepaid, t.prepaid_source, t.prepaid_at, t.installment_months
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
        and t.excluded_from_budget = false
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
    `select id::text, date, amount, memo
       from resist_logs
      where user_id = $1::uuid and date >= $2 and date <= $3
      order by date desc, created_at desc`,
    [userId, start, end],
  );
  return rows.map((row) => ({
    id: row.id,
    date: row.date.slice(0, 10),
    amount: asInt(row.amount, 0),
    memo: row.memo ?? "",
  }));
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
): CardSpend[] {
  return cards
    .filter((card) => card.active)
    .map((card) => {
      const cardMonthItems = monthItems.filter(
        (t) => t.type === "expense" && countable(t) && t.cardId === card.id,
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
      const dueDate =
        card.billingDay > 0 ? nextBillingDate(today, card.billingDay) : "";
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
        expectedIncluded: bill.expectedIncluded,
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
  const today = dateKey && isDateKey(dateKey) ? dateKey : todayKeyKst();
  const settings = await loadSettings(userId);
  const categories = await loadCategories(userId);
  const week = weekRange(today, settings.weekStartDay);
  const prevWeek = previousWeekRange(today, settings.weekStartDay);
  const month = budgetMonthRange(today, settings.monthStartDay);
  const prevMonth = previousBudgetMonthRange(today, settings.monthStartDay);
  // Before the configured start month we stay in warm-up record mode:
  // spending is recorded normally, but budget/limit warnings stay off.
  const budgetActive = monthKeyFromDate(today) >= settings.budgetStartMonth;

  const rangeStart = [week.start, prevWeek.start, month.start, prevMonth.start].sort()[0]!;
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
  ]);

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
  let noSpendDays = 0;
  for (let date = month.start; date <= today; date = addDaysKey(date, 1)) {
    const spent = monthItems
      .filter((t) => t.type === "expense" && countable(t) && t.date === date)
      .reduce((s, t) => s + t.amount, 0);
    if (spent === 0) noSpendDays += 1;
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
    cardMonthTotal,
    unassignedCardSpend,
    resists,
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
    isReward?: unknown;
    excludedFromBudget?: unknown;
    prepaid?: unknown;
    prepaidSource?: unknown;
    installmentMonths?: unknown;
  },
): Promise<Transaction> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const date = typeof input.date === "string" && isDateKey(input.date)
    ? input.date
    : todayKeyKst();
  const type: TxType = input.type === "income" ? "income" : "expense";
  const amount = clampAmount(input.amount);
  const categoryId = typeof input.categoryId === "string" ? input.categoryId : "";
  const memo = clampMemo(input.memo);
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
        and card_id is not distinct from $7::uuid
        and excluded_from_budget = $8
      limit 1`,
    [
      userId,
      date,
      type,
      amount,
      category.id,
      memo,
      card?.id ?? null,
      excludedFromBudget,
    ],
  );
  if (dup[0]) throw new Error("같은 내역이 이미 있습니다.");

  const id = randomUUID();
  await sql(
    `insert into transactions
       (id, user_id, date, type, amount, category_id, memo, is_reward, card_id, excluded_from_budget,
        prepaid, prepaid_source, prepaid_at, installment_months)
     values ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, $7, $8, $9::uuid, $10, $11, $12, $13, $14)`,
    [
      id,
      userId,
      date,
      type,
      amount,
      category.id,
      memo,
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
    isReward,
    excludedFromBudget,
    cardId: card?.id ?? null,
    cardName: card?.name ?? null,
    prepaid,
    prepaidSource,
    prepaidAt,
    installmentMonths,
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
  const existing = await sql<{
    id: string;
    prepaid: boolean | string;
    prepaid_source: string;
    prepaid_at: string | Date | null;
    installment_months: number | string;
  }>(
    `select id::text, prepaid, prepaid_source, prepaid_at, installment_months
       from transactions
      where user_id = $1::uuid and id = $2::uuid
      limit 1`,
    [userId, id],
  );
  if (!existing[0]) throw new Error("내역을 찾을 수 없습니다.");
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
        and card_id is not distinct from $7::uuid
        and excluded_from_budget = $8
        and id <> $9::uuid
      limit 1`,
    [
      userId,
      date,
      type,
      amount,
      category.id,
      memo,
      card?.id ?? null,
      excludedFromBudget,
      id,
    ],
  );
  if (dup[0]) throw new Error("같은 내역이 이미 있습니다.");
  await sql(
    `update transactions
        set date = $3, type = $4, amount = $5, category_id = $6::uuid,
            memo = $7, is_reward = $8, card_id = $9::uuid,
            excluded_from_budget = $10, prepaid = $11, prepaid_source = $12,
            prepaid_at = $13, installment_months = $14
      where user_id = $1::uuid and id = $2::uuid`,
    [
      userId,
      id,
      date,
      type,
      amount,
      category.id,
      memo,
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
  const rows = await sql<{ id: string }>(
    `delete from transactions
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("내역을 찾을 수 없습니다.");
}

export async function updateSettings(
  sub: string,
  input: Partial<UserSettings>,
): Promise<UserSettings> {
  const userId = userIdFromSub(sub);
  await ensureUserDefaults(userId);
  const current = await loadSettings(userId);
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
        : clampMonthStartDay(Number(input.payday)),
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
  input: { date?: string; amount?: unknown; memo?: unknown },
): Promise<void> {
  const userId = userIdFromSub(sub);
  const date =
    typeof input.date === "string" && isDateKey(input.date)
      ? input.date
      : todayKeyKst();
  const amount = clampAmount(input.amount);
  const memo = clampMemo(input.memo);
  await sql(
    `insert into resist_logs (id, user_id, date, amount, memo)
     values ($1::uuid, $2::uuid, $3, $4, $5)`,
    [randomUUID(), userId, date, amount, memo],
  );
}

export async function deleteResist(sub: string, id: string): Promise<void> {
  const userId = userIdFromSub(sub);
  const rows = await sql<{ id: string }>(
    `delete from resist_logs
      where user_id = $1::uuid and id = $2::uuid
      returning id::text`,
    [userId, id],
  );
  if (!rows[0]) throw new Error("참은 기록을 찾을 수 없습니다.");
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
    throw new Error("응원 사진은 10장까지 보관할 수 있습니다.");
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
