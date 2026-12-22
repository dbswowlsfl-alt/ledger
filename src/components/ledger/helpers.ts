import { formatManWon, formatWon } from "@/lib/money";
import { CHEER_QUOTE_MAX_LENGTH, CHEER_QUOTES_MAX_PER_TONE, DEFAULT_CHEER_QUOTES, RECAP_TONES, type RecapTone } from "@/lib/recap";
import { isLedgerDesktop, isLedgerPopupMode } from "@/lib/popup";
import { CATEGORY_BADGE, HIDDEN_EXPENSE_CATEGORY_NAMES, RESELL_LOSS_CATEGORY_NAME, type Category, type CategorySpend, type CheerQuotes, type Dashboard, type FoodBucket, type Transaction } from "@/lib/ledger-types";
import { daysInclusive, isDateKey, weekdayIndex } from "@/lib/time";

import { PostResult } from "./types";

export const JAR_COLORS = ["#E91E8C", "#22C55E", "#3D7EA6", "#C9842A", "#7A5EA7", "#4C8F8A"] as const;

export const QUICK_AMOUNTS = [10000, 50000, 100000] as const;

export const PREPAID_SOURCE_CHIPS = [
  "카카오뱅크",
  "토스",
  "월급통장",
  "부업수입",
  "현금/용돈",
] as const;

export const INSTALLMENT_OPTIONS: Array<{ months: number; label: string }> = [
  { months: 1, label: "일시불" },
  { months: 2, label: "2개월" },
  { months: 3, label: "3개월" },
  { months: 6, label: "6개월" },
  { months: 12, label: "12개월" },
];

export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export const LAST_CARD_KEY = "ledger-last-card";

export const BUCKET_OPTIONS: Array<{ id: FoodBucket | ""; label: string }> = [
  { id: "", label: "식비 아님" },
  { id: "meal", label: "밥" },
  { id: "drink", label: "카페음료" },
];

/** Electron 데스크톱 창일 때만 창 컨트롤(접기·닫기)을 노출한다. */
export function detectFramed(): boolean {
  if (typeof window === "undefined") return false;
  return isLedgerDesktop();
}

/** 모바일 홈 화면(PWA)·팝업 등 브라우저 크롬 없는 전체 화면 레이아웃용. 창 컨트롤과는 무관하다. */
export function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    isLedgerPopupMode() ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    window.matchMedia("(display-mode: borderless)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function money(amount: number, hide: boolean): string {
  return hide ? "••••" : formatWon(amount);
}

export function compactMoney(amount: number, hide: boolean): string {
  return hide ? "••••" : formatManWon(amount);
}

export function formatRatio(ratio: number): string {
  const pct = ratio * 100;
  if (pct > 0 && pct < 1) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}

export type MeterTone = "green" | "warn" | "over";

export function usedTone(value: number, max: number): MeterTone {
  if (max <= 0) return "green";
  const ratio = value / max;
  if (ratio >= 1) return "over";
  if (ratio >= 0.7) return "warn";
  return "green";
}

export function toneText(tone: MeterTone): string {
  if (tone === "over") return "tone-text-over";
  if (tone === "warn") return "tone-text-warn";
  return "tone-text-ok";
}

export function toneFill(tone: MeterTone): string {
  if (tone === "over") return "var(--ledger-tone-over)";
  if (tone === "warn") return "var(--ledger-tone-warn)";
  return "var(--ledger-tone-ok)";
}

export function toneSoft(tone: MeterTone): string {
  if (tone === "over") return "tone-soft-over";
  if (tone === "warn") return "tone-soft-warn";
  return "tone-soft-ok";
}

export function dailyAllowance(left: number, today: string, end: string): number {
  if (left <= 0) return 0;
  return Math.floor(left / Math.max(1, daysInclusive(today, end)));
}

export function statusClass(status: CategorySpend["status"]): string {
  if (status === "over") return "tone-text-over";
  if (status === "warn") return "tone-text-warn";
  if (status === "ok") return "tone-text-ok";
  return "tone-text-muted";
}

export function barClass(status: CategorySpend["status"]): string {
  if (status === "over") return "tone-fill-over";
  if (status === "warn") return "tone-fill-warn";
  return "tone-fill-ok";
}

export function paydayHint(
  settings: { payday: number },
  actualDate: string,
  adjusted: boolean,
): string {
  const nominal = `${settings.payday}일`;
  if (!adjusted) return nominal;
  const dayNum = Number(actualDate.slice(8));
  const weekday = WEEKDAYS[weekdayIndex(actualDate)] ?? "";
  return `${nominal} (주말·공휴일 보정 → ${dayNum}일 ${weekday})`;
}

