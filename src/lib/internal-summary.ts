import { sql } from "@/lib/db";
import { formatWon } from "@/lib/money";
import {
  addDaysKey,
  daysInclusive,
  isDateKey,
  monthKeyFromDate,
  paydayForMonth,
  todayKeyKst,
  weekRange,
} from "@/lib/time";

/**
 * AI 연동용 읽기 전용 요약 (personal-os-spec v4 · §5)
 *
 * - DB 쓰기 없음: SELECT 만 수행한다 (ensureUserDefaults 같은 시드 쓰기 금지).
 * - 모든 날짜는 KST YYYY-MM-DD.
 * - 화면 날짜(viewDate)와 무관하게 요청한 from~to 구간만 계산한다.
 */

export const SUMMARY_APP = "cotd";
export const SUMMARY_TIMEZONE = "Asia/Seoul";
export const SUMMARY_MAX_RANGE_DAYS = 366;

export type SummaryTag = "no_spend" | "payday" | "over_limit" | "resist";

export type SummaryDay = {
  date: string;
  tags: SummaryTag[];
  metrics: {
    spend_krw: number;
    income_krw: number;
    excluded_spend_krw: number;
  };
  highlights: string[];
};

export type InternalSummary = {
  app: typeof SUMMARY_APP;
  timezone: typeof SUMMARY_TIMEZONE;
  from: string;
  to: string;
  days: SummaryDay[];
};

type SettingsRow = {
  payday: number | string;
  week_start_day: number | string;
  budget_start_month: string;
};

type TxRow = {
  date: string;
  type: string;
  amount: number | string;
  excluded_from_budget: boolean;
  memo: string;
  item: string | null;
  category_id: string;
  category_name: string;
};

type ResistRow = {
  date: string;
  amount: number | string;
};

type CategoryLimitRow = {
  id: string;
  weekly_limit: number | string;
};

export function validateSummaryRange(
  fromRaw: string | null,
  toRaw: string | null,
): { ok: true; from: string; to: string } | { ok: false; error: string } {
  const from = (fromRaw ?? "").trim();
  const to = (toRaw ?? "").trim();
  if (!from || !to || !isDateKey(from) || !isDateKey(to)) {
    return { ok: false, error: "invalid_range" };
  }
  if (from > to) {
    return { ok: false, error: "invalid_range" };
  }
  if (daysInclusive(from, to) > SUMMARY_MAX_RANGE_DAYS) {
    return { ok: false, error: "range_too_large" };
  }
  return { ok: true, from, to };
}

