const KST = "Asia/Seoul";

export const KR_HOLIDAY_NAMES: Readonly<Record<string, string>> = {
  // ---------------------------- 2026 (병오년) ----------------------------
  "2026-01-01": "신정",
  "2026-02-16": "설날 연휴",
  "2026-02-17": "설날",
  "2026-02-18": "설날 연휴",
  "2026-03-01": "삼일절",
  "2026-03-02": "대체공휴일(삼일절)",
  "2026-05-01": "노동절",
  "2026-05-05": "어린이날",
  "2026-05-24": "부처님오신날",
  "2026-05-25": "대체공휴일(부처님오신날)",
  "2026-06-03": "전국동시지방선거",
  "2026-06-06": "현충일",
  "2026-07-17": "제헌절",
  "2026-08-15": "광복절",
  "2026-08-17": "대체공휴일(광복절)",
  "2026-09-24": "추석 연휴",
  "2026-09-25": "추석",
  "2026-09-26": "추석 연휴",
  "2026-10-03": "개천절",
  "2026-10-05": "대체공휴일(개천절)",
  "2026-10-09": "한글날",
  "2026-12-25": "성탄절",

  // ---------------------------- 2027 (정미년) ----------------------------
  "2027-01-01": "신정",
  "2027-02-06": "설날 연휴",
  "2027-02-07": "설날",
  "2027-02-08": "설날 연휴",
  "2027-02-09": "대체공휴일(설날)",
  "2027-03-01": "삼일절",
  "2027-05-01": "노동절",
  "2027-05-03": "대체공휴일(노동절)",
  "2027-05-05": "어린이날",
  "2027-05-13": "부처님오신날",
  "2027-06-06": "현충일",
  "2027-07-17": "제헌절",
  "2027-07-19": "대체공휴일(제헌절)",
  "2027-08-15": "광복절",
  "2027-08-16": "대체공휴일(광복절)",
  "2027-09-14": "추석 연휴",
  "2027-09-15": "추석",
  "2027-09-16": "추석 연휴",
  "2027-10-03": "개천절",
  "2027-10-04": "대체공휴일(개천절)",
  "2027-10-09": "한글날",
  "2027-10-11": "대체공휴일(한글날)",
  "2027-12-25": "성탄절",
  "2027-12-27": "대체공휴일(성탄절)",

  // ---------------------------- 2028 (무신년) ----------------------------
  "2028-01-01": "신정",
  "2028-01-26": "설날 연휴",
  "2028-01-27": "설날",
  "2028-01-28": "설날 연휴",
  "2028-03-01": "삼일절",
  "2028-04-12": "국회의원선거",
  "2028-05-01": "노동절",
  "2028-05-02": "부처님오신날",
  "2028-05-05": "어린이날",
  "2028-06-06": "현충일",
  "2028-07-17": "제헌절",
  "2028-08-15": "광복절",
  "2028-10-02": "추석 연휴",
  "2028-10-03": "추석·개천절",
  "2028-10-04": "추석 연휴",
  "2028-10-05": "대체공휴일(추석·개천절)",
  "2028-10-09": "한글날",
  "2028-12-25": "성탄절",
};

const KR_HOLIDAY_SET: ReadonlySet<string> = new Set(Object.keys(KR_HOLIDAY_NAMES));

/** YYYY-MM-DD 가 대한민국 법정공휴일(대체공휴일 포함)인지. */
export function isKoreanHoliday(dateKey: string): boolean {
  return KR_HOLIDAY_SET.has(dateKey);
}

/** 공휴일 이름. 공휴일이 아니면 null. */
export function koreanHolidayName(dateKey: string): string | null {
  return KR_HOLIDAY_NAMES[dateKey] ?? null;
}


export function todayKeyKst(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: KST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatKoreanDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!, 12));
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(utc);
}

export function formatKoreanDateShort(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!, 12));
  const weekday = new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    weekday: "short",
  }).format(utc);
  return `${m}.${String(d).padStart(2, "0")} (${weekday})`;
}

export function formatNowKstHms(date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KST,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatClockKst(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KST,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m! - 1 &&
    utc.getUTCDate() === d
  );
}

export function addDaysKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + days, 12));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(utc.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function monthKeyFromDate(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function isValidMonthKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function clampMonthKey(value: unknown, fallback = "2027-01"): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (isValidMonthKey(trimmed)) {
      const year = Number(trimmed.slice(0, 4));
      if (year >= 2000 && year <= 2100) return trimmed;
    }
  }
  return fallback;
}

export function monthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return `${y}년 ${m}월`;
}

export function daysBetweenKeys(from: string, to: string): number {
  const [ys, ms, ds] = from.split("-").map(Number);
  const [ye, me, de] = to.split("-").map(Number);
  return Math.round(
    (Date.UTC(ye!, me! - 1, de!) - Date.UTC(ys!, ms! - 1, ds!)) / 86_400_000,
  );
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function clampMonthStartDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(28, Math.max(1, Math.floor(day)));
}

/** 월급날(1~31일). 말일(29~31일)도 고를 수 있고, 짧은 달은 paydayForMonth가 그 달 말일로 보정한다. */
export function clampPaydayDay(day: number): number {
  if (!Number.isFinite(day)) return 10;
  return Math.min(31, Math.max(1, Math.floor(day)));
}