export const CHEER_TONE_META: Record<RecapTone, { label: string; range: string }> = {
  zero: { label: "무지출", range: "0원" },
  light: { label: "소액", range: "1~9,999원" },
  moderate: { label: "적당", range: "10,000~49,999원" },
  high: { label: "과소비", range: "50,000원 이상" },
};

/** 구간별 편집 초안: 직접 저장한 문구가 있으면 그것, 없으면 기본 문구 풀. */
export function cheerQuoteDraftsFrom(
  custom: CheerQuotes | null | undefined,
): Record<RecapTone, string[]> {
  const out = {} as Record<RecapTone, string[]>;
  for (const tone of RECAP_TONES) {
    const list = custom?.[tone];
    out[tone] =
      Array.isArray(list) && list.length > 0
        ? [...list]
        : [...DEFAULT_CHEER_QUOTES[tone]];
  }
  return out;
}

export function cleanCheerQuoteDraft(line: string): string {
  return line.replace(/\s+/g, " ").trim().slice(0, CHEER_QUOTE_MAX_LENGTH);
}

export function cheerQuoteLinesDifferFromDefault(
  tone: RecapTone,
  lines: string[],
): boolean {
  const def = DEFAULT_CHEER_QUOTES[tone];
  if (lines.length !== def.length) return true;
  return lines.some((line, index) => line !== def[index]);
}

/** 편집 초안을 저장용 cheerQuotes 로: 빈 줄·중복은 제거하고, 기본값과 같으면 저장하지 않는다(기본 풀 사용). */
export function cheerQuotesFromDrafts(
  drafts: Record<RecapTone, string[]>,
): CheerQuotes {
  const out: CheerQuotes = {};
  for (const tone of RECAP_TONES) {
    const lines: string[] = [];
    for (const raw of drafts[tone]) {
      const line = cleanCheerQuoteDraft(raw);
      if (line && !lines.includes(line)) lines.push(line);
      if (lines.length >= CHEER_QUOTES_MAX_PER_TONE) break;
    }
    if (lines.length > 0 && cheerQuoteLinesDifferFromDefault(tone, lines)) {
      out[tone] = lines;
    }
  }
  return out;
}

/** 카드 결제일과 오늘 날짜로 다음 결제일이 속한 달(YYYY-MM)을 구한다. */
export function nextBillingMonthKey(today: string, billingDay: number): string {
  if (billingDay <= 0) return today.slice(0, 7);
  const [y, m] = today.split("-").map(Number);
  const thisMonth = `${y}-${String(m).padStart(2, "0")}-${String(billingDay).padStart(2, "0")}`;
  if (thisMonth >= today) return thisMonth.slice(0, 7);
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

/** 새 지출 입력 목록: 리셀 손실·쿠팡은 숨긴다. 저장된 기존 거래 조회·통계는 그대로 유지된다. */
export function selectableExpenseCategories(categories: Category[]): Category[] {
  const hidden = new Set<string>([
    RESELL_LOSS_CATEGORY_NAME,
    ...HIDDEN_EXPENSE_CATEGORY_NAMES,
  ]);
  return categories.filter((c) => c.kind === "expense" && !hidden.has(c.name));
}

/** 목록·달력·리캡 공통 표시: 사용처 · 품목 (한쪽만 있으면 그것만, 없으면 카테고리명). */
export function txTitle(tx: {
  memo: string;
  item?: string | null;
  categoryName: string;
}): string {
  const memo = (tx.memo ?? "").trim();
  const item = (tx.item ?? "").trim();
  if (memo && item) return `${memo} · ${item}`;
  return memo || item || tx.categoryName;
}

export function txAmountLabel(amount: number, hide: boolean): string {
  return hide ? "••••" : formatWon(amount);
}

export async function fetchDashboard(date: string): Promise<Dashboard> {
  const res = await fetch(`/api/ledger?date=${date}`);
  const data = (await res.json()) as Dashboard & { error?: string };
  if (!res.ok) {
    throw new Error(
      data.error === "login_required"
        ? "로그인이 필요합니다."
        : (data.error ?? "COTD를 불러오지 못했습니다."),
    );
  }
  return data;
}

export async function postLedger(
  body: Record<string, unknown>,
  date: string,
): Promise<PostResult> {
  const txDate =
    typeof body.date === "string" && isDateKey(body.date) ? body.date : date;
  const res = await fetch("/api/ledger", {
    method: "POST",
    headers: { "content-type": "application/json" },
    // body.date 는 기록 자체의 날짜(모달에서 고른 날짜 포함), viewDate 는 돌려받을 대시보드 날짜.
    body: JSON.stringify({ ...body, date: txDate, viewDate: date }),
  });
  const data = (await res.json()) as PostResult & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "저장하지 못했습니다.");
  return data;
}

