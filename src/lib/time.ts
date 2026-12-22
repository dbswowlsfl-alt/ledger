const KST = "Asia/Seoul";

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
};

/**
 * Payday for a calendar month (monthIndex is 0-based). When the payday lands on
 * a weekend it is moved back to the previous Friday, the usual bank deposit day.
 */
export function paydayForMonth(
  year: number,
  monthIndex: number,
  paydayDay: number,
): PaydayInfo {
  const day = clampMonthStartDay(paydayDay);
  const month = String(monthIndex + 1).padStart(2, "0");
  const nominalDate = `${year}-${month}-${String(day).padStart(2, "0")}`;
  const nominalWeekday = weekdayIndex(nominalDate);
  const shift = nominalWeekday === 6 ? -1 : nominalWeekday === 0 ? -2 : 0;
  const actualDate = shift === 0 ? nominalDate : addDaysKey(nominalDate, shift);
  return {
    nominalDate,
    actualDate,
    adjusted: shift !== 0,
    weekday: weekdayIndex(actualDate),
  };
}

/** Next payday on or after today, applying the weekend adjustment. */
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