/** Inclusive KST date range for the budget month that contains dateKey. */
export function budgetMonthRange(
  dateKey: string,
  monthStartDay: number,
): { start: string; end: string; label: string } {
  const startDay = clampMonthStartDay(monthStartDay);
  const [y, m, d] = dateKey.split("-").map(Number);
  let year = y!;
  let month = m!;
  if (d! < startDay) {
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  const start = `${year}-${String(month).padStart(2, "0")}-${String(startDay).padStart(2, "0")}`;
  let endYear = year;
  let endMonth = month + 1;
  if (endMonth > 12) {
    endMonth = 1;
    endYear += 1;
  }
  const nextStart = `${endYear}-${String(endMonth).padStart(2, "0")}-${String(startDay).padStart(2, "0")}`;
  const end = addDaysKey(nextStart, -1);
  const label = `${year}년 ${month}월`;
  return { start, end, label };
}

export function previousBudgetMonthRange(
  dateKey: string,
  monthStartDay: number,
): { start: string; end: string; label: string } {
  const current = budgetMonthRange(dateKey, monthStartDay);
  return budgetMonthRange(addDaysKey(current.start, -1), monthStartDay);
}

export function weekdayIndex(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, 12)).getUTCDay();
}

export function clampWeekStartDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(6, Math.max(0, Math.floor(day)));
}

export type PaydayInfo = {
  nominalDate: string;
  actualDate: string;
  adjusted: boolean;
  weekday: number;
  /** 주말(토·일)이 아니라 공휴일(대체공휴일 포함) 때문에 보정됐는지. */
  holidayAdjusted: boolean;
};

function isNonBusinessDay(dateKey: string): boolean {
  const weekday = weekdayIndex(dateKey);
  return weekday === 0 || weekday === 6 || isKoreanHoliday(dateKey);
}

/**
 * Payday for a calendar month (monthIndex is 0-based). When the payday lands on
 * a weekend or a Korean public holiday (including substitute holidays) it is
 * moved back to the previous business day (the usual bank deposit day).
 */
export function paydayForMonth(
  year: number,
  monthIndex: number,
  paydayDay: number,
): PaydayInfo {
  const requested = clampPaydayDay(paydayDay);
  // 31일처럼 그 달에 없는 날짜는 그 달 마지막 날로 본다.
  const day = Math.min(requested, daysInMonth(year, monthIndex));
  const month = String(monthIndex + 1).padStart(2, "0");
  const nominalDate = `${year}-${month}-${String(day).padStart(2, "0")}`;
  let actualDate = nominalDate;
  // Guard against a hypothetical long holiday run; 10 days back is plenty.
  for (let i = 0; i < 10 && isNonBusinessDay(actualDate); i += 1) {
    actualDate = addDaysKey(actualDate, -1);
  }
  const adjusted = actualDate !== nominalDate;
  const nominalWeekday = weekdayIndex(nominalDate);
  return {
    nominalDate,
    actualDate,
    adjusted,
    weekday: weekdayIndex(actualDate),
    holidayAdjusted:
      adjusted && nominalWeekday !== 0 && nominalWeekday !== 6 && isKoreanHoliday(nominalDate),
  };
}

/** Next payday on or after today, applying the weekend/holiday adjustment. */
export function nextPayday(
  today: string,
  paydayDay: number,
): PaydayInfo & { daysUntil: number } {
  const [y, m] = today.split("-").map(Number);
  let info = paydayForMonth(y!, m! - 1, paydayDay);
  if (info.actualDate < today) {
    let nextYear = y!;
    let nextMonth = m! + 1;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    info = paydayForMonth(nextYear, nextMonth - 1, paydayDay);
  }
  return { ...info, daysUntil: daysBetweenKeys(today, info.actualDate) };
}

export function weekRange(
  dateKey: string,
  weekStartDay: number,
): { start: string; end: string } {
  const startDay = clampWeekStartDay(weekStartDay);
  const weekday = weekdayIndex(dateKey);
  const delta = (weekday - startDay + 7) % 7;
  const start = addDaysKey(dateKey, -delta);
  return { start, end: addDaysKey(start, 6) };
}

export function previousWeekRange(
  dateKey: string,
  weekStartDay: number,
): { start: string; end: string } {
  const current = weekRange(dateKey, weekStartDay);
  return weekRange(addDaysKey(current.start, -1), weekStartDay);
}

export function daysInclusive(start: string, end: string): number {
  const [ys, ms, ds] = start.split("-").map(Number);
  const [ye, me, de] = end.split("-").map(Number);
  const a = Date.UTC(ys!, ms! - 1, ds!);
  const b = Date.UTC(ye!, me! - 1, de!);
  return Math.floor((b - a) / 86_400_000) + 1;
}

export function calendarGrid(year: number, monthIndex: number): Array<string | null> {
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const count = daysInMonth(year, monthIndex);
  const cells: Array<string | null> = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
  for (let d = 1; d <= count; d += 1) {
    cells.push(
      `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    );
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}