export const CATEGORY_COLOR_PALETTE = [
  { label: "피치", color: "#E07A3D" },
  { label: "버터", color: "#C9842A" },
  { label: "스카이", color: "#3D7EA6" },
  { label: "라벤더", color: "#7A5EA7" },
  { label: "민트", color: "#2F9E6B" },
  { label: "코럴", color: "#D4533E" },
  { label: "세이지", color: "#5B8068" },
  { label: "슬레이트", color: "#5B6B73" },
  { label: "웜 샌드", color: "#B08A5A" },
  { label: "티얼", color: "#4C8F8A" },
] as const;

export function parseHexColor(color: string | null | undefined): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color ?? "");
  if (!match) return null;
  const value = parseInt(match[1]!, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

export function hslToHex(h: number, s: number, l: number): string {
  const hueToRgb = (offset: number) => {
    const k = (offset + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return `#${[hueToRgb(0), hueToRgb(8), hueToRgb(4)]
    .map((channel) =>
      Math.round(channel * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`.toUpperCase();
}

/** 카테고리 기본색을 파스텔 배경과 읽기 쉬운 진한 글자색으로 파생한다. */
export function categoryTone(color: string | null | undefined): { bg: string; fg: string } {
  const rgb = parseHexColor(color);
  if (!rgb) return { bg: "#F2F4F6", fg: "#4E5968" };
  const [h, s] = rgbToHsl(...rgb);
  const bgS = Math.min(0.82, Math.max(0.18, s * 1.05 + 0.08));
  const fgS = Math.min(0.6, Math.max(0.22, s * 0.9 + 0.05));
  return {
    bg: hslToHex(h, bgS, 0.9),
    fg: hslToHex(h, fgS, 0.38),
  };
}

export function nearestPaletteColor(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) return CATEGORY_COLOR_PALETTE[0].color;
  let nearest: string = CATEGORY_COLOR_PALETTE[0].color;
  let best = Number.POSITIVE_INFINITY;
  for (const option of CATEGORY_COLOR_PALETTE) {
    const other = parseHexColor(option.color);
    if (!other) continue;
    const distance =
      (rgb[0] - other[0]) ** 2 + (rgb[1] - other[1]) ** 2 + (rgb[2] - other[2]) ** 2;
    if (distance < best) {
      best = distance;
      nearest = option.color;
    }
  }
  return nearest;
}

export function categoryBadge(name: string, color?: string | null) {
  const mapped = CATEGORY_BADGE[name];
  const mark = mapped?.mark ?? (name.slice(0, 1) || "·");
  if (color && parseHexColor(color)) {
    return { mark, ...categoryTone(color) };
  }
  return mapped ?? { mark, bg: "#F2F4F6", fg: "#4E5968" };
}

export const BENEFIT_CHIP_TONES = [
  "bg-[#E7F5EE] text-[#1B7F5B] dark:bg-[#163528] dark:text-[#8EE0B8]",
  "bg-[#E9F2FC] text-[#2C6BA8] dark:bg-[#16283D] dark:text-[#98C5F3]",
  "bg-[#FFF3E2] text-[#A96518] dark:bg-[#3A2C18] dark:text-[#F0BC7B]",
  "bg-[#F2ECFB] text-[#6C4CA8] dark:bg-[#2A213D] dark:text-[#C9B2F3]",
  "bg-[#FDECF0] text-[#B34260] dark:bg-[#3B2029] dark:text-[#F2A2B5]",
] as const;

export function frequentPresets(items: Transaction[]): Transaction[] {
  const byKey = new Map<
    string,
    { item: Transaction; count: number; firstIndex: number }
  >();
  items.forEach((item, index) => {
    if (item.type !== "expense" || item.excludedFromBudget) return;
    const key = `${item.categoryId}|${item.amount}|${item.memo}|${item.item}`;
    const found = byKey.get(key);
    if (found) {
      found.count += 1;
    } else {
      byKey.set(key, { item, count: 1, firstIndex: index });
    }
  });
  return [...byKey.values()]
    .sort((a, b) => b.count - a.count || a.firstIndex - b.firstIndex)
    .slice(0, 6)
    .map((entry) => entry.item);
}

export function lastCardId(dash: Dashboard): string {
  if (typeof window === "undefined") return "";
  const last = window.localStorage.getItem(LAST_CARD_KEY) ?? "";
  const cards = dash.cards ?? [];
  if (cards.some((card) => card.active && card.id === last)) return last;
  return cards.find((card) => card.active)?.id ?? "";
}