export async function buildInternalSummary(
  userId: string,
  from: string,
  to: string,
): Promise<InternalSummary> {
  // 주간 한도 판정을 위해 from 이전 최대 6일까지 함께 읽는다 (읽기 전용).
  const queryStart = addDaysKey(from, -6);

  const [settingsRows, txRows, resistRows, limitRows, firstRecordRows] =
    await Promise.all([
      sql<SettingsRow>(
        `select payday, week_start_day, budget_start_month
           from user_settings
          where user_id = $1::uuid
          limit 1`,
        [userId],
      ),
      sql<TxRow>(
        `select t.date,
                t.type,
                t.amount,
                t.excluded_from_budget,
                t.memo,
                t.item,
                t.category_id::text as category_id,
                coalesce(c.name, '기타') as category_name
           from transactions t
           left join categories c on c.id = t.category_id
          where t.user_id = $1::uuid
            and t.date >= $2
            and t.date <= $3
          order by t.date asc, t.created_at asc`,
        [userId, queryStart, to],
      ),
      sql<ResistRow>(
        `select date, amount
           from resist_logs
          where user_id = $1::uuid
            and date >= $2
            and date <= $3
          order by date asc, created_at asc`,
        [userId, from, to],
      ),
      sql<CategoryLimitRow>(
        `select id::text as id, weekly_limit
           from categories
          where user_id = $1::uuid
            and kind = 'expense'
            and weekly_limit > 0`,
        [userId],
      ),
      sql<{ d: string | null }>(
        `select min(date) as d from transactions where user_id = $1::uuid`,
        [userId],
      ),
    ]);

  const settings = settingsRows[0];
  const paydayDay = Number(settings?.payday ?? 10) || 10;
  const weekStartDay = Number(settings?.week_start_day ?? 1) || 0;
  const budgetStartMonth = String(settings?.budget_start_month ?? "2027-01");
  const firstRecordDate = firstRecordRows[0]?.d
    ? String(firstRecordRows[0].d).slice(0, 10)
    : null;
  const realToday = todayKeyKst();

  const weekStartCache = new Map<string, string>();
  function weekStartFor(date: string): string {
    let cached = weekStartCache.get(date);
    if (!cached) {
      cached = weekRange(date, weekStartDay).start;
      weekStartCache.set(date, cached);
    }
    return cached;
  }

  const txByDate = new Map<string, TxRow[]>();
  for (const row of txRows) {
    const key = String(row.date).slice(0, 10);
    const list = txByDate.get(key);
    if (list) list.push(row);
    else txByDate.set(key, [row]);
  }
  const resistByDate = new Map<string, ResistRow[]>();
  for (const row of resistRows) {
    const key = String(row.date).slice(0, 10);
    const list = resistByDate.get(key);
    if (list) list.push(row);
    else resistByDate.set(key, [row]);
  }

  function weeklySpendThrough(categoryId: string, date: string): number {
    const start = weekStartFor(date);
    let sum = 0;
    for (let d = start; d <= date; d = addDaysKey(d, 1)) {
      const list = txByDate.get(d);
      if (!list) continue;
      for (const tx of list) {
        if (
          tx.type === "expense" &&
          !tx.excluded_from_budget &&
          tx.category_id === categoryId
        ) {
          sum += Number(tx.amount) || 0;
        }
      }
    }
    return sum;
  }

  const days: SummaryDay[] = [];
  for (let date = from; date <= to; date = addDaysKey(date, 1)) {
    const dayTxs = txByDate.get(date) ?? [];
    let spend = 0;
    let income = 0;
    let excludedSpend = 0;
    const categoryTotals = new Map<string, number>();

    for (const tx of dayTxs) {
      const amount = Number(tx.amount) || 0;
      if (tx.type === "expense") {
        if (tx.excluded_from_budget) {
          excludedSpend += amount;
        } else {
          spend += amount;
          const name = tx.category_name || "기타";
          categoryTotals.set(name, (categoryTotals.get(name) ?? 0) + amount);
        }
      } else if (tx.type === "income" && !tx.excluded_from_budget) {
        income += amount;
      }
    }

    const hasAnyExpense = dayTxs.some((tx) => tx.type === "expense");
    const noSpend =
      date <= realToday &&
      firstRecordDate !== null &&
      date >= firstRecordDate &&
      !hasAnyExpense;

    const paydayInfo = paydayForMonth(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)) - 1,
      paydayDay,
    );
    const isPayday = paydayInfo.actualDate === date;

    const budgetActive = monthKeyFromDate(date) >= budgetStartMonth;
    let overLimit = false;
    if (budgetActive) {
      for (const cat of limitRows) {
        const limit = Number(cat.weekly_limit) || 0;
        if (limit <= 0) continue;
        if (weeklySpendThrough(cat.id, date) > limit) {
          overLimit = true;
          break;
        }
      }
    }

    const dayResists = resistByDate.get(date) ?? [];
    const hasResist = dayResists.length > 0;

    const tags: SummaryTag[] = [];
    if (noSpend) tags.push("no_spend");
    if (isPayday) tags.push("payday");
    if (overLimit) tags.push("over_limit");
    if (hasResist) tags.push("resist");

    const highlights: string[] = [];
    if (spend > 0) {
      const top = [...categoryTotals.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top) {
        highlights.push(`지출 ${formatWon(spend)} · ${top[0]} ${formatWon(top[1])}`);
      } else {
        highlights.push(`지출 ${formatWon(spend)}`);
      }
    }
    if (income > 0) highlights.push(`수입 ${formatWon(income)}`);
    if (excludedSpend > 0) {
      highlights.push(`예산 제외 지출 ${formatWon(excludedSpend)}`);
    }
    if (hasResist) {
      const resistSum = dayResists.reduce(
        (sum, row) => sum + (Number(row.amount) || 0),
        0,
      );
      highlights.push(`참음 ${dayResists.length}건 ${formatWon(resistSum)}`);
    }
    if (isPayday) highlights.push("월급날");
    if (noSpend) highlights.push("무지출");
    if (overLimit) highlights.push("주간 한도 초과");

    days.push({
      date,
      tags,
      metrics: {
        spend_krw: spend,
        income_krw: income,
        excluded_spend_krw: excludedSpend,
      },
      highlights,
    });
  }

  return {
    app: SUMMARY_APP,
    timezone: SUMMARY_TIMEZONE,
    from,
    to,
    days,
  };
}
