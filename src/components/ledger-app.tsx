"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  ClipboardPaste,
  Coins,
  CreditCard,
  HandCoins,
  Heart,
  ImagePlus,
  Minus,
  Moon,
  Package,
  Pin,
  Plus,
  ArrowRight,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Shuffle,
  Sparkles,
  SunMedium,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { AuthGate } from "@/components/auth-gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatManWon,
  formatManWonInput,
  formatWon,
  formatWonInput,
  formatWonNumber,
  parseManWonInput,
  parseWonInput,
  toManWonInput,
} from "@/lib/money";
import { CARD_BENEFIT_MAX_LENGTH, splitBenefitTags } from "@/lib/benefit-tags";
import {
  firstInstallmentAmount,
  splitInstallment,
} from "@/lib/installment";
import { parseCardSmsForLedger } from "@/lib/card-sms";
import { fileToCheerPhotoDataUrl } from "@/lib/photo";
import {
  CHEER_QUOTE_MAX_LENGTH,
  CHEER_QUOTES_MAX_PER_TONE,
  DEFAULT_CHEER_QUOTES,
  MAX_CHEER_PHOTO_DATA_URL_LENGTH,
  MAX_CHEER_PHOTOS,
  RECAP_TONES,
  cheerForSpend,
  summarizeDay,
  type RecapTone,
} from "@/lib/recap";
import {
  isLedgerDesktop,
  isLedgerPopupMode,
  notifyDesktopAlwaysOnTop,
  notifyDesktopCollapsed,
  notifyDesktopMinimizeToTray,
} from "@/lib/popup";
import {
  isAlwaysOnTopEnabled,
  isDarkMode,
  isMinimizeToTrayEnabled,
  setAlwaysOnTopEnabled,
  setDarkMode,
  setMinimizeToTrayEnabled,
} from "@/lib/settings";
import {
  CATEGORY_BADGE,
  FOOD_BUCKET_LABEL,
  HIDDEN_EXPENSE_CATEGORY_NAMES,
  RESELL_LOSS_CATEGORY_NAME,
  SALARY_CATEGORY_NAME,
  SIDE_INCOME_CATEGORY_NAME,
  SPEND_LEVEL_LABEL,
  type BudgetPlan,
  type CardSpend,
  type Category,
  type CategorySpend,
  type CheerQuotes,
  type Dashboard,
  type DebtSummary,
  type FoodBucket,
  type NetWorthPoint,
  type PresetSuggestion,
  type QuickPreset,
  type ResellItem,
  type ResistSummary,
  type SavingsGoal,
  type SavingsJar,
  type Transaction,
  type TxType,
} from "@/lib/ledger-types";
import {
  buildMerchantCandidates,
  normalizePresetText,
  suggestMerchants,
} from "@/lib/chosung";
import { debtMilestoneMessage, extraRepaymentMonthsSaved } from "@/lib/debt";
import { DEFAULT_MILESTONES, mergeMilestones } from "@/lib/milestone";
import { netWorthBounds } from "@/lib/net-worth";
import {
  resellNetProfit,
  resellProfitLabel,
  resellProfitTone,
} from "@/lib/resell";
import {
  addDaysKey,
  calendarGrid,
  daysInclusive,
  formatClockKst,
  formatKoreanDate,
  formatKoreanDateShort,
  isDateKey,
  monthKeyLabel,
  paydayForMonth,
  todayKeyKst,
  weekdayIndex,
} from "@/lib/time";
import { cn } from "@/lib/utils";

type Tab = "today" | "calendar" | "stats" | "settings";
type PostResult = Dashboard & {
  createdId?: string;
  presetSuggestion?: PresetSuggestion | null;
};
type ToastState = { key: number; message: string; undoId?: string };
type PinkCelebrationState = {
  key: number;
  title: string;
  message: string;
  detail?: string;
};
const JAR_COLORS = ["#E91E8C", "#22C55E", "#3D7EA6", "#C9842A", "#7A5EA7", "#4C8F8A"] as const;
const QUICK_AMOUNTS = [10000, 50000, 100000] as const;
const PREPAID_SOURCE_CHIPS = [
  "카카오뱅크",
  "토스",
  "월급통장",
  "부업수입",
  "현금/용돈",
] as const;
const INSTALLMENT_OPTIONS: Array<{ months: number; label: string }> = [
  { months: 1, label: "일시불" },
  { months: 2, label: "2개월" },
  { months: 3, label: "3개월" },
  { months: 6, label: "6개월" },
  { months: 12, label: "12개월" },
];

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const LAST_CARD_KEY = "ledger-last-card";
const BUCKET_OPTIONS: Array<{ id: FoodBucket | ""; label: string }> = [
  { id: "", label: "식비 아님" },
  { id: "meal", label: "밥" },
  { id: "drink", label: "카페음료" },
];
/** Electron 데스크톱 창일 때만 창 컨트롤(접기·닫기)을 노출한다. */
function detectFramed(): boolean {
  if (typeof window === "undefined") return false;
  return isLedgerDesktop();
}

/** 모바일 홈 화면(PWA)·팝업 등 브라우저 크롬 없는 전체 화면 레이아웃용. 창 컨트롤과는 무관하다. */
function detectStandalone(): boolean {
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

function money(amount: number, hide: boolean): string {
  return hide ? "••••" : formatWon(amount);
}

function compactMoney(amount: number, hide: boolean): string {
  return hide ? "••••" : formatManWon(amount);
}

function formatRatio(ratio: number): string {
  const pct = ratio * 100;
  if (pct > 0 && pct < 1) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}

type MeterTone = "green" | "warn" | "over";

function usedTone(value: number, max: number): MeterTone {
  if (max <= 0) return "green";
  const ratio = value / max;
  if (ratio >= 1) return "over";
  if (ratio >= 0.7) return "warn";
  return "green";
}

function toneText(tone: MeterTone): string {
  if (tone === "over") return "tone-text-over";
  if (tone === "warn") return "tone-text-warn";
  return "tone-text-ok";
}

function toneFill(tone: MeterTone): string {
  if (tone === "over") return "var(--ledger-tone-over)";
  if (tone === "warn") return "var(--ledger-tone-warn)";
  return "var(--ledger-tone-ok)";
}

function toneSoft(tone: MeterTone): string {
  if (tone === "over") return "tone-soft-over";
  if (tone === "warn") return "tone-soft-warn";
  return "tone-soft-ok";
}

function dailyAllowance(left: number, today: string, end: string): number {
  if (left <= 0) return 0;
  return Math.floor(left / Math.max(1, daysInclusive(today, end)));
}

function statusClass(status: CategorySpend["status"]): string {
  if (status === "over") return "tone-text-over";
  if (status === "warn") return "tone-text-warn";
  if (status === "ok") return "tone-text-ok";
  return "tone-text-muted";
}

function barClass(status: CategorySpend["status"]): string {
  if (status === "over") return "tone-fill-over";
  if (status === "warn") return "tone-fill-warn";
  return "tone-fill-ok";
}

function paydayHint(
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

const CHEER_TONE_META: Record<RecapTone, { label: string; range: string }> = {
  zero: { label: "무지출", range: "0원" },
  light: { label: "소액", range: "1~9,999원" },
  moderate: { label: "적당", range: "10,000~49,999원" },
  high: { label: "과소비", range: "50,000원 이상" },
};

/** 구간별 편집 초안: 직접 저장한 문구가 있으면 그것, 없으면 기본 문구 풀. */
function cheerQuoteDraftsFrom(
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

function cleanCheerQuoteDraft(line: string): string {
  return line.replace(/\s+/g, " ").trim().slice(0, CHEER_QUOTE_MAX_LENGTH);
}

function cheerQuoteLinesDifferFromDefault(
  tone: RecapTone,
  lines: string[],
): boolean {
  const def = DEFAULT_CHEER_QUOTES[tone];
  if (lines.length !== def.length) return true;
  return lines.some((line, index) => line !== def[index]);
}

/** 편집 초안을 저장용 cheerQuotes 로: 빈 줄·중복은 제거하고, 기본값과 같으면 저장하지 않는다(기본 풀 사용). */
function cheerQuotesFromDrafts(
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
function nextBillingMonthKey(today: string, billingDay: number): string {
  if (billingDay <= 0) return today.slice(0, 7);
  const [y, m] = today.split("-").map(Number);
  const thisMonth = `${y}-${String(m).padStart(2, "0")}-${String(billingDay).padStart(2, "0")}`;
  if (thisMonth >= today) return thisMonth.slice(0, 7);
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

/** 새 지출 입력 목록: 리셀 손실·쿠팡은 숨긴다. 저장된 기존 거래 조회·통계는 그대로 유지된다. */
function selectableExpenseCategories(categories: Category[]): Category[] {
  const hidden = new Set<string>([
    RESELL_LOSS_CATEGORY_NAME,
    ...HIDDEN_EXPENSE_CATEGORY_NAMES,
  ]);
  return categories.filter((c) => c.kind === "expense" && !hidden.has(c.name));
}

/** 목록·달력·리캡 공통 표시: 사용처 · 품목 (한쪽만 있으면 그것만, 없으면 카테고리명). */
function txTitle(tx: {
  memo: string;
  item?: string | null;
  categoryName: string;
}): string {
  const memo = (tx.memo ?? "").trim();
  const item = (tx.item ?? "").trim();
  if (memo && item) return `${memo} · ${item}`;
  return memo || item || tx.categoryName;
}

function txAmountLabel(amount: number, hide: boolean): string {
  return hide ? "••••" : formatWon(amount);
}

async function fetchDashboard(date: string): Promise<Dashboard> {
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

async function postLedger(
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

export function LedgerApp() {
  const [mounted, setMounted] = useState(false);
  const [framed, setFramed] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<Tab>("today");
  const [viewDate, setViewDate] = useState<string | null>(null);
  const [dash, setDash] = useState<Dashboard | null>(null);
  // 화면에 보이는 마지막 "진짜 오늘". 앱을 켜 둔 채 자정이 지나면 viewDate를 새 날로 넘긴다.
  const realTodayRef = useRef<string | null>(null);
  const [error, setError] = useState<{ key: number; message: string } | null>(null);
  const errorSeq = useRef(0);
  const [busy, setBusy] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [dark, setDark] = useState(false);
  const [txOpen, setTxOpen] = useState(false);
  const [txCardId, setTxCardId] = useState<string | null>(null);
  const [txEdit, setTxEdit] = useState<Transaction | null>(null);
  const [txIncomeName, setTxIncomeName] = useState<string | null>(null);
  const [buyOpen, setBuyOpen] = useState(false);
  const [resistOpen, setResistOpen] = useState(false);
  const [cardSheet, setCardSheet] = useState<string | "new" | null>(null);
  const [goalSheet, setGoalSheet] = useState<string | "new" | null>(null);
  const [moneyOpen, setMoneyOpen] = useState(false);
  const [categorySheet, setCategorySheet] = useState<string | "new" | "new-income" | null>(null);
  const [billsOpen, setBillsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [presetSuggestion, setPresetSuggestion] = useState<PresetSuggestion | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);
  const [pink, setPink] = useState<PinkCelebrationState | null>(null);

  const hide = dash?.settings.hideAmounts ?? false;

  const showToast = useCallback((message: string, undoId?: string) => {
    setToast({ key: Date.now(), message, undoId });
  }, []);

  const showError = useCallback((message: string) => {
    errorSeq.current += 1;
    setError({ key: errorSeq.current, message });
  }, []);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => {
      setError((current) => (current && current.key === error.key ? null : current));
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => {
        setToast((current) => (current && current.key === toast.key ? null : current));
      },
      toast.undoId ? 4500 : 2600,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reload = useCallback(async (date: string) => {
    const next = await fetchDashboard(date);
    setDash(next);
    setError(null);
  }, []);

  useEffect(() => {
    const today = todayKeyKst();
    realTodayRef.current = today;
    setViewDate(today);
    setFramed(detectFramed());
    setStandalone(detectStandalone());
    setAlwaysOnTop(isAlwaysOnTopEnabled());
    setDark(isDarkMode());
    if (isLedgerDesktop()) {
      notifyDesktopAlwaysOnTop(isAlwaysOnTopEnabled());
      notifyDesktopMinimizeToTray(isMinimizeToTrayEnabled());
    }
    void fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data: { authenticated?: boolean }) => {
        setAuthed(Boolean(data.authenticated));
        if (!data.authenticated) setMounted(true);
      })
      .catch(() => {
        setAuthed(false);
        setMounted(true);
      });
  }, []);

  useEffect(() => {
    if (!viewDate || !authed) return;
    let cancelled = false;
    fetchDashboard(viewDate)
      .then((data) => {
        if (!cancelled) {
          setDash(data);
          setMounted(true);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          showError(err instanceof Error ? err.message : "불러오지 못했습니다.");
          setMounted(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [viewDate, authed, showError]);

  // 밤새 앱을 켜 둔 경우: 날이 바뀌었는데 "오늘"을 보고 있으면 새 날짜로 넘긴다.
  // (일부러 다른 날을 보고 있을 때는 건드리지 않는다.)
  useEffect(() => {
    const syncToday = () => {
      const next = todayKeyKst();
      const prev = realTodayRef.current;
      realTodayRef.current = next;
      if (prev === null || next === prev) return;
      setViewDate((current) => (current === prev ? next : current));
    };
    window.addEventListener("focus", syncToday);
    document.addEventListener("visibilitychange", syncToday);
    const timer = window.setInterval(syncToday, 60_000);
    return () => {
      window.removeEventListener("focus", syncToday);
      document.removeEventListener("visibilitychange", syncToday);
      window.clearInterval(timer);
    };
  }, []);

  async function run(action: () => Promise<PostResult>): Promise<PostResult | null> {
    if (!viewDate || busy) return null;
    setBusy(true);
    try {
      const next = await action();
      setDash(next);
      setError(null);
      return next;
    } catch (err) {
      showError(err instanceof Error ? err.message : "저장하지 못했습니다.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function quickAddWithSuggestion(
    body: Record<string, unknown>,
  ): Promise<PostResult | null> {
    const next = await run(() => postLedger(body, viewDate ?? todayKeyKst()));
    if (next?.presetSuggestion) setPresetSuggestion(next.presetSuggestion);
    return next;
  }

  async function registerPresetSuggestion() {
    const suggestion = presetSuggestion;
    if (!suggestion) return;
    setPresetSuggestion(null);
    const next = await run(() =>
      postLedger(
        {
          action: "add_quick_preset",
          kind: suggestion.kind,
          amount: suggestion.amount,
          categoryId: suggestion.categoryId,
          cardId: suggestion.cardId ?? "",
          memo: suggestion.memo,
          item: suggestion.item,
        },
        viewDate ?? todayKeyKst(),
      ),
    );
    if (next) showToast("자주 쓰는 내역에 등록했어요");
  }

  async function undoLast(id: string) {
    if (!id || !viewDate) return;
    setToast(null);
    const next = await run(() => postLedger({ action: "delete_tx", id }, viewDate));
    if (next) showToast("기록을 되돌렸어요");
  }

  function openCardSettings(cardId?: string) {
    setError(null);
    setTab("settings");
    setViewDate(todayKeyKst());
    if (cardId) setCardSheet(cardId);
  }

  if (!mounted || !viewDate) {
    return (
      <AuthGate framed={framed || standalone}>
        <div className="flex min-h-full flex-1 items-center justify-center bg-[#F4F5F7]">
          <div className="h-9 w-9 animate-pulse rounded-full bg-[#E5E8EB]" />
        </div>
      </AuthGate>
    );
  }

  const desktop = isLedgerDesktop();

  return (
    <AuthGate framed={framed || standalone}>
      <div
        className={cn(
          "relative flex min-h-full flex-1 items-center justify-center overflow-hidden",
          desktop
            ? "bg-transparent p-0"
            : framed || standalone
              ? "bg-white p-0"
              : "bg-[#F4F5F7] px-4 py-8",
        )}
      >
        {!open ? (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              notifyDesktopCollapsed(false);
            }}
            className="fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-[28px] bg-white px-4 py-3 shadow-[0_8px_28px_rgba(25,31,40,0.08)] ring-1 ring-black/[0.03]"
          >
            <span className="grid size-10 place-items-center rounded-full bg-[#E5F6EE] text-[12px] font-semibold text-[#1F9D6A]">
              ₩
            </span>
            <span className="text-left">
              <span className="block text-[14px] font-semibold text-[#191F28]">
                오늘 {dash ? money(dash.todayExpense, hide) : "COTD"}
              </span>
              <span className="block text-[11.5px] text-[#8B95A1]">
                {dash && dash.livingBudget > 0
                  ? `이번 달 ${formatRatio(dash.monthExpense / dash.livingBudget)} 사용`
                  : "눌러서 열기"}
              </span>
            </span>
          </button>
        ) : (
          <section
            className={cn(
              "relative z-10 flex w-full flex-col overflow-hidden bg-white ledger-zoom dark:bg-[#171A21]",
              desktop
                ? "h-dvh max-w-none rounded-[28px] shadow-[0_12px_40px_rgba(25,31,40,0.18)] ring-1 ring-black/[0.06]"
                : framed || standalone
                  ? "h-dvh max-w-none rounded-none"
                  : "h-[min(760px,94vh)] max-w-[400px] rounded-[28px] shadow-[0_8px_28px_rgba(25,31,40,0.08)] ring-1 ring-black/[0.03]",
            )}
            aria-label="COTD"
          >
            <header className="app-drag shrink-0 px-5 pt-5 pb-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <p className="text-[26px] leading-none font-bold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
                      COTD
                    </p>
                    <p className="text-[12px] font-normal tracking-tight text-[#B0B8C1]">
                      Consumption of the Day
                    </p>
                  </div>
                  <div className="app-no-drag mt-2 flex items-center gap-1">
                    {tab === "today" ? (
                      <>
                        <button
                          type="button"
                          className="grid size-6 place-items-center rounded-full text-[#B0B8C1] hover:bg-[#F4F5F7]"
                          onClick={() => setViewDate(addDaysKey(viewDate, -1))}
                          aria-label="이전 날"
                        >
                          <ChevronLeft className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          className="truncate text-[13px] font-normal text-[#8B95A1]"
                          onClick={() => setViewDate(todayKeyKst())}
                          aria-label="오늘로 이동"
                        >
                          {formatKoreanDateShort(viewDate)}
                        </button>
                        <button
                          type="button"
                          className="grid size-6 place-items-center rounded-full text-[#B0B8C1] hover:bg-[#F4F5F7]"
                          onClick={() => setViewDate(addDaysKey(viewDate, 1))}
                          aria-label="다음 날"
                        >
                          <ChevronRight className="size-3.5" />
                        </button>
                      </>
                    ) : (
                      <p className="text-[15px] font-semibold tracking-tight text-[#4E5968] dark:text-[#C5CDD6]">
                        {tab === "calendar" ? "달력" : tab === "stats" ? "통계" : "설정"}
                      </p>
                    )}
                  </div>
                </div>
                <div className="app-no-drag flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-[#B0B8C1]"
                    onClick={() => setSearchOpen(true)}
                    aria-label="기록 검색"
                  >
                    <Search className="size-4" />
                  </Button>
                  {desktop ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className={alwaysOnTop ? "text-[#1F9D6A]" : "text-[#B0B8C1]"}
                      onClick={() => {
                        const next = !alwaysOnTop;
                        setAlwaysOnTopEnabled(next);
                        setAlwaysOnTop(next);
                        notifyDesktopAlwaysOnTop(next);
                      }}
                      aria-label="항상 위에"
                    >
                      <Pin className="size-4" />
                    </Button>
                  ) : null}
                  {desktop && framed ? (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-[#B0B8C1]"
                        onClick={() => {
                          setOpen(false);
                          notifyDesktopCollapsed(true);
                        }}
                        aria-label="접기"
                      >
                        <Minus />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-[#B0B8C1]"
                        onClick={() => {
                          if (isLedgerDesktop()) window.close();
                          else {
                            setOpen(false);
                            notifyDesktopCollapsed(true);
                          }
                        }}
                        aria-label="닫기"
                      >
                        <X />
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </header>

            {error ? (
              <div
                role="alert"
                className="mx-5 mb-2 flex items-start justify-between gap-2 rounded-2xl bg-[#FFF1F1] px-3.5 py-2.5 text-[12px] leading-4 text-[#F04452]"
              >
                <span className="min-w-0 flex-1">{error.message}</span>
                <button
                  type="button"
                  aria-label="에러 닫기"
                  className="-mr-1 grid size-5 shrink-0 place-items-center rounded-full text-[#F04452]/70 transition-colors hover:bg-[#F04452]/10"
                  onClick={clearError}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[4.75rem]">
              {!dash ? (
                <p className="py-10 text-center text-[13px] text-[#8B95A1]">불러오는 중</p>
              ) : tab === "today" ? (
                <TodayTab
                  dash={dash}
                  hide={hide}
                  onBuy={() => setBuyOpen(true)}
                  onResist={() => setResistOpen(true)}
                  onAction={(body) => run(() => postLedger(body, viewDate))}
                  onPink={setPink}
                  onOpenSettings={() => {
                    clearError();
                    setTab("settings");
                    setViewDate(todayKeyKst());
                  }}
                  onEdit={(item) => {
                    setTxEdit(item);
                    setTxCardId(item.cardId);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                  onAddSalary={() => {
                    setTxEdit(null);
                    setTxCardId(null);
                    setTxIncomeName(SALARY_CATEGORY_NAME);
                    setTxOpen(true);
                  }}
                  onAddSide={() => {
                    setTxEdit(null);
                    setTxCardId(null);
                    setTxIncomeName(SIDE_INCOME_CATEGORY_NAME);
                    setTxOpen(true);
                  }}
                  onOpenCardSettings={(id) => openCardSettings(id)}
                  onGoSettingsCards={() => openCardSettings()}
                  onOpenGoal={(id) => setGoalSheet(id)}
                  onAddGoal={() => setGoalSheet("new")}
                  onOpenMoney={() => setMoneyOpen(true)}
                  onOpenCategory={(id) => setCategorySheet(id)}
                  onAddCategory={() => setCategorySheet("new")}
                  onOpenBills={() => setBillsOpen(true)}
                  onQuickAdd={quickAddWithSuggestion}
                  onQuickSaved={showToast}
                  onOpenRecap={() => setRecapOpen(true)}
                  onRecapAction={(body) => run(() => postLedger(body, viewDate))}
                  onBulk={(body) => run(() => postLedger(body, viewDate))}
                  onToast={showToast}
                />
              ) : tab === "calendar" ? (
                <CalendarTab
                  dash={dash}
                  hide={hide}
                  viewDate={viewDate}
                  onPick={setViewDate}
                  onEdit={(item) => {
                    setTxEdit(item);
                    setTxCardId(item.cardId);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                  onDelete={(id) =>
                    void run(() => postLedger({ action: "delete_tx", id }, viewDate))
                  }
                  onSavePayday={(day) => {
                    void run(() =>
                      postLedger({ action: "update_settings", payday: day }, viewDate),
                    ).then((next) => {
                      if (next) showToast(`월급날을 매달 ${day}일로 바꿨어요`);
                    });
                  }}
                />
              ) : tab === "stats" ? (
                <StatsTab
                  dash={dash}
                  hide={hide}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                  onOpenCalendar={() => setTab("calendar")}
                />
              ) : (
                <SettingsTab
                  dash={dash}
                  hide={hide}
                  dark={dark}
                  onDark={(next) => {
                    setDarkMode(next);
                    setDark(next);
                  }}
                  onSave={(body) =>
                    void run(() => postLedger({ action: "update_settings", ...body }, viewDate))
                  }
                  onOpenCard={(id) => setCardSheet(id)}
                  onAddCard={() => setCardSheet("new")}
                  onOpenCategory={(id) => setCategorySheet(id)}
                  onAddCategory={(kind) =>
                    setCategorySheet(kind === "income" ? "new-income" : "new")
                  }
                  onOpenBills={() => setBillsOpen(true)}
                  onToast={showToast}
                  onAddPhoto={async (dataUrl) =>
                    await run(() =>
                      postLedger({ action: "add_cheer_photo", dataUrl }, viewDate),
                    )
                  }
                  onDeletePhoto={async (id) => {
                    const next = await run(() =>
                      postLedger({ action: "delete_cheer_photo", id }, viewDate),
                    );
                    if (next) showToast("사진을 삭제했어요");
                    return next;
                  }}
                  onPhotoError={(message) => showError(message)}
                  onSaveMilestoneLabels={(labels) => {
                    void run(() =>
                      postLedger({ action: "save_milestone_labels", labels }, viewDate),
                    ).then((next) => {
                      if (next) showToast("도감 문구를 저장했어요");
                    });
                  }}
                  onLogout={async () => {
                    await fetch("/api/auth/logout", { method: "POST" });
                    window.location.reload();
                  }}
                />
              )}
            </div>

            {dash && tab === "calendar" ? (
              <div className="flex shrink-0 justify-end px-5 pb-2">
                <Button
                  type="button"
                  className="h-11 rounded-full bg-[#2DB87E] px-4 text-white shadow-md hover:bg-[#24A06D]"
                  onClick={() => {
                    setTxCardId(null);
                    setTxEdit(null);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                >
                  <Plus className="size-4" />
                  기록
                </Button>
              </div>
            ) : null}

            {presetSuggestion ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40 flex justify-center px-4">
                <div className="ledger-toast pointer-events-auto flex w-full max-w-[372px] items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-[12.5px] font-medium text-[#191F28] shadow-[0_10px_30px_rgba(25,31,40,0.18)] ring-1 ring-black/[0.06] dark:bg-[#1C212B] dark:text-[#F2F4F6] dark:ring-white/[0.08]">
                  <span className="min-w-0 flex-1 leading-4">
                    {txTitle({
                      memo: presetSuggestion.memo,
                      item: presetSuggestion.item,
                      categoryName: presetSuggestion.memo,
                    })}{" "}
                    · {txAmountLabel(presetSuggestion.amount, hide)}을 자주 쓰는 내역에
                    등록할까요?
                  </span>
                  <button
                    type="button"
                    className="shrink-0 rounded-full bg-[#2DB87E] px-2.5 py-1 text-[12px] font-medium text-white transition-colors hover:bg-[#24A06D]"
                    onClick={() => void registerPresetSuggestion()}
                  >
                    등록
                  </button>
                  <button
                    type="button"
                    className="shrink-0 rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[12px] font-medium text-[#4E5968] transition-colors hover:bg-[#E5E8EB] dark:bg-[#1C212B] dark:text-[#C5CDD6] dark:hover:bg-[#20252f]"
                    onClick={() => setPresetSuggestion(null)}
                  >
                    괜찮아요
                  </button>
                </div>
              </div>
            ) : null}

            {toast ? (
              <div
                className={cn(
                  "pointer-events-none absolute inset-x-0 z-40 flex justify-center px-5",
                  presetSuggestion
                    ? "bottom-[calc(168px+env(safe-area-inset-bottom))]"
                    : "bottom-[calc(96px+env(safe-area-inset-bottom))]",
                )}
              >
                <div
                  role="status"
                  aria-live="polite"
                  className="ledger-toast pointer-events-auto flex max-w-full items-center gap-2.5 rounded-2xl bg-[#191F28] px-4 py-2.5 text-[13px] font-medium text-white shadow-[0_10px_30px_rgba(25,31,40,0.25)] dark:bg-[#F2F4F6] dark:text-[#191F28]"
                >
                  <span className="truncate">{toast.message}</span>
                  {toast.undoId ? (
                    <button
                      type="button"
                      className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-medium text-[#8EE0B8] dark:bg-black/10 dark:text-[#178556]"
                      onClick={() => void undoLast(toast.undoId ?? "")}
                    >
                      되돌리기
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <nav className="shrink-0 border-t border-[#E5E8EB]/80 bg-white/90 px-3 pt-1.5 pb-[calc(max(0.6rem,env(safe-area-inset-bottom))+0.75rem)] dark:border-[#2A303C] dark:bg-[#171A21]/90">
              <div className="grid grid-cols-4">
                {(
                  [
                    { id: "today", label: "오늘", icon: SunMedium },
                    { id: "calendar", label: "달력", icon: CalendarDays },
                    { id: "stats", label: "통계", icon: BarChart3 },
                    { id: "settings", label: "설정", icon: Settings },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        clearError();
                        setTab(item.id);
                        // "오늘" 탭은 항상 진짜 오늘로.
                        if (
                          item.id === "today" ||
                          item.id === "stats" ||
                          item.id === "settings"
                        ) {
                          const today = todayKeyKst();
                          realTodayRef.current = today;
                          setViewDate(today);
                        }
                      }}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-medium",
                        active ? "text-[#1F9D6A]" : "text-[#B0B8C1]",
                      )}
                    >
                      <Icon className={cn("size-[22px]", active ? "stroke-[2.25]" : "stroke-[1.75]")} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </nav>

            {dash ? (
              <>
                <TxModal
                  open={txOpen}
                  dash={dash}
                  date={txEdit?.date ?? viewDate}
                  busy={busy}
                  initialCardId={txCardId}
                  initialIncomeName={txIncomeName}
                  editing={txEdit}
                  onClose={() => {
                    clearError();
                    setTxOpen(false);
                    setTxCardId(null);
                    setTxEdit(null);
                    setTxIncomeName(null);
                  }}
                  onDelete={
                    txEdit
                      ? () => {
                          void run(() =>
                            postLedger({ action: "delete_tx", id: txEdit.id }, viewDate),
                          );
                          setTxOpen(false);
                          setTxCardId(null);
                          setTxEdit(null);
                          setTxIncomeName(null);
                        }
                      : undefined
                  }
                  onSubmit={async (body) => {
                    const next = await run(() =>
                      postLedger(
                        txEdit
                          ? { action: "update_tx", id: txEdit.id, ...body }
                          : { action: "add_tx", ...body },
                        viewDate,
                      ),
                    );
                    if (!next) return;
                    setTxOpen(false);
                    setTxCardId(null);
                    setTxEdit(null);
                    setTxIncomeName(null);
                  }}
                />
                <CardSheet
                  open={cardSheet != null}
                  cardId={cardSheet}
                  dash={dash}
                  hide={hide}
                  onClose={() => {
                    clearError();
                    setCardSheet(null);
                  }}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                  onDelete={(id) =>
                    void run(() => postLedger({ action: "delete_tx", id }, viewDate))
                  }
                  onEdit={(item) => {
                    setCardSheet(null);
                    setTxEdit(item);
                    setTxCardId(item.cardId);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                  onAddTx={(cardId) => {
                    setCardSheet(null);
                    setTxEdit(null);
                    setTxIncomeName(null);
                    setTxCardId(cardId);
                    setTxOpen(true);
                  }}
                />
                <GoalSheet
                  open={goalSheet != null}
                  goalId={goalSheet}
                  dash={dash}
                  hide={hide}
                  onClose={() => {
                    clearError();
                    setGoalSheet(null);
                  }}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                />
                <MoneySheet
                  open={moneyOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => {
                    clearError();
                    setMoneyOpen(false);
                  }}
                  onSave={(body) =>
                    void run(() => postLedger({ action: "update_settings", ...body }, viewDate))
                  }
                  onRecordSalary={() => {
                    setMoneyOpen(false);
                    setTxEdit(null);
                    setTxCardId(null);
                    setTxIncomeName(SALARY_CATEGORY_NAME);
                    setTxOpen(true);
                  }}
                />
                <CategorySheet
                  open={categorySheet != null}
                  categoryId={categorySheet}
                  dash={dash}
                  onClose={() => {
                    clearError();
                    setCategorySheet(null);
                  }}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                />
                <BillsSheet
                  open={billsOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => {
                    clearError();
                    setBillsOpen(false);
                  }}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                />
                <SearchSheet
                  open={searchOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => {
                    clearError();
                    setSearchOpen(false);
                  }}
                  onEdit={(item) => {
                    setSearchOpen(false);
                    setTxEdit(item);
                    setTxCardId(item.cardId);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                  onBulk={(body) => run(() => postLedger(body, viewDate))}
                  onToast={showToast}
                />
                <BuyModal
                  open={buyOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => {
                    clearError();
                    setBuyOpen(false);
                  }}
                  onBought={() => {
                    setBuyOpen(false);
                    setTxEdit(null);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                  onResist={async (amount, memo) => {
                    const next = await run(() =>
                      postLedger({ action: "add_resist", amount, memo, date: viewDate }, viewDate),
                    );
                    if (next) setBuyOpen(false);
                  }}
                />
                <ResistModal
                  open={resistOpen}
                  dash={dash}
                  busy={busy}
                  onClose={() => {
                    clearError();
                    setResistOpen(false);
                  }}
                  onSubmit={async (amount, memo, target) => {
                    const prevCurrent = dash.resistSummary.currentAmount ?? 0;
                    const next = await run(() =>
                      postLedger(
                        { action: "add_resist", amount, memo, target, date: viewDate },
                        viewDate,
                      ),
                    );
                    if (!next) return;
                    setResistOpen(false);
                    const targetLabel =
                      target === "debt"
                        ? "빚 갚기"
                        : target && target !== "none"
                          ? (next.savingsJars.find((jar) => jar.id === target)?.name ?? "저금통")
                          : "";
                    const milestoneUp =
                      next.resistSummary.currentAmount != null &&
                      next.resistSummary.currentAmount > prevCurrent;
                    setPink({
                      key: Date.now(),
                      title: "원필이가 칭찬해요!",
                      message: milestoneUp
                        ? next.resistSummary.headline
                        : `${formatWon(amount)}만큼 참았어요!`,
                      detail: targetLabel
                        ? `${targetLabel}에 ${formatWon(amount)} 넣어 뒀어`
                        : `총 ${formatWon(next.resistTotal)} 참았어요`,
                    });
                  }}
                />
                <PinkCelebrationModal
                  pink={pink}
                  dash={dash}
                  onClose={() => setPink(null)}
                />
                <RecapModal
                  open={recapOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => {
                    clearError();
                    setRecapOpen(false);
                  }}
                  onAction={(body) => run(() => postLedger(body, viewDate))}
                  onToast={showToast}
                />
              </>
            ) : null}
          </section>
        )}
      </div>
    </AuthGate>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
        {label}
      </span>
      {children}
    </label>
  );
}

function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-[22px] bg-[#F7F8FA] px-4 py-3.5 dark:bg-[#1C212B]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-0 w-full min-w-0 max-w-full flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-5 pb-3">
        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
            {title}
          </p>
          {subtitle ? (
            <p className="mt-0.5 text-[11.5px] font-normal text-[#8B95A1]">{subtitle}</p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="닫기"
          className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] dark:hover:bg-[#1C212B]"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 min-w-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-x-none px-5 pt-1 pb-5 [&>*]:min-w-0 [&>*]:max-w-full">
        {children}
      </div>
      {footer ? (
        <div className="shrink-0 border-t border-[#F2F4F6] px-5 py-3 dark:border-[#2A303C]">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

function PrepaidSourcePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
        {PREPAID_SOURCE_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onChange(value === chip ? "" : chip)}
            className={cn(
              "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
              value === chip
                ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
            )}
          >
            {chip}
          </button>
        ))}
      </div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, 40))}
        placeholder="어느 통장인지 / 어디서 생겼는지"
        maxLength={40}
      />
    </div>
  );
}

function BulkActionBar({
  count,
  excludeLabel = "정산 제외",
  onPrepaid,
  onExclude,
  onCard,
  onCancel,
  className,
}: {
  count: number;
  excludeLabel?: string;
  onPrepaid: () => void;
  onExclude: () => void;
  onCard: () => void;
  onCancel: () => void;
  className?: string;
}) {
  const disabled = count === 0;
  const actionClass =
    "h-9 rounded-xl bg-white/10 px-2 text-[12px] font-medium text-white whitespace-nowrap transition-colors enabled:hover:bg-white/20 enabled:active:bg-white/25 disabled:opacity-35 dark:bg-black/[0.06] dark:text-[#191F28] dark:enabled:hover:bg-black/10";
  return (
    <div
      role="toolbar"
      aria-label="선택한 내역 일괄 처리"
      className={cn(
        "rounded-[22px] bg-[#191F28]/95 p-2.5 shadow-[0_14px_34px_rgba(25,31,40,0.28)] backdrop-blur-md dark:bg-[#F2F4F6]/95",
        className,
      )}
    >
      <div className="flex items-center justify-between px-1.5 pb-2">
        <span className="text-[12px] font-medium tabular-nums text-white dark:text-[#191F28]">
          {count}건 선택
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="text-[12px] font-normal text-white/60 dark:text-[#191F28]/60"
        >
          취소
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" disabled={disabled} className={actionClass} onClick={onPrepaid}>
          선결제
        </button>
        <button type="button" disabled={disabled} className={actionClass} onClick={onExclude}>
          {excludeLabel}
        </button>
        <button type="button" disabled={disabled} className={actionClass} onClick={onCard}>
          카드 변경
        </button>
      </div>
    </div>
  );
}

function PrepaidSourceSheet({
  count,
  busy,
  fixed,
  onClose,
  onSubmit,
}: {
  count: number;
  busy: boolean;
  fixed?: boolean;
  onClose: () => void;
  onSubmit: (source: string) => void;
}) {
  const [source, setSource] = useState("");
  return (
    <AnimatedModal open onClose={onClose} ariaLabel="선결제 처리" fixed={fixed}>
      <ModalShell title={count > 0 ? `선결제 · ${count}건` : "선결제"} onClose={onClose}>
        <PrepaidSourcePicker value={source} onChange={setSource} />
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-2xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => onSubmit(source.trim())}
        >
          선결제 처리
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

function CardPickSheet({
  count,
  cards,
  busy,
  fixed,
  onClose,
  onPick,
}: {
  count: number;
  cards: Dashboard["cards"];
  busy: boolean;
  fixed?: boolean;
  onClose: () => void;
  onPick: (cardId: string) => void;
}) {
  const active = cards.filter((card) => card.active);
  return (
    <AnimatedModal open onClose={onClose} ariaLabel="카드 변경" fixed={fixed}>
      <ModalShell title={count > 0 ? `카드 변경 · ${count}건` : "카드 변경"} onClose={onClose}>
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onPick("")}
            className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F8FA] px-4 py-3 text-left text-[14px] font-medium text-[#4E5968] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1C212B] dark:text-[#C5CDD6]"
          >
            <span className="size-2.5 shrink-0 rounded-full bg-[#B0B8C1]" />
            카드 없음
          </button>
          {active.map((card) => (
            <button
              key={card.id}
              type="button"
              disabled={busy}
              onClick={() => onPick(card.id)}
              className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F8FA] px-4 py-3 text-left text-[14px] font-medium text-[#191F28] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1C212B] dark:text-[#F2F4F6]"
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: card.color }}
              />
              <span className="truncate">{card.name}</span>
            </button>
          ))}
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

function AccordionSection({
  title,
  summary,
  action,
  defaultOpen = false,
  children,
}: {
  title: string;
  summary?: React.ReactNode;
  action?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="px-0 py-0">
      <div className="flex items-center gap-1 pr-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 px-4 py-3.5 text-left"
        >
          <span className="shrink-0 text-[14px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
            {title}
          </span>
          {summary ? (
            <span className="min-w-0 flex-1 truncate text-right text-[12px] font-normal text-[#8B95A1]">
              {summary}
            </span>
          ) : (
            <span className="flex-1" />
          )}
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              open ? "rotate-180" : "",
            )}
          />
        </button>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div
        aria-hidden={!open}
        className={cn(
          "grid min-w-0 transition-[grid-template-rows,opacity] duration-200 ease-out",
          open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 min-w-0 overflow-hidden">
          <div className="min-w-0 px-4 pb-3.5">{children}</div>
        </div>
      </div>
    </Card>
  );
}

function WonInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 max-w-full items-center gap-2", className)}>
      <Input
        value={value}
        onChange={(e) => onChange(formatWonInput(e.target.value))}
        placeholder={placeholder}
        inputMode="numeric"
        className="min-w-0 flex-1"
      />
      <span className="shrink-0 text-[13px] font-medium text-[#8B95A1] dark:text-[#8B95A1]">
        원
      </span>
    </div>
  );
}

function ManWonInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Input
        value={value}
        onChange={(e) => onChange(formatManWonInput(e.target.value))}
        placeholder={placeholder}
        inputMode="decimal"
        className="min-w-0 flex-1"
      />
      <span className="shrink-0 text-[13px] font-medium text-[#8B95A1] dark:text-[#8B95A1]">
        만원
      </span>
    </div>
  );
}

function QuickAmountButtons({
  amount,
  onAdd,
}: {
  amount: string;
  onAdd: (next: string) => void;
}) {
  return (
    <div className="grid min-w-0 max-w-full grid-cols-4 gap-1.5">
      {QUICK_AMOUNTS.map((delta) => (
        <button
          key={delta}
          type="button"
          className="h-10 min-w-0 rounded-xl bg-[#F2F4F6] text-[13px] font-medium text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
          onClick={() => {
            const current = parseWonInput(amount) ?? 0;
            onAdd(formatWonInput(String(current + delta)));
          }}
        >
          +{delta / 10000}만
        </button>
      ))}
      <button
        type="button"
        aria-label="금액 비우기"
        title="금액 비우기"
        className="flex h-10 min-w-0 items-center justify-center rounded-xl bg-[#F2F4F6] text-[16px] font-medium text-[#8B95A1] dark:bg-[#1C212B]"
        onClick={() => onAdd("")}
      >
        ×
      </button>
    </div>
  );
}

function MerchantAutocompleteField({
  label,
  value,
  onChange,
  candidates,
  placeholder,
}: {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  candidates: readonly string[];
  placeholder?: string;
}) {
  const suggestions = useMemo(
    () => suggestMerchants(candidates, value, 6),
    [candidates, value],
  );
  return (
    <div className="min-w-0 max-w-full space-y-1.5">
      {label ? (
        <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          {label}
        </span>
      ) : null}
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, 80))}
        placeholder={placeholder}
        maxLength={80}
        aria-label={label ?? placeholder ?? "사용처"}
      />
      {suggestions.length > 0 ? (
        <div
          className="flex min-w-0 max-w-full flex-wrap gap-1.5"
          role="listbox"
          aria-label="사용처 자동완성"
        >
          {suggestions.map((word) => (
            <button
              key={word}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => onChange(word)}
              className="max-w-full truncate rounded-full bg-[#E5F6EE] px-2.5 py-1.5 text-[12px] font-medium text-[#178556] transition-colors hover:bg-[#d7f0e4] dark:bg-[#163528] dark:text-[#8EE0B8] dark:hover:bg-[#1b4030]"
            >
              {word}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function TodayCardStrip({
  dash,
  hide,
  activeCardId,
  onToggle,
  onGoSettings,
}: {
  dash: Dashboard;
  hide: boolean;
  activeCardId: string | null;
  onToggle: (cardId: string) => void;
  onGoSettings: () => void;
}) {
  const cards = dash.cardSpend ?? [];
  if (cards.length === 0) {
    return (
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#E5E8EB] bg-white px-3.5 py-2.5 text-left transition-colors hover:bg-[#F7F8FA] dark:border-[#2A303C] dark:bg-[#1C212B] dark:hover:bg-[#20252f]"
        onClick={onGoSettings}
      >
        <span className="text-[12px] text-[#8B95A1]">
          아직 등록한 카드가 없어요
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-[#1F9D6A]">
          <Plus className="size-3.5" />
          카드 추가
        </span>
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[11px] font-normal text-[#8B95A1]">
          이번 달 카드
        </p>
        <button
          type="button"
          className="shrink-0 text-[11px] font-medium text-[#1F9D6A]"
          onClick={onGoSettings}
        >
          설정에서 관리
        </button>
      </div>
      <div
        className="-mx-1 flex items-stretch gap-2 overflow-x-auto px-1 py-2"
        data-no-swipe
      >
        {cards.map((card) => {
          const tone: MeterTone =
            card.status === "over" ? "over" : card.status === "warn" ? "warn" : "green";
          const active = activeCardId === card.cardId;
          return (
            <button
              key={card.cardId}
              type="button"
              aria-pressed={active}
              className={cn(
                "flex h-auto min-w-[184px] shrink-0 flex-col justify-between rounded-2xl border-2 border-transparent px-3.5 py-3 text-left transition-colors",
                active
                  ? "border-[#2DB87E] bg-white shadow-[0_2px_10px_rgba(45,184,126,0.16)] dark:bg-[#1C212B]"
                  : "bg-[#F7F8FA] ring-1 ring-inset ring-black/[0.04] dark:bg-[#1C212B] dark:ring-white/[0.05]",
              )}
              onClick={() => onToggle(card.cardId)}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: card.color }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                    {card.name}
                  </span>
                  {active ? (
                    <span className="shrink-0 rounded-full tone-soft-ok px-1.5 py-0.5 text-[10px] font-medium">
                      선택됨
                    </span>
                  ) : null}
                </div>
                <div className="mt-2 space-y-1">
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span className="shrink-0 text-[10.5px] font-normal text-[#8B95A1]">실제 사용</span>
                    <span className="min-w-0 truncate text-[13px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                      {money(card.spent, hide)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span className="shrink-0 text-[10.5px] font-normal text-[#8B95A1]">선결제</span>
                    <span
                      className={cn(
                        "min-w-0 truncate text-[11.5px] leading-none font-medium tabular-nums",
                        card.prepaidThisMonth > 0
                          ? "text-[#191F28] dark:text-[#F2F4F6]"
                          : "text-[#B0B8C1] dark:text-[#6B7684]",
                      )}
                    >
                      {money(card.prepaidThisMonth, hide)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span className="shrink-0 text-[10.5px] font-normal text-[#8B95A1]">
                      결제일 납부액
                    </span>
                    <span className="min-w-0 truncate text-[12px] leading-none font-semibold tabular-nums text-[#1F9D6A]">
                      {money(card.nextMonthExpected, hide)}
                    </span>
                  </div>
                  {card.paybackDeduction > 0 ? (
                    <p className="text-right text-[10px] font-normal text-[#1F9D6A]">
                      페이백 차감 −{money(card.paybackDeduction, hide)}
                    </p>
                  ) : null}
                </div>
                <div className="mt-1.5 min-h-[26px]">
                  {card.monthLimit > 0 ? (
                    <>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#2A303C]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.round(card.ratio * 100))}%`,
                            background: toneFill(tone),
                          }}
                        />
                      </div>
                      <p className="mt-1 flex items-center justify-between text-[10.5px] text-[#8B95A1]">
                        <span>한도 {compactMoney(card.monthLimit, hide)}</span>
                        <span className={cn("font-medium", toneText(tone))}>
                          {formatRatio(card.ratio)}
                        </span>
                      </p>
                    </>
                  ) : (
                    <p className="text-[10.5px] text-[#8B95A1]">한도 없음</p>
                  )}
                </div>
              </div>
              <p
                className={cn(
                  "mt-1 whitespace-nowrap text-[10.5px] font-normal",
                  card.performanceTarget > 0
                    ? card.performanceMet
                      ? "tone-text-ok"
                      : "text-[#8B95A1]"
                    : "text-[#B0B8C1] dark:text-[#5B6673]",
                )}
              >
                {card.performanceTarget > 0
                  ? card.performanceMet
                    ? "실적 충족"
                    : `실적 ${formatRatio(card.performanceRatio)}`
                  : "무실적"}
              </p>
            </button>
          );
        })}
      </div>
      {dash.unassignedCardSpend > 0 ? (
        <p className="px-0.5 text-[11px] text-[#8B95A1]">
          카드 없음 <span className="font-medium">{money(dash.unassignedCardSpend, hide)}</span>
        </p>
      ) : null}
    </div>
  );
}

const CATEGORY_COLOR_PALETTE = [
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

function parseHexColor(color: string | null | undefined): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color ?? "");
  if (!match) return null;
  const value = parseInt(match[1]!, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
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

function hslToHex(h: number, s: number, l: number): string {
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
function categoryTone(color: string | null | undefined): { bg: string; fg: string } {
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

function nearestPaletteColor(color: string): string {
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

function categoryBadge(name: string, color?: string | null) {
  const mapped = CATEGORY_BADGE[name];
  const mark = mapped?.mark ?? (name.slice(0, 1) || "·");
  if (color && parseHexColor(color)) {
    return { mark, ...categoryTone(color) };
  }
  return mapped ?? { mark, bg: "#F2F4F6", fg: "#4E5968" };
}

function CategoryBadge({
  name,
  color,
  small,
}: {
  name: string;
  color?: string | null;
  small?: boolean;
}) {
  const badge = categoryBadge(name, color);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center font-semibold",
        small ? "size-6 rounded-lg text-[11px]" : "size-8 rounded-xl text-[13px]",
      )}
      style={{ background: badge.bg, color: badge.fg }}
    >
      {badge.mark}
    </span>
  );
}

const BENEFIT_CHIP_TONES = [
  "bg-[#E7F5EE] text-[#1B7F5B] dark:bg-[#163528] dark:text-[#8EE0B8]",
  "bg-[#E9F2FC] text-[#2C6BA8] dark:bg-[#16283D] dark:text-[#98C5F3]",
  "bg-[#FFF3E2] text-[#A96518] dark:bg-[#3A2C18] dark:text-[#F0BC7B]",
  "bg-[#F2ECFB] text-[#6C4CA8] dark:bg-[#2A213D] dark:text-[#C9B2F3]",
  "bg-[#FDECF0] text-[#B34260] dark:bg-[#3B2029] dark:text-[#F2A2B5]",
] as const;

function BenefitTags({
  benefit,
  className,
}: {
  benefit: string | null | undefined;
  className?: string;
}) {
  const tags = splitBenefitTags(benefit);
  if (tags.length === 0) return null;
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((tag, index) => (
        <span
          key={`${index}-${tag}`}
          className={cn(
            "inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-[11px] leading-[1.3] font-medium",
            BENEFIT_CHIP_TONES[index % BENEFIT_CHIP_TONES.length],
          )}
        >
          {tag}
        </span>
      ))}
    </span>
  );
}

function LimitRow({ item, hide }: { item: CategorySpend; hide: boolean }) {
  const width = Math.min(100, Math.round(item.ratio * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="flex items-center gap-2 font-medium text-[#191F28] dark:text-[#F2F4F6]">
          <CategoryBadge name={item.name} color={item.color} />
          {item.name}
        </span>
        <span className={cn("font-medium", statusClass(item.status))}>
          {item.weeklyLimit > 0
            ? `${money(Math.max(0, item.remaining), hide)} 남음`
            : money(item.spent, hide)}
        </span>
      </div>
      {item.weeklyLimit > 0 ? (
        <div className="flex items-center justify-between text-[12px] text-[#8B95A1]">
          <span>
            {money(item.spent, hide)} / {money(item.weeklyLimit, hide)}
          </span>
          <span className={cn("font-medium", statusClass(item.status))}>
            {formatRatio(item.ratio)}
          </span>
        </div>
      ) : null}
      <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#2A303C]">
        <div
          className={cn("h-full rounded-full", barClass(item.status))}
          style={{ width: `${item.weeklyLimit > 0 ? width : 0}%` }}
        />
      </div>
      {item.status === "warn" ? (
        <p className="text-[11px] tone-text-warn">주간 한도의 80%를 넘었습니다.</p>
      ) : null}
      {item.status === "over" ? (
        <p className="text-[11px] tone-text-over">이번 주 한도를 넘었습니다.</p>
      ) : null}
    </div>
  );
}

function TxList({
  items,
  hide,
  onEdit,
  emptyTitle,
  emptyHint,
  showDate = true,
  selectionActive = false,
  selectedIds,
  onToggleSelect,
}: {
  items: Transaction[];
  hide: boolean;
  onEdit?: (item: Transaction) => void;
  emptyTitle?: string;
  emptyHint?: string;
  showDate?: boolean;
  selectionActive?: boolean;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1 py-5 text-center">
        <p className="text-[13px] font-normal text-[#8B95A1]">
          {emptyTitle ?? "아직 기록이 없어요."}
        </p>
        {emptyHint ? <p className="text-[12px] text-[#B0B8C1]">{emptyHint}</p> : null}
      </div>
    );
  }
  const selecting = selectionActive && Boolean(onToggleSelect);
  return (
    <div className="overflow-hidden rounded-[18px] bg-white ring-1 ring-black/[0.05] dark:bg-[#1C212B] dark:ring-white/[0.06]">
      <ul className="divide-y divide-[#F2F4F6] dark:divide-[#2A303C]">
        {items.map((item) => {
          const badge = categoryBadge(item.categoryName, item.categoryColor);
          const title = txTitle(item);
          const selected = selectedIds?.has(item.id) ?? false;
          const subParts = [
            item.memo || item.item ? item.categoryName : null,
            item.cardName,
            showDate ? formatKoreanDateShort(item.date) : null,
          ].filter(Boolean);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={selecting ? selected : undefined}
                className={cn(
                  "flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors enabled:active:bg-[#F7F8FA] disabled:cursor-default dark:enabled:active:bg-[#20252f]",
                  selecting && selected ? "bg-[#F3FBF7] dark:bg-[#163528]/50" : "",
                )}
                onClick={() => (selecting ? onToggleSelect?.(item.id) : onEdit?.(item))}
                disabled={!selecting && !onEdit}
              >
                {selecting ? (
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border transition-colors",
                      selected
                        ? "border-[#2DB87E] bg-[#2DB87E] text-white"
                        : "border-[#D7DCE1] bg-white text-transparent dark:border-[#3A414D] dark:bg-[#171A21]",
                    )}
                  >
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                ) : (
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold"
                    style={{ background: badge.bg, color: badge.fg }}
                  >
                    {badge.mark}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-medium tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
                      {title}
                    </span>
                    {item.resellBuy ? (
                      <span className="shrink-0 rounded-full bg-[#E7F5EE] px-1.5 py-0.5 text-[10px] font-medium text-[#1B7F5B] dark:bg-[#163528] dark:text-[#8EE0B8]">
                        리셀 매입
                      </span>
                    ) : item.isReward ? (
                      <span className="shrink-0 rounded-full bg-[#FFF4E5] px-1.5 py-0.5 text-[10px] font-medium text-[#C9842A]">
                        보상
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#8B95A1]">
                    {subParts.length > 0 ? (
                      <span className="truncate">{subParts.join(" · ")}</span>
                    ) : null}
                    {item.type === "expense" && item.prepaid ? (
                      <span className="shrink-0 rounded-full bg-[#E9F2FC] px-1.5 py-0.5 text-[10px] font-medium text-[#2C6BA8] dark:bg-[#16283D] dark:text-[#98C5F3]">
                        {item.prepaidSource
                          ? `선결제 · ${item.prepaidSource}`
                          : "선결제"}
                      </span>
                    ) : null}
                    {item.type === "expense" && item.installmentMonths > 1 ? (
                      <span className="shrink-0 rounded-full bg-[#F2ECFB] px-1.5 py-0.5 text-[10px] font-medium text-[#6C4CA8] dark:bg-[#2A213D] dark:text-[#C9B2F3]">
                        {item.installmentMonths}개월 할부
                        {hide
                          ? ""
                          : ` · 월 ${formatManWon(firstInstallmentAmount(item.amount, item.installmentMonths))}`}
                      </span>
                    ) : null}
                    {item.excludedFromBudget && !item.resellBuy ? (
                      <span className="shrink-0 rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-medium text-[#8B95A1] dark:bg-[#171A21]">
                        제외
                      </span>
                    ) : null}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[15px] font-semibold tracking-tight tabular-nums",
                    item.excludedFromBudget
                      ? "text-[#8B95A1]"
                      : item.type === "income"
                        ? "tone-text-ok"
                        : "text-[#191F28] dark:text-[#F2F4F6]",
                  )}
                >
                  {item.type === "income" ? "+" : "-"}
                  {money(item.amount, hide)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProgressBar({
  value,
  max,
  tone = "green",
}: {
  value: number;
  max: number;
  tone?: MeterTone;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#2A303C]">
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.round(ratio * 100)}%`, background: toneFill(tone) }}
      />
    </div>
  );
}

function CategoryDonut({
  slices,
  hide,
}: {
  slices: Array<{ name: string; amount: number; color: string }>;
  hide: boolean;
}) {
  const total = slices.reduce((s, item) => s + item.amount, 0);
  const size = 132;
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <Card>
      <p className="mb-3 text-[14px] font-semibold">어디에 썼나</p>
      {total <= 0 ? (
        <p className="text-[13px] text-[#8B95A1]">이번 달 지출이 아직 없습니다.</p>
      ) : (
        <div className="flex items-center gap-4">
          <div className="relative size-[132px] shrink-0">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                className="text-[#E5E8EB] dark:text-[#2A303C]"
                stroke="currentColor"
                strokeWidth={stroke}
              />
              {slices.map((slice) => {
                const ratio = slice.amount / total;
                const dash = c * ratio;
                const circle = (
                  <circle
                    key={slice.name}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={stroke}
                    strokeDasharray={`${dash} ${c - dash}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += dash;
                return circle;
              })}
            </svg>
            <div className="absolute inset-0 grid place-items-center">
              <span className="text-[13px] font-semibold">{money(total, hide)}</span>
            </div>
          </div>
          <ul className="min-w-0 flex-1 space-y-1.5">
            {slices.map((slice) => (
              <li key={slice.name} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <CategoryBadge name={slice.name} color={slice.color} small />
                  <span className="truncate font-medium">{slice.name}</span>
                </span>
                <span className="shrink-0 font-semibold">
                  {formatRatio(slice.amount / total)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function CheckRow({
  label,
  hint,
  done,
  onToggle,
}: {
  label: string;
  hint?: string;
  done: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 rounded-xl bg-white px-3 py-2.5 text-left dark:bg-[#171A21]"
    >
      <span>
        <span className="block text-[13px] font-medium">{label}</span>
        {hint ? <span className="block text-[11px] text-[#8B95A1]">{hint}</span> : null}
      </span>
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[11px] font-medium",
          done ? "bg-[#E5F6EE] text-[#1F9D6A]" : "bg-[#F4F5F7] text-[#8B95A1]",
        )}
      >
        {done ? "완료" : "확인"}
      </span>
    </button>
  );
}

function ToggleSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-3 rounded-xl text-left text-[14px] font-medium outline-none"
    >
      <span className="min-w-0 flex-1 text-left">{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#2DB87E]/40 group-focus-visible:ring-offset-2 dark:group-focus-visible:ring-[#3DBE86]/40 dark:group-focus-visible:ring-offset-[#171A21]",
          checked ? "bg-[#2DB87E] dark:bg-[#3DBE86]" : "bg-[#D7DCE1] dark:bg-[#3A414D]",
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full bg-white shadow-sm transition-transform duration-200",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

function CardSpendList({
  dash,
  hide,
}: {
  dash: Dashboard;
  hide: boolean;
}) {
  if ((dash.cardSpend ?? []).length === 0) {
    return (
      <p className="text-[13px] text-[#8B95A1]">아직 등록한 카드가 없어요.</p>
    );
  }
  return (
    <div className="space-y-3">
      {(dash.cardSpend ?? []).map((card) => (
        <CardSpendRow key={card.cardId} card={card} hide={hide} />
      ))}
      {dash.unassignedCardSpend > 0 ? (
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-[#8B95A1]">카드 없음</span>
          <span className="font-medium">{money(dash.unassignedCardSpend, hide)}</span>
        </div>
      ) : null}
    </div>
  );
}

function CardSpendRow({ card, hide }: { card: CardSpend; hide: boolean }) {
  const limitTone =
    card.status === "over" ? "over" : card.status === "warn" ? "warn" : "green";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-[14px] font-semibold">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: card.color }} />
          <span className="truncate">{card.name}</span>
        </span>
        <span className="shrink-0 text-[14px] font-semibold">{money(card.spent, hide)}</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <div className="min-w-0 rounded-xl bg-[#F7F8FA] px-2 py-1.5 dark:bg-[#1C212B]">
          <p className="truncate text-[10px] font-normal text-[#8B95A1]">실제 사용</p>
          <p className="truncate text-[12px] font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
            {money(card.spent, hide)}
          </p>
        </div>
        <div className="min-w-0 rounded-xl bg-[#F7F8FA] px-2 py-1.5 dark:bg-[#1C212B]">
          <p className="truncate text-[10px] font-normal text-[#8B95A1]">선결제</p>
          <p
            className={cn(
              "truncate text-[12px] font-semibold tabular-nums",
              card.prepaidThisMonth > 0
                ? "text-[#191F28] dark:text-[#F2F4F6]"
                : "text-[#B0B8C1] dark:text-[#6B7684]",
            )}
          >
            {money(card.prepaidThisMonth, hide)}
          </p>
        </div>
        <div className="min-w-0 rounded-xl bg-[#F7F8FA] px-2 py-1.5 dark:bg-[#1C212B]">
          <p className="truncate text-[10px] font-normal text-[#8B95A1]">결제일 납부액</p>
          <p className="truncate text-[12px] font-semibold tabular-nums text-[#1F9D6A]">
            {money(card.nextMonthExpected, hide)}
          </p>
        </div>
      </div>
      {card.paybackDeduction > 0 ? (
        <p className="text-right text-[11px] font-medium tabular-nums text-[#1F9D6A]">
          모두의카드 페이백 차감 −{money(card.paybackDeduction, hide)}
        </p>
      ) : null}
      {card.monthLimit > 0 ? (
        <>
          <div className="flex items-center justify-between text-[12px] text-[#8B95A1]">
            <span>
              {money(card.spent, hide)} / {compactMoney(card.monthLimit, hide)}
            </span>
            <span className={cn("font-medium", statusClass(card.status))}>
              {formatRatio(card.ratio)}
              {" · "}
              {card.remaining >= 0
                ? `${compactMoney(card.remaining, hide)} 남음`
                : `${compactMoney(Math.abs(card.remaining), hide)} 초과`}
            </span>
          </div>
          <ProgressBar value={card.spent} max={card.monthLimit} tone={limitTone} />
        </>
      ) : (
        <p className="text-[12px] text-[#8B95A1]">한도 없음</p>
      )}
      {card.performanceTarget > 0 ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span
              className={cn(
                "font-medium",
                card.performanceMet ? "tone-text-ok" : "tone-text-warn",
              )}
            >
              {card.performanceMet
                ? "실적 충족"
                : `실적 ${compactMoney(card.performanceRemaining, hide)} 남음 · 하루 ${compactMoney(card.performanceDailyNeed, hide)}`}
            </span>
            <span className="text-[#8B95A1]">{formatRatio(card.performanceRatio)}</span>
          </div>
          <ProgressBar
            value={card.spent}
            max={card.performanceTarget}
            tone={card.performanceMet ? "green" : "warn"}
          />
        </div>
      ) : (
        <p className="text-[12px] text-[#8B95A1]">실적 없음</p>
      )}
      {card.billingDay > 0 ? (
        <p className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          {card.billingDay}일 결제 {money(card.dueAmount, hide)}
          {card.daysUntilDue === 0 ? " · 오늘" : ` · ${card.daysUntilDue}일 뒤`}
          {card.prepaidDeduction > 0
            ? ` · 선결제 ${money(card.prepaidDeduction, hide)} 차감`
            : ""}
          {card.paybackDeduction > 0
            ? ` · 페이백 ${money(card.paybackDeduction, hide)} 차감`
            : ""}
        </p>
      ) : null}
      <BenefitTags benefit={card.benefit} className="mt-0.5" />
    </div>
  );
}

function DebtGaugeCard({
  debt,
  hide,
  onEdit,
  onRepay,
}: {
  debt: DebtSummary;
  hide: boolean;
  onEdit: () => void;
  onRepay: () => void;
}) {
  const configured = debt.initialAmount > 0;
  const done = configured && debt.remainingAmount <= 0;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <HandCoins className="size-4 text-[#1F9D6A]" />
          빚 갚기
        </p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
          onClick={onEdit}
        >
          {configured ? "빚 설정" : "빚 설정하기"}
        </button>
      </div>
      {!configured ? (
        <button
          type="button"
          className="mt-2.5 w-full rounded-xl border border-dashed border-[#D7DCE1] px-3.5 py-3.5 text-left text-[12.5px] font-medium text-[#6B7684] dark:border-[#2A303C]"
          onClick={onEdit}
        >
          아직 설정한 빚이 없어요.{" "}
          <span className="font-medium text-[#1F9D6A]">빚 설정하기 →</span>
        </button>
      ) : (
        <>
          <div className="mt-2 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11.5px] font-normal text-[#8B95A1]">남은 빚</p>
              <p className="mt-0.5 text-[26px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(debt.remainingAmount, hide)}
              </p>
            </div>
            <p className="shrink-0 text-[15px] font-semibold tabular-nums text-[#1F9D6A]">
              {done ? "완납!" : formatRatio(debt.progress)}
            </p>
          </div>
          <div className="mt-3">
            <ProgressBar value={debt.repaidAmount} max={debt.initialAmount} />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px] text-[#8B95A1]">
            <span className="tabular-nums">
              갚은 돈 {money(debt.repaidAmount, hide)} / {money(debt.initialAmount, hide)}
            </span>
            <span className="shrink-0 font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              {debt.payoffLabel ||
                (debt.monthlyTarget > 0
                  ? `${debt.monthsLeft}개월 남음`
                  : "월 목표를 정하면 완납일이 보여요")}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[#6B7684]">
            <span>월 목표 {money(debt.monthlyTarget, hide)}</span>
            {debt.payday ? <span>· {debt.payday}일 상환</span> : null}
            <span>· 이번 달 {money(debt.repaidThisMonth, hide)} 갚음</span>
          </div>
          <div className="mt-2 flex gap-1.5 text-[10.5px] font-medium">
            {([25, 50, 75, 100] as const).map((pct) => (
              <span
                key={pct}
                className={cn(
                  "rounded-full px-2 py-0.5",
                  debt.milestone >= pct
                    ? "tone-soft-ok"
                    : "bg-[#F2F4F6] text-[#A7B0BA] dark:bg-[#1C212B] dark:text-[#5B6673]",
                )}
              >
                {pct === 100 ? "완납" : `${pct}%`}
              </span>
            ))}
          </div>
          <Button
            type="button"
            disabled={debt.remainingAmount <= 0}
            className="mt-3 h-10 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
            onClick={onRepay}
          >
            {debt.remainingAmount <= 0 ? "완납했어요!" : "빚 갚기"}
          </Button>
          {debt.repayments.length > 0 ? (
            <details className="mt-2.5">
              <summary className="cursor-pointer list-none text-[11.5px] font-medium text-[#8B95A1]">
                상환 기록 {debt.repayments.length}건
              </summary>
              <ul className="mt-1.5 space-y-1">
                {debt.repayments.slice(0, 8).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-[11.5px]"
                  >
                    <span className="min-w-0 truncate text-[#6B7684]">
                      {formatKoreanDateShort(item.date)} ·{" "}
                      {item.memo ||
                        (item.sourceKind === "resist"
                          ? "참음 적립"
                          : item.sourceKind === "side_split"
                            ? "부업 분배"
                            : "수동 상환")}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {money(item.amount, hide)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </Card>
  );
}

function DebtSheet({
  open,
  debt,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  debt: DebtSummary;
  busy: boolean;
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [initial, setInitial] = useState("");
  const [remaining, setRemaining] = useState("");
  const [target, setTarget] = useState("");
  const [payday, setPayday] = useState("");

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInitial(toManWonInput(debt.initialAmount || 0));
    setRemaining(toManWonInput(debt.remainingAmount || 0));
    setTarget(toManWonInput(debt.monthlyTarget || 0));
    setPayday(debt.payday ? String(debt.payday) : "");
    // Reset only when the sheet opens, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="빚 설정">
      <ModalShell title="빚 설정" onClose={onClose}>
        <Field label="처음 빚">
          <ManWonInput value={initial} onChange={setInitial} />
        </Field>
        <Field label="남은 빚">
          <ManWonInput value={remaining} onChange={setRemaining} />
        </Field>
        <Field label="월 목표 상환액">
          <ManWonInput value={target} onChange={setTarget} />
        </Field>
        <Field label="빚 상환일 (선택)">
          <Input
            value={payday}
            onChange={(e) =>
              setPayday(e.target.value.replace(/\D/g, "").slice(0, 2))
            }
            placeholder="예: 10"
            inputMode="numeric"
          />
        </Field>
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={async () => {
            const ok = await onSave({
              action: "save_debt",
              initialAmount: parseManWonInput(initial) ?? 0,
              remainingAmount: parseManWonInput(remaining) ?? 0,
              monthlyTarget: parseManWonInput(target) ?? 0,
              payday: payday ? Number(payday) : null,
            });
            if (ok) onClose();
          }}
        >
          저장
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

function RepayModal({
  open,
  debt,
  hide,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  debt: DebtSummary;
  hide: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (amount: number, memo: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAmount("");
    setMemo("");
  }, [open]);
  const parsed = parseWonInput(amount) ?? 0;
  const savedMonths = parsed > 0
    ? extraRepaymentMonthsSaved(debt.remainingAmount, parsed, debt.monthlyTarget)
    : 0;
  const remainingAfter = Math.max(0, debt.remainingAmount - parsed);
  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="빚 갚기">
      <ModalShell title="빚 갚기" onClose={onClose}>
        <p className="text-[12px] text-[#8B95A1]">
          남은 빚 {money(debt.remainingAmount, hide)} · 월 목표 {money(debt.monthlyTarget, hide)}
        </p>
        <WonInput value={amount} onChange={setAmount} placeholder="갚은 금액" />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        <Input
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="메모 (선택)"
        />
        {parsed > 0 ? (
          <Card className="space-y-1">
            <p className="text-[12px] text-[#8B95A1]">
              갚고 나면 <b className="font-semibold text-[#191F28] dark:text-[#F2F4F6]">{money(remainingAfter, hide)}</b>
            </p>
            {remainingAfter <= 0 ? (
              <p className="text-[13px] font-semibold tone-text-ok">완납! 빚에서 자유로워요</p>
            ) : savedMonths > 0 ? (
              <p className="text-[13px] font-semibold text-[#1F9D6A]">
                완납일 {savedMonths}개월 당겨졌어요!
              </p>
            ) : (
              <p className="text-[12px] font-normal text-[#6B7684]">한 번 더 디뎠어요</p>
            )}
          </Card>
        ) : null}
        <Button
          type="button"
          disabled={busy || parsed <= 0}
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => void onSubmit(parsed, memo)}
        >
          빚 갚기 기록
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

function JarCards({
  jars,
  hide,
  onOpen,
  onAdd,
}: {
  jars: SavingsJar[];
  hide: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <Card>
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[14px] font-semibold">목적별 저금통</p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
          onClick={onAdd}
        >
          + 추가
        </button>
      </div>
      {jars.length === 0 ? (
        <p className="mt-2 text-[12.5px] text-[#8B95A1]">
          아직 저금통이 없어요. + 추가로 목적을 만들어 보세요.
        </p>
      ) : (
      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {jars.map((jar) => (
          <button
            key={jar.id}
            type="button"
            onClick={() => onOpen(jar.id)}
            className="flex h-full flex-col justify-between rounded-xl bg-white px-3 py-2.5 text-left transition-colors hover:bg-[#F2F4F6] dark:bg-[#171A21] dark:hover:bg-[#20252f]"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: jar.color }}
              />
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                {jar.name}
              </span>
            </div>
            <p className="mt-1.5 text-[19px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
              {money(jar.balance, hide)}
            </p>
            <p className="mt-1 text-[10.5px] text-[#8B95A1]">
              {jar.targetAmount > 0
                ? `목표 ${compactMoney(jar.targetAmount, hide)} · ${formatRatio(jar.ratio)}`
                : "목표 자유"}
            </p>
            <div className="mt-1.5 h-2.5">
              {jar.targetAmount > 0 ? (
                <ProgressBar value={jar.balance} max={jar.targetAmount} />
              ) : null}
            </div>
            <p className="mt-1.5 text-[10.5px] font-normal text-[#8B95A1]">
              눌러서 적립·인출
            </p>
          </button>
        ))}
      </div>
      )}
    </Card>
  );
}

function JarSheet({
  open,
  jar,
  hide,
  busy,
  onClose,
  onAction,
}: {
  open: boolean;
  jar: SavingsJar | null;
  hide: boolean;
  busy: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => Promise<PostResult | null>;
}) {
  const isNew = !jar;
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(JAR_COLORS[1]);
  const [target, setTarget] = useState("");
  const [entryKind, setEntryKind] = useState<"deposit" | "withdraw">("deposit");
  const [entryAmount, setEntryAmount] = useState("");
  const [entryMemo, setEntryMemo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(jar?.name ?? "");
    setColor(jar?.color ?? JAR_COLORS[1]);
    setTarget(toManWonInput(jar?.targetAmount || 0));
    setEntryKind("deposit");
    setEntryAmount("");
    setEntryMemo("");
    // Reset when the sheet opens for a jar, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, jar?.id]);

  const parsedEntry = parseWonInput(entryAmount) ?? 0;

  async function addEntry() {
    if (!jar || parsedEntry <= 0 || saving) return;
    setSaving(true);
    try {
      const next = await onAction({
        action: "add_jar_entry",
        jarId: jar.id,
        kind: entryKind,
        amount: parsedEntry,
        memo: entryMemo,
      });
      if (next) {
        setEntryAmount("");
        setEntryMemo("");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={jar ? jar.name : "저금통 추가"}>
      <ModalShell title={jar ? jar.name : "저금통 추가"} onClose={onClose}>
        {jar ? (
          <>
            <div className="rounded-xl bg-[#F7F8FA] px-4 py-3.5 dark:bg-[#1C212B]">
              <p className="text-[11.5px] font-normal text-[#8B95A1]">지금 잔액</p>
              <p className="mt-1 text-[26px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(jar.balance, hide)}
              </p>
              {jar.targetAmount > 0 ? (
                <div className="mt-2.5">
                  <ProgressBar value={jar.balance} max={jar.targetAmount} />
                  <p className="mt-1 text-[11px] text-[#8B95A1]">
                    목표 {money(jar.targetAmount, hide)} · {formatRatio(jar.ratio)}
                  </p>
                </div>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
              {(
                [
                  { id: "deposit" as const, label: "적립" },
                  { id: "withdraw" as const, label: "인출" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEntryKind(item.id)}
                  className={cn(
                    "rounded-lg py-2 text-[12.5px] font-medium transition-colors",
                    entryKind === item.id
                      ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                      : "text-[#6B7684]",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <WonInput value={entryAmount} onChange={setEntryAmount} placeholder="금액" />
            <Input
              value={entryMemo}
              onChange={(e) => setEntryMemo(e.target.value)}
              placeholder="메모 (선택)"
            />
            <Button
              type="button"
              disabled={busy || saving || parsedEntry <= 0}
              className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
              onClick={() => void addEntry()}
            >
              {entryKind === "deposit" ? "적립하기" : "인출하기"}
            </Button>
            {jar.entries.length > 0 ? (
              <ul className="space-y-1.5 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
                {jar.entries.slice(0, 10).map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="min-w-0 truncate text-[#6B7684]">
                      {formatKoreanDateShort(entry.date)} ·{" "}
                      {entry.memo ||
                        (entry.kind === "withdraw"
                          ? "인출"
                          : entry.kind === "resist"
                            ? "참음 적립"
                            : entry.kind === "side_split"
                              ? "부업 분배"
                              : "적립")}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 font-semibold tabular-nums",
                        entry.kind === "withdraw"
                          ? "tone-text-over"
                          : "tone-text-ok",
                      )}
                    >
                      {entry.kind === "withdraw" ? "−" : "+"}
                      {money(entry.amount, hide)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
        <div className="border-t border-dashed border-[#E5E8EB] pt-3 dark:border-[#2A303C]">
          <p className="mb-2 text-[12.5px] font-medium">
            {isNew ? "새 저금통" : "저금통 정보"}
          </p>
          <Field label="이름">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 30))}
              placeholder="예: 비상금 저금통"
            />
          </Field>
          <div className="mt-2">
            <p className="mb-1.5 text-[12px] font-normal text-[#4E5968] dark:text-[#C5CDD6]">
              색
            </p>
            <div className="flex gap-1.5">
              {JAR_COLORS.map((tone) => (
                <button
                  key={tone}
                  type="button"
                  aria-label="색 선택"
                  onClick={() => setColor(tone)}
                  className={cn(
                    "size-7 rounded-full border-2 transition-transform",
                    color === tone
                      ? "scale-110 border-[#191F28] dark:border-[#F2F4F6]"
                      : "border-transparent",
                  )}
                  style={{ background: tone }}
                />
              ))}
            </div>
          </div>
          <div className="mt-2">
            <Field label="목표 금액 (선택)">
              <ManWonInput value={target} onChange={setTarget} />
            </Field>
          </div>
          <Button
            type="button"
            disabled={busy}
            className="mt-3 h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
            onClick={async () => {
              const next = await onAction(
                jar
                  ? {
                      action: "update_jar",
                      id: jar.id,
                      name,
                      color,
                      targetAmount: parseManWonInput(target) ?? 0,
                    }
                  : {
                      action: "add_jar",
                      name,
                      color,
                      targetAmount: parseManWonInput(target) ?? 0,
                    },
              );
              if (next) onClose();
            }}
          >
            {isNew ? "저금통 만들기" : "정보 저장"}
          </Button>
          {jar ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 h-10 w-full rounded-xl text-[#F04452]"
              onClick={async () => {
                const next = await onAction({ action: "delete_jar", id: jar.id });
                if (next) onClose();
              }}
            >
              저금통 삭제
            </Button>
          ) : null}
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

function ResistDexCard({
  summary,
  hide,
  onResist,
  onOpenSettings,
}: {
  summary: ResistSummary;
  hide: boolean;
  onResist: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <BadgeCheck className="size-4 text-[#E91E8C]" />
          내가 지켜낸 돈 도감
        </p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
          onClick={onOpenSettings}
        >
          문구 수정
        </button>
      </div>
      <p className="mt-2 text-[17px] leading-snug font-semibold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
        {summary.headline}
      </p>
      <p className="mt-1 text-[11.5px] text-[#8B95A1]">
        지금까지 총 {money(summary.total, hide)} 참음 · 이번 달{" "}
        {money(summary.thisMonth, hide)}
      </p>
      {summary.nextAmount != null ? (
        <div className="mt-2.5">
          <div className="mb-1 flex justify-between gap-2 text-[11.5px] text-[#8B95A1]">
            <span className="truncate">다음 단계 · {summary.nextLabel}</span>
            <span className="shrink-0 font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              {money(summary.remainingToNext, hide)} 남음
            </span>
          </div>
          <ProgressBar value={summary.progressToNext * 100} max={100} />
        </div>
      ) : (
        <p className="mt-2 text-[12px] font-medium tone-text-ok">도감 완주!</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        {summary.items.map((item) => (
          <div
            key={item.amount}
            className={cn(
              "flex items-center justify-between gap-1 rounded-xl border px-2.5 py-1.5",
              item.achieved
                ? "border-[#2DB87E]/40 bg-[#E5F6EE] dark:border-[#3DBE86]/40 dark:bg-[#163528]"
                : "border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#171A21]",
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-normal text-[#8B95A1]">
                {formatManWon(item.amount)}
              </span>
              <span
                className={cn(
                  "block truncate text-[11.5px] font-medium",
                  item.achieved
                    ? "text-[#1F9D6A] dark:text-[#1F9D6A]"
                    : "text-[#6B7684] dark:text-[#8B95A1]",
                )}
              >
                {item.label}
              </span>
            </span>
            {item.achieved ? (
              <Check className="size-3.5 shrink-0 text-[#1F9D6A]" strokeWidth={3} />
            ) : null}
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        className="mt-3 h-10 w-full rounded-xl"
        onClick={onResist}
      >
        참음 기록하기
      </Button>
    </Card>
  );
}

function BudgetZeroCard({
  plan,
  busy,
  onSave,
}: {
  plan: BudgetPlan;
  busy: boolean;
  onSave: (allocations: Record<string, number>) => Promise<boolean>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const bucket of plan.buckets) {
      init[bucket.id] = toManWonInput(bucket.amount || 0);
    }
    return init;
  });
  const assigned = plan.buckets.reduce(
    (sum, bucket) => sum + (parseManWonInput(values[bucket.id] ?? "") ?? 0),
    0,
  );
  const unassigned = plan.expectedIncome - assigned;
  const perfect = unassigned === 0;

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <Coins className="size-4 text-[#1F9D6A]" />
          0원 예산 배분
        </p>
        <span className="text-[11.5px] font-normal text-[#8B95A1]">
          이번 달 예상 수입 {formatWon(plan.expectedIncome)}
        </span>
      </div>
      <p className="mt-1 text-[11.5px] text-[#8B95A1]">
        예상 총수입 {formatWon(plan.expectedIncome)}을 바구니에 나눠 담아 보세요
      </p>
      <div className="mt-3 space-y-2">
        {plan.buckets.map((bucket) => (
          <div key={bucket.id} className="flex items-center gap-2">
            <span className="w-[92px] shrink-0 truncate text-[12.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              {bucket.label}
            </span>
            <ManWonInput
              className="flex-1"
              value={values[bucket.id] ?? ""}
              onChange={(next) =>
                setValues((prev) => ({ ...prev, [bucket.id]: next }))
              }
              placeholder="0"
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
        <span className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          남은 미배분 금액
        </span>
        <span
          className={cn(
            "flex items-center gap-1 text-[13px] font-semibold tabular-nums",
            perfect ? "tone-text-ok" : unassigned > 0 ? "tone-text-warn" : "tone-text-over",
          )}
        >
          {perfect ? <CircleCheck className="size-4" /> : null}
          {unassigned === 0
            ? "0원 · 완벽 배분!"
            : unassigned > 0
              ? `${formatWon(unassigned)} 남음`
              : `${formatWon(Math.abs(unassigned))} 초과`}
        </span>
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-[#8B95A1]">
        <span>배분한 돈 {formatWon(assigned)}</span>
        <span>예상 수입 {formatWon(plan.expectedIncome)}</span>
      </div>
      <Button
        type="button"
        disabled={busy}
        className="mt-3 h-10 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
        onClick={() => {
          const allocations: Record<string, number> = {};
          for (const bucket of plan.buckets) {
            allocations[bucket.id] = parseManWonInput(values[bucket.id] ?? "") ?? 0;
          }
          void onSave(allocations);
        }}
      >
        배분 저장
      </Button>
    </Card>
  );
}

function GoalsPane({
  dash,
  hide,
  goals,
  emergencyRatio,
  onAction,
  onPink,
  onOpenGoal,
  onAddGoal,
  onOpenMoney,
  onOpenCategory,
  onAddCategory,
  onOpenBills,
  onAddSalary,
  onAddSide,
  onOpenCardSettings,
  onGoSettingsCards,
  onOpenSettings,
  onBuy,
  onResist,
  onToast,
}: {
  dash: Dashboard;
  hide: boolean;
  goals: SavingsGoal[];
  emergencyRatio: number;
  onAction: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onPink: (state: PinkCelebrationState) => void;
  onOpenGoal: (id: string) => void;
  onAddGoal: () => void;
  onOpenMoney: () => void;
  onOpenCategory: (id: string) => void;
  onAddCategory: () => void;
  onOpenBills: () => void;
  onAddSalary: () => void;
  onAddSide: () => void;
  onOpenCardSettings: (id: string) => void;
  onGoSettingsCards: () => void;
  onOpenSettings: () => void;
  onBuy: () => void;
  onResist: () => void;
  onToast: (message: string) => void;
}) {
  const [debtSheetOpen, setDebtSheetOpen] = useState(false);
  const [repayOpen, setRepayOpen] = useState(false);
  const [jarSheet, setJarSheet] = useState<string | "new" | null>(null);
  const jarForSheet =
    jarSheet && jarSheet !== "new"
      ? ((dash.savingsJars ?? []).find((jar) => jar.id === jarSheet) ?? null)
      : null;

  async function handleRepay(amount: number, memo: string) {
    const prevMilestone = dash.debt.milestone;
    const before = dash.debt.remainingAmount;
    const savedMonths = extraRepaymentMonthsSaved(before, amount, dash.debt.monthlyTarget);
    const next = await onAction({
      action: "add_debt_repayment",
      amount,
      memo,
      date: dash.today,
    });
    if (!next) return;
    setRepayOpen(false);
    const after = next.debt;
    if (after.milestone > prevMilestone) {
      onPink({
        key: Date.now(),
        title: after.milestone >= 100 ? "빚 완납! 해냈어!" : `빚 ${after.milestone}% 돌파!`,
        message: debtMilestoneMessage(after.milestone) ?? "갚아냈어요!",
        detail:
          savedMonths > 0
            ? `완납일 ${savedMonths}개월 당겨졌어요!`
            : `남은 빚 ${money(after.remainingAmount, hide)}`,
      });
    } else {
      onToast(
        savedMonths > 0
          ? `빚 갚기 기록 · 완납일 ${savedMonths}개월 당겨졌어요!`
          : "빚 갚기 기록했어요",
      );
    }
  }

  const weekTone = usedTone(dash.weekExpense, dash.weeklyLivingBudget);
  const monthTone = usedTone(dash.monthExpense, dash.livingBudget);
  const mealSpend = dash.foodSpend.filter((item) => item.foodBucket === "meal");
  const drinkSpend = dash.foodSpend.filter((item) => item.foodBucket === "drink");
  const mealLimit = mealSpend.reduce((s, c) => s + c.weeklyLimit, 0);
  const drinkLimit = drinkSpend.reduce((s, c) => s + c.weeklyLimit, 0);
  const mealSpent = mealSpend.reduce((s, c) => s + c.spent, 0);
  const drinkSpent = drinkSpend.reduce((s, c) => s + c.spent, 0);
  const otherSpend = dash.categorySpend.filter((c) => !c.foodBucket);
  const foodTone = usedTone(dash.monthFood, dash.foodMonthLimit);
  const limitItems = [...dash.foodSpend, ...otherSpend];
  const overLimitCount = limitItems.filter((item) => item.status === "over").length;
  const paydayDoneCount = [
    dash.paydayCheck.savingsDone,
    dash.paydayCheck.emergencyDone,
    dash.paydayCheck.investDone,
    dash.paydayCheck.subsReviewed,
  ].filter(Boolean).length;
  const paydayLabel = dash.daysUntilPayday === 0 ? "오늘" : `${dash.daysUntilPayday}일 뒤`;
  const cardCount = (dash.cardSpend ?? []).length;

  return (
    <div className="space-y-3">
      <DebtGaugeCard
        debt={dash.debt}
        hide={hide}
        onEdit={() => setDebtSheetOpen(true)}
        onRepay={() => setRepayOpen(true)}
      />

      <JarCards
        jars={dash.savingsJars ?? []}
        hide={hide}
        onOpen={(id) => setJarSheet(id)}
        onAdd={() => setJarSheet("new")}
      />

      <ResistDexCard
        summary={dash.resistSummary}
        hide={hide}
        onResist={onResist}
        onOpenSettings={onOpenSettings}
      />

      <BudgetZeroCard
        key={`${dash.budgetPlan.periodKey}-${dash.budgetPlan.updatedAt ?? ""}-${dash.budgetPlan.buckets.map((b) => b.id).join(",")}`}
        plan={dash.budgetPlan}
        busy={false}
        onSave={async (allocations) => {
          const next = await onAction({
            action: "set_budget_allocations",
            periodKey: dash.budgetPlan.periodKey,
            allocations,
          });
          if (next) onToast("0원 예산 배분을 저장했어요");
          return Boolean(next);
        }}
      />

      {dash.budgetActive ? (
        <>
      <button type="button" className="block w-full text-left" onClick={onOpenMoney}>
        <Card>
          <p className="text-[12px] font-normal text-[#8B95A1]">월급 배분</p>
          <p className="mt-1 text-[22px] font-semibold">{money(dash.livingBudget, hide)}</p>
          <p className="mt-1 text-[12px] text-[#8B95A1]">
            생활비 · 월급 {money(dash.settings.salaryAmount, hide)}
          </p>
        </Card>
      </button>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[14px] font-semibold">이번 주 생활비</p>
          <p className={cn("text-[13px] font-medium", toneText(weekTone))}>
            {dash.weekLivingLeft >= 0
              ? `${money(dash.weekLivingLeft, hide)} 남음`
              : `${money(Math.abs(dash.weekLivingLeft), hide)} 초과`}
          </p>
        </div>
        <div className="mb-2 flex items-end justify-between">
          <p className="text-[12px] text-[#8B95A1]">
            {money(dash.weekExpense, hide)} / {money(dash.weeklyLivingBudget, hide)}
          </p>
          <p className={cn("text-[16px] font-semibold", toneText(weekTone))}>
            {dash.weeklyLivingBudget > 0
              ? formatRatio(dash.weekExpense / dash.weeklyLivingBudget)
              : "—"}
          </p>
        </div>
        <ProgressBar value={dash.weekExpense} max={dash.weeklyLivingBudget} tone={weekTone} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[14px] font-semibold">이번 달 생활비</p>
          <p className={cn("text-[13px] font-medium", toneText(monthTone))}>
            {dash.livingLeft >= 0
              ? `${money(dash.livingLeft, hide)} 남음`
              : `${money(Math.abs(dash.livingLeft), hide)} 초과`}
          </p>
        </div>
        <div className="mb-2 flex items-end justify-between">
          <p className="text-[12px] text-[#8B95A1]">
            {money(dash.monthExpense, hide)} / {money(dash.livingBudget, hide)}
          </p>
          <p className={cn("text-[16px] font-semibold", toneText(monthTone))}>
            {dash.livingBudget > 0 ? formatRatio(dash.monthExpense / dash.livingBudget) : "—"}
          </p>
        </div>
        <ProgressBar value={dash.monthExpense} max={dash.livingBudget} tone={monthTone} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[14px] font-semibold">이번 달 식비</p>
          <p className={cn("text-[13px] font-medium", toneText(foodTone))}>
            {dash.foodMonthLeft >= 0
              ? `${money(dash.foodMonthLeft, hide)} 남음`
              : `${money(Math.abs(dash.foodMonthLeft), hide)} 초과`}
          </p>
        </div>
        <div className="mb-2 flex items-end justify-between gap-2">
          <p className="text-[12px] text-[#8B95A1]">
            {money(dash.monthFood, hide)} / {money(dash.foodMonthLimit, hide)}
            {dash.settings.salaryAmount > 0
              ? ` · 월급의 ${formatRatio(dash.foodSalaryRatio)}`
              : ""}
          </p>
          <p className={cn("text-[16px] font-semibold", toneText(foodTone))}>
            {dash.foodMonthLimit > 0 ? formatRatio(dash.monthFood / dash.foodMonthLimit) : "—"}
          </p>
        </div>
        <ProgressBar value={dash.monthFood} max={dash.foodMonthLimit} tone={foodTone} />
      </Card>

      <Card>
        <p className="mb-3 text-[14px] font-semibold">이번 주 식비</p>
        <div className="space-y-3">
          {(
            [
              { id: "meal" as const, spent: mealSpent, limit: mealLimit },
              { id: "drink" as const, spent: drinkSpent, limit: drinkLimit },
            ] as const
          ).map((row) => {
            const tone = usedTone(row.spent, row.limit);
            return (
              <div key={row.id}>
                <div className="mb-1 flex items-center justify-between text-[13px]">
                  <span className="font-normal">{FOOD_BUCKET_LABEL[row.id]}</span>
                  <span className={cn("font-medium", toneText(tone))}>
                    {row.limit - row.spent >= 0
                      ? `${money(row.limit - row.spent, hide)} 남음`
                      : `${money(row.spent - row.limit, hide)} 초과`}
                  </span>
                </div>
                <div className="mb-1 flex justify-between text-[12px] text-[#8B95A1]">
                  <span>
                    {money(row.spent, hide)} / {money(row.limit, hide)}
                  </span>
                  <span className={cn("font-semibold", toneText(tone))}>
                    {row.limit > 0 ? formatRatio(row.spent / row.limit) : "—"}
                  </span>
                </div>
                <ProgressBar value={row.spent} max={row.limit} tone={tone} />
              </div>
            );
          })}
        </div>
      </Card>

      <AccordionSection
        title="이번 주 항목 한도"
        summary={
          overLimitCount > 0
            ? `${limitItems.length}개 중 ${overLimitCount}개 초과`
            : `${limitItems.length}개 항목`
        }
        action={
          <button
            type="button"
            className="py-1 text-[12px] font-medium text-[#1F9D6A]"
            onClick={onAddCategory}
          >
            추가
          </button>
        }
        defaultOpen
      >
        <div className="space-y-3">
          {limitItems.map((item) => (
            <button
              key={item.categoryId}
              type="button"
              className="block w-full text-left"
              onClick={() => onOpenCategory(item.categoryId)}
            >
              <LimitRow item={item} hide={hide} />
            </button>
          ))}
        </div>
      </AccordionSection>
        </>
      ) : (
        <Card>
          <p className="text-[13px] font-semibold">워밍업 기록 모드</p>
          <p className="mt-2 text-[18px] font-semibold">
            {money(dash.monthExpense, hide)}{" "}
            <span className="text-[11px] font-normal text-[#8B95A1]">이번 달 쓴 금액</span>
          </p>
          <button
            type="button"
            className="mt-2 text-[12px] font-medium text-[#1F9D6A]"
            onClick={onOpenMoney}
          >
            월급 배분 미리 설정하기 →
          </button>
        </Card>
      )}

      <AccordionSection
        title="저축 목표"
        summary={goals.length > 0 ? `${goals.length}개 진행 중` : "목표를 더해 보세요"}
        action={
          <button
            type="button"
            className="py-1 text-[12px] font-medium text-[#1F9D6A]"
            onClick={onAddGoal}
          >
            추가
          </button>
        }
      >
        {goals.length === 0 ? (
          <button
            type="button"
            className="w-full text-left text-[13px] leading-5 text-[#8B95A1]"
            onClick={onAddGoal}
          >
            아직 저축 목표가 없어요. 여행 자금처럼 하나 추가해 볼까요?
          </button>
        ) : (
          <div className="space-y-3">
            {goals.map((goal) => (
              <button
                key={goal.id}
                type="button"
                className="block w-full text-left"
                onClick={() => onOpenGoal(goal.id)}
              >
                <div className="mb-1 flex items-center justify-between text-[13px]">
                  <span className="font-medium">{goal.name}</span>
                  <span className="font-medium text-[#1F9D6A]">
                    {formatRatio(goal.ratio)}
                  </span>
                </div>
                <p className="mb-1 text-[12px] text-[#8B95A1]">
                  {money(goal.savedAmount, hide)} / {money(goal.targetAmount, hide)}
                  {goal.monthsLeft > 0 ? ` · ${goal.monthsLeft}개월 남음` : ""}
                </p>
                <ProgressBar value={goal.savedAmount} max={goal.targetAmount} />
              </button>
            ))}
          </div>
        )}
      </AccordionSection>

      <AccordionSection title="비상금" summary={formatRatio(emergencyRatio)}>
        <button type="button" className="block w-full text-left" onClick={onOpenMoney}>
          <p className="mb-2 text-[12px] text-[#8B95A1]">
            {money(dash.settings.emergencySaved, hide)} / {money(dash.emergencyTarget, hide)}
          </p>
          <ProgressBar value={dash.settings.emergencySaved} max={dash.emergencyTarget} />
        </button>
      </AccordionSection>

      <AccordionSection
        title="월급날 체크"
        summary={`${paydayLabel} · ${paydayDoneCount}/4 완료`}
      >
        <div className="space-y-2">
          {dash.paydayAdjusted ? (
            <p className="px-1 text-[11.5px] font-normal tone-text-ok">
              월급날 {paydayHint(dash.settings, dash.paydayDate, true)} → 입금일 기준으로 챙겨요.
            </p>
          ) : null}
          <CheckRow
            label="저축 이체"
            hint={money(dash.transferSavings, hide)}
            done={dash.paydayCheck.savingsDone}
            onToggle={() =>
              onAction({
                action: "update_payday_check",
                periodKey: dash.periodKey,
                savingsDone: !dash.paydayCheck.savingsDone,
              })
            }
          />
          <CheckRow
            label="비상금 이체"
            hint={money(dash.settings.emergencyAmount, hide)}
            done={dash.paydayCheck.emergencyDone}
            onToggle={() =>
              onAction({
                action: "update_payday_check",
                periodKey: dash.periodKey,
                emergencyDone: !dash.paydayCheck.emergencyDone,
              })
            }
          />
          <CheckRow
            label={`${dash.settings.investName} 매수`}
            hint={money(dash.investMonthly, hide)}
            done={dash.paydayCheck.investDone}
            onToggle={() =>
              onAction({
                action: "update_payday_check",
                periodKey: dash.periodKey,
                investDone: !dash.paydayCheck.investDone,
              })
            }
          />
          <CheckRow
            label="안 쓰는 구독 확인"
            hint="구독 목록을 한 번 봅니다"
            done={dash.paydayCheck.subsReviewed}
            onToggle={() =>
              onAction({
                action: "update_payday_check",
                periodKey: dash.periodKey,
                subsReviewed: !dash.paydayCheck.subsReviewed,
              })
            }
          />
        </div>
      </AccordionSection>

      <AccordionSection
        title="이번 달 들어옴과 나갈 돈"
        summary={`들어옴 ${money(dash.monthIncome, hide)}`}
      >
        <CashflowGlance
          embedded
          dash={dash}
          hide={hide}
          onOpenMoney={onOpenMoney}
          onAddSalary={onAddSalary}
          onAddSide={onAddSide}
          onOpenCard={onOpenCardSettings}
        />
      </AccordionSection>

      <AccordionSection
        title="이번 달 카드"
        summary={cardCount > 0 ? money(dash.cardMonthTotal, hide) : "카드를 추가해 보세요"}
        action={
          <button
            type="button"
            className="py-1 text-[12px] font-medium text-[#1F9D6A]"
            onClick={onGoSettingsCards}
          >
            설정에서 관리
          </button>
        }
      >
        {cardCount === 0 ? (
          <button
            type="button"
            className="w-full text-left text-[13px] leading-5 text-[#8B95A1]"
            onClick={onGoSettingsCards}
          >
            아직 등록한 카드가 없어요.
          </button>
        ) : (
          <div className="space-y-2.5">
            {(dash.cardSpend ?? []).map((card) => {
              const tone: MeterTone =
                card.status === "over" ? "over" : card.status === "warn" ? "warn" : "green";
              return (
                <button
                  key={card.cardId}
                  type="button"
                  className="block w-full text-left"
                  onClick={() => onOpenCardSettings(card.cardId)}
                >
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: card.color }}
                      />
                      <span className="truncate">{card.name}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    <div className="min-w-0 rounded-xl bg-white px-2 py-1.5 dark:bg-[#171A21]">
                      <p className="truncate text-[10px] font-normal text-[#8B95A1]">실제 사용</p>
                      <p className="truncate text-[12px] font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                        {money(card.spent, hide)}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-xl bg-white px-2 py-1.5 dark:bg-[#171A21]">
                      <p className="truncate text-[10px] font-normal text-[#8B95A1]">선결제</p>
                      <p
                        className={cn(
                          "truncate text-[12px] font-semibold tabular-nums",
                          card.prepaidThisMonth > 0
                            ? "text-[#191F28] dark:text-[#F2F4F6]"
                            : "text-[#B0B8C1] dark:text-[#6B7684]",
                        )}
                      >
                        {money(card.prepaidThisMonth, hide)}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-xl bg-white px-2 py-1.5 dark:bg-[#171A21]">
                      <p className="truncate text-[10px] font-normal text-[#8B95A1]">결제일 납부액</p>
                      <p className="truncate text-[12px] font-semibold tabular-nums text-[#1F9D6A]">
                        {money(card.nextMonthExpected, hide)}
                      </p>
                    </div>
                  </div>
                  {card.paybackDeduction > 0 ? (
                    <p className="mt-1 text-right text-[11px] font-medium tabular-nums text-[#1F9D6A]">
                      모두의카드 페이백 차감 −{money(card.paybackDeduction, hide)}
                    </p>
                  ) : null}
                  {card.monthLimit > 0 ? (
                    <>
                      <p className="mt-0.5 text-[11.5px] text-[#8B95A1]">
                        {money(card.spent, hide)} / {compactMoney(card.monthLimit, hide)} ·{" "}
                        <span className={cn("font-medium", toneText(tone))}>
                          {formatRatio(card.ratio)}
                        </span>
                      </p>
                      <div className="mt-1">
                        <ProgressBar value={card.spent} max={card.monthLimit} tone={tone} />
                      </div>
                    </>
                  ) : null}
                  {card.performanceTarget > 0 ? (
                    <p
                      className={cn(
                        "mt-1 text-[11.5px] font-normal",
                        card.performanceMet ? "tone-text-ok" : "text-[#8B95A1]",
                      )}
                    >
                      {card.performanceMet
                        ? "실적 충족"
                        : `실적 ${compactMoney(card.performanceRemaining, hide)} 남음`}
                      {" · "}
                      {formatRatio(card.performanceRatio)}
                    </p>
                  ) : null}
                  <BenefitTags benefit={card.benefit} className="mt-1.5" />
                </button>
              );
            })}
            {dash.unassignedCardSpend > 0 ? (
              <p className="text-[11.5px] text-[#8B95A1]">
                카드 없음 · {money(dash.unassignedCardSpend, hide)}
              </p>
            ) : null}
          </div>
        )}
      </AccordionSection>

      <AccordionSection
        title="보상 소비"
        summary={`이번 주 ${money(dash.weekReward, hide)} · 참음 ${money(dash.weekResist, hide)}`}
      >
        <div className="flex items-center justify-end gap-3">
          <div className="flex shrink-0 gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl"
              onClick={onBuy}
            >
              살까?
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl"
              onClick={onResist}
            >
              참음
            </Button>
          </div>
        </div>
      </AccordionSection>

      <AccordionSection
        title="고정비와 구독"
        summary={`고정비 ${money(dash.fixedCostMonthly, hide)} · 구독 ${money(dash.subscriptionMonthly, hide)}`}
      >
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#1C212B]"
          onClick={onOpenBills}
        >
          <span className="text-[12px] text-[#8B95A1]">고정비와 구독을 관리하거나 추가해요</span>
          <span className="shrink-0 text-[12px] font-medium text-[#1F9D6A]">관리</span>
        </button>
      </AccordionSection>

      <DebtSheet
        open={debtSheetOpen}
        debt={dash.debt}
        busy={false}
        onClose={() => setDebtSheetOpen(false)}
        onSave={async (body) => {
          const next = await onAction(body);
          if (next) onToast("빚 설정을 저장했어요");
          return Boolean(next);
        }}
      />
      <RepayModal
        open={repayOpen}
        debt={dash.debt}
        hide={hide}
        busy={false}
        onClose={() => setRepayOpen(false)}
        onSubmit={handleRepay}
      />
      <JarSheet
        open={jarSheet != null}
        jar={jarForSheet}
        hide={hide}
        busy={false}
        onClose={() => setJarSheet(null)}
        onAction={onAction}
      />
    </div>
  );
}

function CashflowGlance({
  dash,
  hide,
  onOpenMoney,
  onAddSalary,
  onAddSide,
  onOpenCard,
  embedded = false,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpenMoney: () => void;
  onAddSalary: () => void;
  onAddSide: () => void;
  onOpenCard: (id: string) => void;
  embedded?: boolean;
}) {
  const dueCard = (dash.cardSpend ?? []).find((card) => card.billingDay > 0);
  const rows = (
    <div className="space-y-2">
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={dash.salaryReceived ? onOpenMoney : onAddSalary}
      >
        <span className="text-[13px] text-[#4E5968] dark:text-[#C5CDD6]">
          월급 · {paydayHint(dash.settings, dash.paydayDate, dash.paydayAdjusted)}
          {dash.daysUntilPayday === 0
            ? " · 오늘"
            : dash.salaryReceived
              ? ""
              : ` · ${dash.daysUntilPayday}일 뒤`}
        </span>
        <span className="text-[14px] font-semibold">
          {dash.salaryReceived
            ? money(dash.monthSalaryIncome, hide)
            : money(dash.settings.salaryAmount, hide)}
        </span>
      </button>
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={onAddSide}
      >
        <span className="text-[13px] text-[#4E5968] dark:text-[#C5CDD6]">부수익</span>
        <span className="text-[14px] font-semibold text-[#1F9D6A]">
          {money(dash.monthSideIncome, hide)}
        </span>
      </button>
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={() => {
          if (dueCard) onOpenCard(dueCard.cardId);
        }}
      >
        <span className="text-[13px] text-[#4E5968] dark:text-[#C5CDD6]">카드 결제</span>
        <span className="text-[14px] font-semibold">{money(dash.cardDueTotal, hide)}</span>
      </button>
    </div>
  );
  if (embedded) return rows;
  return (
    <Card>
      <p className="mb-2 text-[14px] font-semibold">이번 달 들어옴과 나갈 돈</p>
      {rows}
    </Card>
  );
}

function MonthFlow({
  dash,
  hide,
  onOpenCalendar,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpenCalendar: () => void;
}) {
  const delta = dash.monthExpense - dash.prevMonthSamePeriodExpense;
  const hasMonthExpense = dash.monthItems.some(
    (item) => item.type === "expense" && !item.excludedFromBudget,
  );
  const compareText =
    delta === 0
      ? "지난달과 같아요"
      : delta < 0
        ? `${money(Math.abs(delta), hide)} 덜 씀`
        : `${money(delta, hide)} 더 씀`;
  const rows = [
    {
      label: "지난달 같은 기간",
      value: compareText,
      hint: `지난달 ${money(dash.prevMonthSamePeriodExpense, hide)} · 이번 달 ${money(dash.monthExpense, hide)}`,
      tone: delta > 0 ? "tone-text-over" : "tone-text-ok",
    },
    {
      label: "하루 평균",
      value: money(dash.dailyAverageSpend, hide),
      hint: `${dash.elapsedDays}일 기준 · 생활비만`,
      tone: "text-[#191F28] dark:text-[#F2F4F6]",
    },
    {
      label: "가장 많이 쓴 곳",
      value: dash.topSpendAmount > 0 ? money(dash.topSpendAmount, hide) : "아직 없음",
      hint:
        dash.topSpendAmount > 0
          ? `${dash.topSpendName} · ${formatRatio(dash.topSpendRatio)}`
          : "기록을 넣으면 보입니다",
      tone: "text-[#191F28] dark:text-[#F2F4F6]",
    },
  ];

  return (
    <Card>
      <p className="mb-2 text-[14px] font-semibold">이번 달 흐름</p>
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                {row.label}
              </p>
              <p className="text-[12px] text-[#8B95A1]">{row.hint}</p>
            </div>
            <p className={cn("shrink-0 text-[15px] font-semibold", row.tone)}>{row.value}</p>
          </div>
        ))}
        <button
          type="button"
          className="flex w-full items-start justify-between gap-3 text-left"
          onClick={onOpenCalendar}
        >
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
              무지출 데이
            </p>
            <p className="text-[12px] text-[#8B95A1]">
              {hasMonthExpense ? "달력에서 보기" : "지출을 기록하면 집계됩니다"}
            </p>
          </div>
          <p
            className={cn(
              "shrink-0 text-[15px] font-semibold",
              hasMonthExpense ? "text-[#1F9D6A]" : "text-[#8B95A1]",
            )}
          >
            {hasMonthExpense ? `${dash.noSpendDays}일` : "—"}
          </p>
        </button>
      </div>
    </Card>
  );
}

function frequentPresets(items: Transaction[]): Transaction[] {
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

function lastCardId(dash: Dashboard): string {
  if (typeof window === "undefined") return "";
  const last = window.localStorage.getItem(LAST_CARD_KEY) ?? "";
  const cards = dash.cards ?? [];
  if (cards.some((card) => card.active && card.id === last)) return last;
  return cards.find((card) => card.active)?.id ?? "";
}

function SmsPasteModal({
  dash,
  defaultDate,
  onClose,
  onApply,
}: {
  dash: Dashboard;
  defaultDate: string;
  onClose: () => void;
  onApply: (parsed: {
    amount: number;
    date: string | null;
    memo: string;
    categoryId: string;
    cardId: string | null;
  }) => void;
}) {
  const [raw, setRaw] = useState("");
  const expenseCats = selectableExpenseCategories(dash.categories);
  const parsed = raw.trim()
    ? parseCardSmsForLedger(raw, {
        referenceDate: defaultDate,
        cards: dash.cards.map((card) => ({
          id: card.id,
          name: card.name,
          active: card.active,
        })),
        categoryNames: expenseCats.map((cat) => cat.name),
      })
    : null;
  const category = parsed?.categoryName
    ? (expenseCats.find((cat) => cat.name === parsed.categoryName) ?? null)
    : null;
  const matchedCard = parsed?.cardId
    ? (dash.cards.find((card) => card.id === parsed.cardId) ?? null)
    : null;
  const canApply = Boolean(parsed && parsed.amount && category);

  return (
    <AnimatedModal open onClose={onClose} ariaLabel="카드 문자 붙여넣기">
      <ModalShell title="카드 문자 붙여넣기" onClose={onClose}>
        <p className="text-[12px] leading-5 text-[#8B95A1]">
          카드사 승인 문자를 그대로 붙여넣으면 금액·날짜·사용처·카테고리·카드를 자동으로 채워요.
          문자 내용은 기기 밖으로 보내지 않습니다.
        </p>
        <textarea
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="[Web발신] 신한카드(1234) 승인 12,500원(일시불) 12/22 12:30 스타벅스"
          className="min-h-[96px] w-full resize-none rounded-2xl border border-[#E5E8EB] bg-white px-3.5 py-3 text-[13px] leading-5 font-medium text-[#191F28] outline-none placeholder:text-[#B0B8C1] focus-visible:border-[#2DB87E] focus-visible:ring-3 focus-visible:ring-[#2DB87E]/15 dark:border-[#2A303C] dark:bg-[#171A21] dark:text-[#F2F4F6]"
        />
        {parsed ? (
          <Card className="space-y-1.5">
            {parsed.kind === "cancel" ? (
              <p className="text-[12px] font-medium tone-text-warn">
                취소 문자로 보여요. 정산·환급이라면 편집에서 ‘통계/예산에서 제외’를 켜 두세요.
              </p>
            ) : null}
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">금액</span>
              <span className="font-semibold">
                {parsed.amount ? formatWon(parsed.amount) : "금액을 찾지 못했어요"}
              </span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">날짜</span>
              <span className="font-medium">
                {parsed.date
                  ? formatKoreanDateShort(parsed.date)
                  : `오늘 (${formatKoreanDateShort(defaultDate)})`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="shrink-0 text-[#8B95A1]">사용처</span>
              <span className="truncate font-medium">{parsed.merchant || "찾지 못했어요"}</span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">카테고리</span>
              <span className="font-medium">{category?.name ?? "직접 선택"}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="shrink-0 text-[#8B95A1]">카드</span>
              <span className="truncate font-medium">
                {matchedCard?.name ??
                  (parsed.cardLabel
                    ? `${parsed.cardLabel} (설정에 없는 카드)`
                    : "매칭 없음")}
              </span>
            </div>
          </Card>
        ) : null}
        <Button
          type="button"
          disabled={!canApply}
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            if (!parsed || !parsed.amount || !category) return;
            onApply({
              amount: parsed.amount,
              date: parsed.date,
              memo: parsed.merchant,
              categoryId: category.id,
              cardId: matchedCard?.id ?? null,
            });
          }}
        >
          바로 기록 입력란에 채우기
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

function StepProgressDots({ step, total }: { step: number; total: number }) {
  return (
    <span
      className="flex items-center gap-1.5"
      aria-label={`${step} / ${total} 단계`}
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn(
            "size-1.5 rounded-full transition-colors",
            index < step
              ? "bg-[#2DB87E] dark:bg-[#3DBE86]"
              : "bg-[#E5E8EB] dark:bg-[#2A303C]",
          )}
        />
      ))}
    </span>
  );
}

function StepQuickEntryModal({
  dash,
  date,
  initialKind,
  onSubmit,
  onSaved,
  onClose,
}: {
  dash: Dashboard;
  date: string;
  initialKind: TxType;
  onSubmit: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onSaved: (message: string, undoId?: string) => void;
  onClose: () => void;
}) {
  const kind = initialKind;
  const expenseCats = selectableExpenseCategories(dash.categories);
  const incomeCats = dash.categories.filter((c) => c.kind === "income");
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState("");
  const [cardId, setCardId] = useState<string | null>(null);
  const [resellBuy, setResellBuy] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [memo, setMemo] = useState("");
  const [item, setItem] = useState("");
  const [saving, setSaving] = useState(false);
  const candidates = useMemo(
    () => buildMerchantCandidates(dash.recentItems ?? dash.monthItems ?? []),
    [dash.recentItems, dash.monthItems],
  );
  const parsedAmount = parseWonInput(amount) ?? 0;
  const cats = kind === "income" ? incomeCats : expenseCats;
  const totalSteps = kind === "income" ? 3 : 5;
  const hideAmounts = dash.settings.hideAmounts;
  const skipInstallment = kind === "expense" && (cardId === "" || resellBuy);

  function goBack() {
    if (step > 1) setStep((prev) => prev - 1);
  }

  function chooseMethod(nextCardId: string) {
    setCardId(nextCardId);
    setStep(3);
  }

  function chooseCategory(nextCategoryId: string) {
    setCategoryId(nextCategoryId);
    setStep((prev) => prev + 1);
  }

  async function save(months: number, skipDetails = false) {
    if (parsedAmount <= 0 || saving) return;
    if (kind === "expense" && !categoryId) return;
    const finalMemo = skipDetails ? "" : memo.trim();
    const finalItem = skipDetails ? "" : item.trim();
    const isResell = kind === "expense" && resellBuy;
    setSaving(true);
    try {
      const result = await onSubmit(
        isResell
          ? {
              action: "add_resell_buy",
              date,
              title: finalItem || finalMemo || "리셀 매입",
              costAmount: parsedAmount,
              categoryId,
              cardId: cardId ?? "",
            }
          : kind === "income"
            ? {
                action: "add_tx",
                date,
                type: "income",
                amount: parsedAmount,
                categoryId,
                cardId: "",
                memo: finalMemo,
                item: finalItem,
                isReward: false,
                excludedFromBudget: false,
                installmentMonths: 1,
              }
            : {
                action: "add_tx",
                date,
                type: "expense",
                amount: parsedAmount,
                categoryId,
                cardId: cardId ?? "",
                memo: finalMemo,
                item: finalItem,
                isReward: false,
                excludedFromBudget: false,
                installmentMonths: months,
              },
      );
      if (!result) return;
      if (kind === "expense" && !isResell && typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId ?? "");
      }
      const categoryName =
        cats.find((c) => c.id === categoryId)?.name ??
        (kind === "income" ? "수입" : "지출");
      onSaved(
        isResell
          ? `리셀 매입 ${txAmountLabel(parsedAmount, hideAmounts)} 등록했어요`
          : `${categoryName} ${kind === "income" ? "+" : ""}${txAmountLabel(parsedAmount, hideAmounts)} 저장했어요`,
        result.createdId,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function advanceFromDetails(skip: boolean) {
    if (skip) {
      setMemo("");
      setItem("");
    }
    if (kind === "expense" && !skipInstallment) {
      setStep(5);
      return;
    }
    void save(1, skip);
  }

  const title = kind === "income" ? "수입 기록" : "지출 기록";
  const stepSubtitle =
    kind === "income"
      ? step === 1
        ? "금액"
        : step === 2
          ? "카테고리"
          : "출처 · 품목"
      : step === 1
        ? "금액"
        : step === 2
          ? "결제 수단"
          : step === 3
            ? "카테고리"
            : step === 4
              ? "사용처 · 품목"
              : "할부";

  const amountStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        {kind === "income" ? "얼마를 받았나요?" : "얼마를 썼나요?"}
      </p>
      <WonInput value={amount} onChange={setAmount} placeholder="금액" />
      <QuickAmountButtons amount={amount} onAdd={setAmount} />
    </div>
  );

  const categoryStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        {kind === "income" ? "어떤 수입인가요?" : "어떤 항목인가요?"}
      </p>
      <div className="grid min-w-0 grid-cols-3 gap-1.5">
        {cats.map((c) => {
          const tone = categoryTone(c.color);
          return (
            <button
              key={c.id}
              type="button"
              disabled={saving}
              onClick={() => chooseCategory(c.id)}
              className="flex h-12 min-w-0 items-center justify-center gap-1 rounded-2xl px-2 text-[12.5px] font-medium transition-transform active:scale-[0.97] disabled:opacity-60"
              style={{ background: tone.bg, color: tone.fg }}
            >
              <span className="min-w-0 truncate">{c.name}</span>
            </button>
          );
        })}
      </div>
      {cats.length === 0 ? (
        <p className="py-3 text-center text-[12px] text-[#8B95A1]">
          선택할 항목이 없어요. 설정에서 항목을 추가해 주세요.
        </p>
      ) : null}
    </div>
  );

  const methodStep = (
    <div className="space-y-2.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        어떻게 결제했나요?
      </p>
      {activeCards.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            카드 선택
          </p>
          <div className="grid min-w-0 grid-cols-2 gap-1.5">
            {activeCards.map((card) => (
              <button
                key={card.id}
                type="button"
                disabled={saving}
                onClick={() => chooseMethod(card.id)}
                className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[#F2F4F6] px-2.5 text-[13px] font-medium text-[#191F28] transition-colors hover:bg-[#E5E8EB] disabled:opacity-60 dark:bg-[#1C212B] dark:text-[#F2F4F6] dark:hover:bg-[#20252f]"
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: card.color }}
                />
                <span className="min-w-0 truncate">{card.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        disabled={saving}
        onClick={() => chooseMethod("")}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#F2F4F6] text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[#E5E8EB] disabled:opacity-60 dark:bg-[#1C212B] dark:text-[#C5CDD6] dark:hover:bg-[#20252f]"
      >
        현금(카드 없음)
      </button>
      <div className="min-w-0 max-w-full rounded-2xl bg-[#F7F8FA] px-4 py-3 dark:bg-[#1C212B]">
        <ToggleSwitch
          label="리셀 매입"
          checked={resellBuy}
          onChange={setResellBuy}
        />
        <p className="mt-1.5 text-[11px] leading-4 text-[#8B95A1]">
          생활비·예산에서는 빼고 카드 사용·실적에는 넣어요.
        </p>
      </div>
    </div>
  );

  const detailsStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        {kind === "income" ? "어디서 들어왔나요?" : "어디서 결제했나요?"}
      </p>
      <MerchantAutocompleteField
        label={kind === "income" ? "출처 / 메모" : "사용처(결제처)"}
        value={memo}
        onChange={setMemo}
        candidates={candidates}
        placeholder={
          kind === "income" ? "예: 월급, 중고나라" : "예: 쿠팡, 바나프레소"
        }
      />
      <div className="min-w-0 max-w-full space-y-1.5">
        <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          품목 (선택)
        </span>
        <Input
          value={item}
          onChange={(e) => setItem(e.target.value.slice(0, 80))}
          placeholder="예: 닭가슴살"
          maxLength={80}
          aria-label="품목"
        />
      </div>
      {kind === "expense" && resellBuy ? (
        <p className="text-[11px] text-[#8B95A1]">
          품목은 리셀 매입 제목으로 저장돼요.
        </p>
      ) : null}
    </div>
  );

  const installmentStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        할부를 선택하면 바로 저장돼요.
      </p>
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        {INSTALLMENT_OPTIONS.map((opt) => (
          <button
            key={opt.months}
            type="button"
            disabled={saving}
            onClick={() => void save(opt.months)}
            className={cn(
              "h-12 min-w-0 rounded-2xl text-[13px] font-medium transition-colors disabled:opacity-60",
              opt.months === 1
                ? "bg-[#2DB87E] text-white hover:bg-[#24A06D]"
                : "bg-[#F2F4F6] text-[#191F28] hover:bg-[#E5E8EB] dark:bg-[#1C212B] dark:text-[#F2F4F6] dark:hover:bg-[#20252f]",
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {parsedAmount > 0 ? (
        <p className="text-right text-[11.5px] font-normal text-[#8B95A1] tabular-nums">
          금액 {txAmountLabel(parsedAmount, hideAmounts)}
        </p>
      ) : null}
    </div>
  );

  const content =
    step === 1
      ? amountStep
      : kind === "income"
        ? step === 2
          ? categoryStep
          : detailsStep
        : step === 2
          ? methodStep
          : step === 3
            ? categoryStep
            : step === 4
              ? detailsStep
              : installmentStep;

  const footer =
    step === 1 ? (
      <Button
        type="button"
        disabled={parsedAmount <= 0 || saving}
        className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
        onClick={() => setStep(2)}
      >
        다음
      </Button>
    ) : (step === 4 && kind === "expense") ||
      (step === 3 && kind === "income") ? (
      <div className="grid min-w-0 grid-cols-[auto_1fr] gap-1.5">
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          className="h-11 rounded-xl px-4"
          onClick={() => advanceFromDetails(true)}
        >
          건너뛰기
        </Button>
        <Button
          type="button"
          disabled={saving}
          className="h-11 rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => advanceFromDetails(false)}
        >
          확인
        </Button>
      </div>
    ) : undefined;

  return (
    <AnimatedModal open onClose={onClose} ariaLabel={title}>
      <ModalShell
        title={title}
        subtitle={`${step}/${totalSteps} · ${stepSubtitle}${
          date !== todayKeyKst() ? ` · ${formatKoreanDateShort(date)} 기록` : ""
        }`}
        onClose={onClose}
        footer={footer}
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <button
            type="button"
            disabled={step === 1 || saving}
            onClick={goBack}
            className={cn(
              "flex items-center gap-0.5 rounded-full px-2 py-1 text-[12px] font-medium text-[#4E5968] transition-colors hover:bg-[#F2F4F6] dark:text-[#C5CDD6] dark:hover:bg-[#1C212B]",
              step === 1 && "invisible",
            )}
          >
            <ChevronLeft className="size-3.5" />
            이전
          </button>
          <StepProgressDots step={step} total={totalSteps} />
          <span className="w-10 text-right text-[11px] font-normal text-[#8B95A1] tabular-nums">
            {step}/{totalSteps}
          </span>
        </div>
        <div
          key={`${kind}-${step}`}
          className="ledger-step-panel min-w-0 max-w-full space-y-3"
        >
          {content}
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

type QuickChip = {
  key: string;
  source: "preset" | "auto";
  id?: string;
  kind: TxType;
  amount: number;
  categoryId: string;
  categoryName: string;
  cardId: string | null;
  memo: string;
  item: string;
};

function QuickAdd({
  dash,
  date,
  onSubmit,
  onSaved,
}: {
  dash: Dashboard;
  date: string;
  onSubmit: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onSaved: (message: string, undoId?: string) => void;
}) {
  const [stepKind, setStepKind] = useState<TxType | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const hideAmounts = dash.settings.hideAmounts;
  const activeCards = (dash.cards ?? []).filter((c) => c.active);

  const chips = useMemo<QuickChip[]>(() => {
    const out: QuickChip[] = [];
    const seen = new Set<string>();
    for (const preset of dash.quickPresets ?? []) {
      const cat = dash.categories.find(
        (c) => c.id === preset.categoryId && c.kind === preset.kind,
      );
      if (!cat) continue;
      const key = `${preset.kind}|${preset.amount}|${normalizePresetText(preset.memo)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key: `preset-${preset.id}`,
        source: "preset",
        id: preset.id,
        kind: preset.kind,
        amount: preset.amount,
        categoryId: preset.categoryId,
        categoryName: preset.categoryName || cat.name,
        cardId: preset.cardId,
        memo: preset.memo,
        item: preset.item,
      });
    }
    for (const tx of frequentPresets(dash.recentItems ?? dash.monthItems ?? [])) {
      const key = `${tx.type}|${tx.amount}|${normalizePresetText(tx.memo)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key: `auto-${tx.id}`,
        source: "auto",
        kind: tx.type,
        amount: tx.amount,
        categoryId: tx.categoryId,
        categoryName: tx.categoryName,
        cardId: tx.cardId,
        memo: tx.memo,
        item: tx.item,
      });
    }
    return out.slice(0, 12);
  }, [
    dash.quickPresets,
    dash.categories,
    dash.recentItems,
    dash.monthItems,
  ]);

  async function saveChip(chip: QuickChip) {
    if (saving) return;
    setSaving(true);
    try {
      let cardId = "";
      if (chip.kind === "expense") {
        const preferred = chip.source === "preset" ? (chip.cardId ?? "") : "";
        const activePreferred = activeCards.some((c) => c.id === preferred);
        cardId = activePreferred ? preferred : lastCardId(dash);
      }
      const result = await onSubmit({
        action: "add_tx",
        date,
        type: chip.kind,
        amount: chip.amount,
        categoryId: chip.categoryId,
        cardId,
        memo: chip.memo,
        item: chip.item,
        isReward: false,
        excludedFromBudget: false,
        installmentMonths: 1,
      });
      if (!result) return;
      if (chip.kind === "expense" && typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId);
      }
      onSaved(
        `${chip.categoryName} ${chip.kind === "income" ? "+" : ""}${txAmountLabel(chip.amount, hideAmounts)} 저장했어요`,
        result.createdId,
      );
    } finally {
      setSaving(false);
    }
  }

  async function deletePreset(id: string) {
    if (saving) return;
    setSaving(true);
    try {
      const next = await onSubmit({ action: "delete_quick_preset", id });
      if (next) onSaved("자주 쓰는 내역에서 삭제했어요");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card className="space-y-2.5 px-4 py-3">
        <div className="grid min-w-0 grid-cols-[1fr_1fr_auto] gap-1.5">
          <button
            type="button"
            className="flex h-12 min-w-0 items-center justify-center rounded-xl bg-[#2DB87E] text-[15px] font-semibold text-white shadow-[var(--ledger-shadow-btn)] transition-colors hover:bg-[#24A06D] active:bg-[#24A06D]"
            onClick={() => setStepKind("expense")}
          >
            지출
          </button>
          <button
            type="button"
            className="flex h-12 min-w-0 items-center justify-center rounded-xl bg-[#E5F6EE] text-[15px] font-semibold text-[#178556] transition-colors hover:bg-[#d7f0e4] active:bg-[#d7f0e4] dark:bg-[#163528] dark:text-[#8EE0B8] dark:hover:bg-[#1b4030]"
            onClick={() => setStepKind("income")}
          >
            수입
          </button>
          <button
            type="button"
            aria-label="상세 입력"
            title="상세 입력 (과거 날짜·카드·할부)"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#F2F4F6] text-[#4E5968] transition-colors hover:bg-[#E5E8EB] dark:bg-[#1C212B] dark:text-[#C5CDD6] dark:hover:bg-[#20252f]"
            onClick={() => setDetailOpen(true)}
          >
            <Plus className="size-5" />
          </button>
        </div>
        {chips.length > 0 ? (
          <div className="min-w-0 max-w-full">
            <p className="mb-1.5 text-[11.5px] font-normal text-[#8B95A1]">
              자주 쓰는 내역
            </p>
            <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
              {chips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex max-w-full items-center overflow-hidden rounded-full border border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#1C212B]"
                >
                  <button
                    type="button"
                    disabled={saving}
                    className="max-w-full truncate px-3 py-1.5 text-[12px] font-medium text-[#4E5968] transition-colors hover:bg-[#F7F8FA] disabled:opacity-60 dark:text-[#C5CDD6] dark:hover:bg-[#20252f]"
                    onClick={() => void saveChip(chip)}
                  >
                    {chip.kind === "income" ? "+" : ""}
                    {txTitle({
                      memo: chip.memo,
                      item: chip.item,
                      categoryName: chip.categoryName,
                    })}{" "}
                    · {txAmountLabel(chip.amount, hideAmounts)}
                  </button>
                  {chip.source === "preset" && chip.id ? (
                    <button
                      type="button"
                      disabled={saving}
                      aria-label="자주 쓰는 내역 삭제"
                      title="자주 쓰는 내역 삭제"
                      className="grid h-7 w-7 shrink-0 place-items-center text-[#B0B8C1] transition-colors hover:text-[#F04452] disabled:opacity-60"
                      onClick={() => void deletePreset(chip.id ?? "")}
                    >
                      <X className="size-3" />
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </Card>
      {stepKind ? (
        <StepQuickEntryModal
          key={stepKind}
          dash={dash}
          date={date}
          initialKind={stepKind}
          onSubmit={onSubmit}
          onSaved={onSaved}
          onClose={() => setStepKind(null)}
        />
      ) : null}
      {detailOpen ? (
        <QuickAddDetailModal
          dash={dash}
          date={date}
          onSubmit={onSubmit}
          onSaved={onSaved}
          onClose={() => setDetailOpen(false)}
        />
      ) : null}
    </>
  );
}

function QuickAddDetailModal({
  dash,
  date,
  onSubmit,
  onSaved,
  onClose,
}: {
  dash: Dashboard;
  date: string;
  onSubmit: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onSaved: (message: string, undoId?: string) => void;
  onClose: () => void;
}) {
  const expenseCats = selectableExpenseCategories(dash.categories);
  const incomeCats = dash.categories.filter((c) => c.kind === "income");
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const [mode, setMode] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id ?? "");
  const [memo, setMemo] = useState("");
  const [item, setItem] = useState("");
  const [cardId, setCardId] = useState(() => lastCardId(dash));
  const [installmentMonths, setInstallmentMonths] = useState(1);
  const [reward, setReward] = useState(false);
  const [excluded, setExcluded] = useState(false);
  const [resellBuy, setResellBuy] = useState(false);
  const [txDate, setTxDate] = useState(date);
  const [smsOpen, setSmsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const presets = frequentPresets(dash.recentItems ?? dash.monthItems);
  const hideAmounts = dash.settings.hideAmounts;
  const cats = mode === "income" ? incomeCats : expenseCats;
  const parsedAmount = parseWonInput(amount) ?? 0;
  const candidates = useMemo(
    () => buildMerchantCandidates(dash.recentItems ?? dash.monthItems ?? []),
    [dash.recentItems, dash.monthItems],
  );

  function switchMode(next: "expense" | "income") {
    if (next === mode) return;
    setMode(next);
    const list = next === "income" ? incomeCats : expenseCats;
    setCategoryId(list[0]?.id ?? "");
    if (next === "income") {
      setInstallmentMonths(1);
      setReward(false);
      setResellBuy(false);
    }
  }

  async function save() {
    if (parsedAmount <= 0 || saving) return;
    if (!resellBuy && !categoryId) return;
    const categoryName =
      cats.find((c) => c.id === categoryId)?.name ?? (mode === "income" ? "수입" : "지출");
    const isResell = mode === "expense" && resellBuy;
    setSaving(true);
    try {
      const result = await onSubmit(
        isResell
          ? {
              action: "add_resell_buy",
              date: txDate,
              title: item.trim() || memo.trim() || "리셀 매입",
              costAmount: parsedAmount,
              categoryId,
              cardId,
            }
          : {
              action: "add_tx",
              date: txDate,
              type: mode,
              amount: parsedAmount,
              categoryId,
              cardId: mode === "income" ? "" : cardId,
              memo,
              item,
              isReward: mode === "expense" && reward,
              excludedFromBudget: excluded,
              installmentMonths: mode === "expense" ? installmentMonths : 1,
            },
      );
      if (!result) return;
      if (mode === "expense" && typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId);
      }
      if (isResell) {
        onSaved(
          `리셀 매입 ${hideAmounts ? "••••" : formatWon(parsedAmount)} 등록했어요`,
        );
      } else {
        onSaved(
          `${categoryName} ${mode === "income" ? "+" : ""}${hideAmounts ? "••••" : formatWon(parsedAmount)} 저장했어요`,
          result.createdId,
        );
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function savePreset(item: Transaction) {
    if (saving) return;
    setSaving(true);
    try {
      const result = await onSubmit({
        action: "add_tx",
        date,
        type: "expense",
        amount: item.amount,
        categoryId: item.categoryId,
        cardId: cardId || "",
        memo: item.memo,
        item: item.item,
        isReward: item.isReward,
        excludedFromBudget: false,
        installmentMonths: 1,
      });
      if (!result) return;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId);
      }
      onSaved(
        `${item.categoryName} ${hideAmounts ? "••••" : formatWon(item.amount)} 저장했어요`,
        result.createdId,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AnimatedModal open onClose={onClose} ariaLabel="상세 입력">
        <ModalShell
          title="상세 입력"
          onClose={onClose}
          footer={
            <Button
              type="button"
              disabled={saving}
              className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
              onClick={() => void save()}
            >
              저장
            </Button>
          }
        >
          <div className="flex min-w-0 max-w-full items-center justify-between gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
              {(
                [
                  { id: "expense" as const, label: "지출" },
                  { id: "income" as const, label: "수입 (+)" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchMode(item.id)}
                  className={cn(
                    "rounded-lg py-2 text-[12.5px] font-medium transition-colors",
                    mode === item.id
                      ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                      : item.id === "income"
                        ? "tone-text-ok"
                        : "text-[#8B95A1]",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#E5F6EE] px-2.5 text-[12px] font-medium text-[#1F9D6A] dark:text-[#1F9D6A]"
              onClick={() => setSmsOpen(true)}
            >
              <ClipboardPaste className="size-3.5" />
              문자
            </button>
          </div>

          {mode === "expense" && presets.length > 0 ? (
            <div className="min-w-0 max-w-full">
              <p className="mb-1.5 text-[11.5px] font-normal text-[#8B95A1]">자주 쓴 칩</p>
              <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
                {presets.map((preset) => (
                  <button
                    key={`${preset.categoryId}-${preset.amount}-${preset.memo}-${preset.item}`}
                    type="button"
                    disabled={saving}
                    className="max-w-full truncate rounded-full border border-[#E5E8EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#4E5968] disabled:opacity-60 dark:border-[#2A303C] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
                    onClick={() => void savePreset(preset)}
                  >
                    {preset.categoryName} {formatWon(preset.amount)}
                    {preset.memo || preset.item
                      ? ` · ${txTitle(preset)}`
                      : ""}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <WonInput value={amount} onChange={setAmount} placeholder="금액" />
          <QuickAmountButtons amount={amount} onAdd={setAmount} />

          {mode === "expense" ? (
            <div className="min-w-0 max-w-full rounded-2xl bg-[#F7F8FA] px-4 py-3 dark:bg-[#1C212B]">
              <ToggleSwitch
                label="리셀 매입"
                checked={resellBuy}
                onChange={setResellBuy}
              />
              <p className="mt-2 text-[11px] leading-4 text-[#8B95A1]">
                생활비·예산에서는 빼고 카드 사용·실적에는 넣어요. 판매하면 순수익만 정산해요.
              </p>
            </div>
          ) : null}

          {!(mode === "expense" && resellBuy) ? (
          <div className="grid min-w-0 max-w-full grid-cols-3 gap-1.5">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(c.id)}
                className={cn(
                  "flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-medium",
                  categoryId === c.id
                    ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                    : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                )}
              >
                <CategoryBadge name={c.name} color={c.color} small />
                <span className="min-w-0 truncate">{c.name}</span>
              </button>
            ))}
          </div>
          ) : null}

          <MerchantAutocompleteField
            label={mode === "income" ? "출처 / 메모" : "사용처(결제처)"}
            value={memo}
            onChange={setMemo}
            candidates={candidates}
            placeholder={
              mode === "income"
                ? "어디서 들어왔는지"
                : resellBuy
                  ? "사용처 (선택)"
                  : "예: 쿠팡, 바나프레소"
            }
          />
          <div className="min-w-0 max-w-full space-y-1.5">
            <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              {resellBuy ? "품목명" : "품목 (선택)"}
            </span>
            <Input
              value={item}
              onChange={(e) => setItem(e.target.value.slice(0, 80))}
              placeholder={
                resellBuy ? "예: 한정판 스니커즈" : "예: 닭가슴살"
              }
              maxLength={80}
              aria-label="품목"
            />
          </div>

          <Input
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            aria-label="날짜"
            className="min-w-0 max-w-full"
          />

          {mode === "expense" && activeCards.length > 0 ? (
            <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCardId("")}
                className={cn(
                  "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                  cardId === ""
                    ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                    : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                )}
              >
                카드 없음
              </button>
              {activeCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setCardId(card.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                    cardId === card.id
                      ? "text-white"
                      : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                  )}
                  style={cardId === card.id ? { background: card.color } : undefined}
                >
                  {card.name}
                </button>
              ))}
            </div>
          ) : null}

          {mode === "expense" ? (
            <>
              <div>
                <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  할부
                </p>
                <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
                  {INSTALLMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.months}
                      type="button"
                      onClick={() => setInstallmentMonths(opt.months)}
                      className={cn(
                        "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                        installmentMonths === opt.months
                          ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                          : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {installmentMonths > 1 && parsedAmount > 0 ? (
                  <p className="mt-1.5 text-[11.5px] font-normal text-[#8B95A1] tabular-nums">
                    월 {formatWon(splitInstallment(parsedAmount, installmentMonths)[0] ?? 0)} · 총{" "}
                    {installmentMonths}회
                  </p>
                ) : null}
              </div>
              <label className="flex items-center gap-2 px-1 text-[13px]">
                <input
                  type="checkbox"
                  checked={reward}
                  onChange={(e) => setReward(e.target.checked)}
                />
                보상 소비
              </label>
            </>
          ) : null}

          {mode === "expense" && resellBuy ? (
            <p className="px-1 text-[11.5px] text-[#8B95A1]">
              리셀 매입은 생활비·예산에서 자동 제외되고, 판매 정산 때 순수익만 부업 수입으로 잡혀요.
            </p>
          ) : (
            <label className="flex items-start gap-2 px-1 text-[13px]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={excluded}
                onChange={(e) => setExcluded(e.target.checked)}
              />
              <span>통계/예산에서 제외 (정산·환급 등)</span>
            </label>
          )}
        </ModalShell>
      </AnimatedModal>
      {smsOpen ? (
        <SmsPasteModal
          dash={dash}
          defaultDate={txDate}
          onClose={() => setSmsOpen(false)}
          onApply={(parsed) => {
            setMode("expense");
            setAmount(formatWonInput(String(parsed.amount)));
            setCategoryId(parsed.categoryId);
            if (parsed.memo) setMemo(parsed.memo);
            if (parsed.cardId) setCardId(parsed.cardId);
            if (parsed.date) setTxDate(parsed.date);
            setSmsOpen(false);
            onSaved(
              parsed.date && parsed.date !== date
                ? `문자에서 채웠어요 · 날짜 ${formatKoreanDateShort(parsed.date)}`
                : "문자에서 채웠어요",
            );
          }}
        />
      ) : null}
    </>
  );
}

function SearchSheet({
  open,
  dash,
  hide,
  onClose,
  onEdit,
  onBulk,
  onToast,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onEdit: (item: Transaction) => void;
  onBulk: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onToast: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [prepaidOpen, setPrepaidOpen] = useState(false);
  const [cardPickOpen, setCardPickOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const q = query.trim().toLowerCase();
  const items = (dash.recentItems ?? dash.monthItems).filter((item) => {
    if (!q) return true;
    return (
      item.categoryName.toLowerCase().includes(q) ||
      item.memo.toLowerCase().includes(q) ||
      item.item.toLowerCase().includes(q) ||
      String(item.amount).includes(q) ||
      (item.cardName ?? "").toLowerCase().includes(q)
    );
  });
  const visible = items.slice(0, 30);
  const expenseTotal = items
    .filter((item) => item.type === "expense")
    .reduce((s, item) => s + item.amount, 0);
  const incomeTotal = items
    .filter((item) => item.type === "income")
    .reduce((s, item) => s + item.amount, 0);
  const excludedCount = items.filter((item) => item.excludedFromBudget).length;
  const selectedItems = visible.filter((item) => selectedIds.has(item.id));
  const allExcluded =
    selectedItems.length > 0 && selectedItems.every((item) => item.excludedFromBudget);

  function exitSelect() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setPrepaidOpen(false);
    setCardPickOpen(false);
  }

  function close() {
    exitSelect();
    onClose();
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk(
    body: Record<string, unknown>,
    successMessage: string,
  ): Promise<void> {
    if (bulkBusy || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const ids = [...selectedIds];
      const next = await onBulk({ action: "bulk_update_tx", ids, ...body });
      if (next) {
        exitSelect();
        onToast(successMessage);
      }
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <>
      <AnimatedModal open={open} onClose={close} ariaLabel="기록 검색">
      <ModalShell
        title="기록 검색"
        onClose={close}
        footer={
          selectMode ? (
            <BulkActionBar
              className="-mx-2 -my-2"
              count={selectedIds.size}
              excludeLabel={allExcluded ? "정산 제외 해제" : "정산 제외"}
              onPrepaid={() => setPrepaidOpen(true)}
              onExclude={() =>
                void runBulk(
                  { op: "exclude", payload: { excluded: !allExcluded } },
                  allExcluded
                    ? "정산 제외를 풀었어요"
                    : `${selectedIds.size}건 정산에서 제외했어요`,
                )
              }
              onCard={() => setCardPickOpen(true)}
              onCancel={exitSelect}
            />
          ) : undefined
        }
      >
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIds(new Set());
          }}
          placeholder="사용처, 품목, 카테고리, 금액"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            총 {items.length}건 · 합계 {money(expenseTotal, hide)}
            {incomeTotal > 0 ? ` · 수입 ${money(incomeTotal, hide)}` : ""}
            {excludedCount > 0 ? ` · 통계 제외 ${excludedCount}건` : ""}
          </p>
          {visible.length > 0 && !selectMode ? (
            <button
              type="button"
              className="shrink-0 rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-medium text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
              onClick={() => {
                setSelectedIds(new Set());
                setSelectMode(true);
              }}
            >
              선택
            </button>
          ) : null}
        </div>
        <TxList
          items={visible}
          hide={hide}
          onEdit={onEdit}
          emptyTitle={q ? "찾는 기록이 없어요" : "아직 기록이 없어요"}
          emptyHint={q ? "다른 검색어로 찾아보세요." : undefined}
          selectionActive={selectMode}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
        />
      </ModalShell>
    </AnimatedModal>
      {prepaidOpen ? (
        <PrepaidSourceSheet
          count={selectedIds.size}
          busy={bulkBusy}
          fixed
          onClose={() => setPrepaidOpen(false)}
          onSubmit={(source) =>
            void runBulk(
              { op: "prepaid", payload: { source } },
              `${selectedIds.size}건 선결제 처리했어요`,
            )
          }
        />
      ) : null}
      {cardPickOpen ? (
        <CardPickSheet
          count={selectedIds.size}
          cards={dash.cards ?? []}
          busy={bulkBusy}
          fixed
          onClose={() => setCardPickOpen(false)}
          onPick={(cardId) =>
            void runBulk(
              { op: "card", payload: { cardId } },
              cardId ? "카드를 바꿨어요" : "카드를 비웠어요",
            )
          }
        />
      ) : null}
    </>
  );
}

function HeroAmount({
  label,
  amount,
  hide,
}: {
  label: string;
  amount: number;
  hide: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] font-normal text-[#8B95A1]">{label}</p>
      <p className="mt-1.5 flex items-baseline gap-0.5 whitespace-nowrap">
        {hide ? (
          <span className="text-[24px] leading-none font-bold tracking-tight tabular-nums text-[#191F28] sm:text-[26px] dark:text-[#F2F4F6]">
            ••••
          </span>
        ) : (
          <>
            <span className="text-[24px] leading-none font-bold tracking-tight tabular-nums text-[#191F28] sm:text-[26px] dark:text-[#F2F4F6]">
              {formatWonNumber(amount)}
            </span>
            <span className="text-[13px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              원
            </span>
          </>
        )}
      </p>
    </div>
  );
}

function TodayHero({
  dash,
  hide,
  onOpenMoney,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpenMoney: () => void;
}) {
  const warming = !dash.budgetActive;
  const hasBudget = dash.budgetActive && dash.livingBudget > 0;
  const weekTone = usedTone(dash.weekExpense, dash.weeklyLivingBudget);
  const weekRatio =
    dash.weeklyLivingBudget > 0 ? dash.weekExpense / dash.weeklyLivingBudget : 0;
  const weekDaysLeft = Math.max(1, daysInclusive(dash.today, dash.weekEnd));
  const weekDday = weekDaysLeft <= 1 ? "D-DAY" : `D-${weekDaysLeft - 1}`;
  const weekDaily = dailyAllowance(dash.weekLivingLeft, dash.today, dash.weekEnd);

  return (
    <div className="rounded-[22px] bg-white px-4 pt-4 pb-3.5 shadow-[0_1px_2px_rgba(25,31,40,0.04)] ring-1 ring-black/[0.05] dark:bg-[#1C212B] dark:ring-white/[0.06]">
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
          <HeroAmount label="이번 달" amount={dash.monthExpense} hide={hide} />
          <HeroAmount label="오늘" amount={dash.todayExpense} hide={hide} />
        </div>
        {warming ? (
          <span className="mt-0.5 shrink-0 rounded-full bg-[#F2F4F6] px-2 py-0.5 text-[10.5px] font-medium text-[#8B95A1] dark:bg-[#2A303C]">
            워밍업
          </span>
        ) : null}
      </div>

      {dash.monthIncome > 0 ? (
        <p className="mt-2 flex items-baseline gap-1.5 text-[12px] font-medium text-[#8B95A1]">
          이번 달 수입{" "}
          <span className="text-[13px] font-semibold tabular-nums tone-text-ok">
            +{money(dash.monthIncome, hide)}
          </span>
        </p>
      ) : null}

      <div className="mt-3.5 border-t border-[#F2F4F6] pt-3 dark:border-[#2A303C]">
        {hasBudget ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                이번 주 남은 생활비
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                    toneSoft(weekTone),
                  )}
                >
                  {weekDday}
                </span>
              </p>
              <p
                className={cn(
                  "flex shrink-0 items-baseline gap-0.5 text-[18px] leading-none font-bold tracking-tight tabular-nums",
                  toneText(weekTone),
                )}
              >
                {hide ? (
                  "••••"
                ) : dash.weekLivingLeft < 0 ? (
                  <>
                    {formatWonNumber(Math.abs(dash.weekLivingLeft))}
                    <span className="text-[12px] font-medium">원 초과</span>
                  </>
                ) : (
                  <>
                    {formatWonNumber(dash.weekLivingLeft)}
                    <span className="text-[12px] font-medium">원</span>
                  </>
                )}
              </p>
            </div>
            <div className="mt-2.5">
              <ProgressBar
                value={dash.weekExpense}
                max={dash.weeklyLivingBudget}
                tone={weekTone}
              />
              <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-[#8B95A1]">
                <span>
                  {money(dash.weekExpense, hide)} / {money(dash.weeklyLivingBudget, hide)}
                </span>
                <span className={cn("font-medium", toneText(weekTone))}>
                  {dash.weeklyLivingBudget > 0 ? formatRatio(weekRatio) : "—"}
                </span>
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <div className="rounded-xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-normal text-[#8B95A1]">이번 주 예산</p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  {money(dash.weeklyLivingBudget, hide)}
                </p>
              </div>
              <div className="rounded-xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-normal text-[#8B95A1]">이번 주 마감</p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  {weekDday}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{formatKoreanDateShort(dash.weekEnd)}</p>
              </div>
              <div className="rounded-xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-normal text-[#8B95A1]">하루 권장</p>
                <p className={cn("mt-0.5 text-[12.5px] font-semibold", toneText(weekTone))}>
                  {money(weekDaily, hide)}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{weekDaysLeft}일 남음</p>
              </div>
            </div>
            <p className="mt-2 text-[11.5px] font-normal text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#F2F4F6] pt-2 dark:border-[#2A303C]">
              <p className="min-w-0 truncate text-[11.5px] text-[#8B95A1]">
                이번 달 남은 생활비{" "}
                <b className="font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                  {money(dash.livingLeft, hide)}
                </b>
              </p>
              <button
                type="button"
                className="shrink-0 text-[11.5px] font-medium text-[#1F9D6A]"
                onClick={onOpenMoney}
              >
                월급 배분 보기
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] text-[#8B95A1]">
              이번 주 사용액{" "}
              <b className="ml-0.5 text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                {money(dash.weekExpense, hide)}
              </b>
            </p>
            <button
              type="button"
              className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
              onClick={onOpenMoney}
            >
              {warming ? "월급 배분 미리 설정하기 →" : "월급 배분 설정하기 →"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CheerPhotoStrip({
  dash,
  hide,
  onOpenSettings,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpenSettings: () => void;
}) {
  const photos = dash.cheerPhotos ?? [];
  const [index, setIndex] = useState(0);
  // 임의의 시작 시드(컴포넌트는 대시보드를 받은 뒤에만 그려져 서버/하이드레이션 불일치 없음)
  const [quoteSeed] = useState(() => Math.floor(Math.random() * 100_000));
  const [quoteTick, setQuoteTick] = useState(0);
  const photo = photos.length > 0 ? (photos[index % photos.length] ?? null) : null;
  const quotesKey = JSON.stringify(dash.settings.cheerQuotes ?? {});
  const cheer = useMemo(
    () =>
      cheerForSpend(dash.todayExpense, {
        quotes: dash.settings.cheerQuotes,
        seed: quoteSeed + quoteTick,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dash.todayExpense, quotesKey, quoteSeed, quoteTick],
  );
  const hasAnyExpense = dash.todayItems.some((item) => item.type === "expense");
  const zeroDay = cheer.zeroDay && !hasAnyExpense;
  const statusLine =
    dash.todayExpense === 0 && !hasAnyExpense
      ? "오늘은 아직 0원! 완벽한 무지출 페이스"
      : hasAnyExpense && dash.todayExpense === 0
        ? "오늘 기록은 통계 제외 지출만 있어요"
        : `오늘 ${money(dash.todayExpense, hide)} 썼어`;
  function shufflePhotoAndQuote() {
    if (photos.length > 1) setIndex((i) => (i + 1) % photos.length);
    setQuoteTick((t) => t + 1);
  }
  return (
    <Card className="px-3.5 py-3">
      <div className="flex items-center gap-3">
        <div className="relative w-[64px] shrink-0">
          <div className="aspect-square overflow-hidden rounded-2xl border border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#171A21]">
            {photo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={photo.dataUrl}
                alt="원필이 응원 사진"
                className="size-full object-cover"
              />
            ) : (
              <button
                type="button"
                onClick={onOpenSettings}
                className="grid size-full place-items-center"
                aria-label="응원 사진 추가"
              >
                <Heart className="size-6 fill-[#FF8BC4] text-[#FF8BC4]" />
              </button>
            )}
          </div>
          {photos.length > 1 ? (
            <button
              type="button"
              aria-label="응원 사진과 문구 바꾸기"
              title="다른 사진·문구"
              className="absolute -right-1.5 -bottom-1.5 grid size-6 place-items-center rounded-full bg-white text-[#6B7684] shadow-[0_2px_8px_rgba(17,20,24,0.14)] ring-1 ring-black/[0.06] dark:bg-[#1C212B] dark:text-[#B8C2CE]"
              onClick={shufflePhotoAndQuote}
            >
              <Shuffle className="size-3" />
            </button>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] leading-4 font-normal text-[#6B7684]">{statusLine}</p>
          <div className="mt-1 flex items-start gap-1">
            <p className="min-w-0 flex-1 text-[11.5px] leading-4 font-medium text-[#E91E8C] dark:text-[#FF8BC4]">
              {zeroDay ? "✨ " : ""}
              {cheer.message}
            </p>
            <button
              type="button"
              aria-label="응원 문구 바꾸기"
              title="다른 응원 문구"
              className="grid size-5 shrink-0 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#F2F4F6] hover:text-[#E91E8C] dark:hover:bg-[#1C212B]"
              onClick={() => setQuoteTick((t) => t + 1)}
            >
              <RefreshCw className="size-3" />
            </button>
          </div>
          {!photo ? (
            <button
              type="button"
              className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#1F9D6A]"
              onClick={onOpenSettings}
            >
              <ImagePlus className="size-3.5" />
              응원 사진 추가
            </button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function PrepayPickerSheet({
  cardName,
  items,
  hide,
  busy,
  onClose,
  onSubmit,
}: {
  cardName: string;
  items: Transaction[];
  hide: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (ids: string[], source: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [source, setSource] = useState("");
  const [localBusy, setLocalBusy] = useState(false);
  const allSelected = items.length > 0 && selected.size === items.length;
  const total = items
    .filter((item) => selected.has(item.id))
    .reduce((sum, item) => sum + item.amount, 0);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <AnimatedModal open onClose={onClose} ariaLabel="선결제하기" fixed>
      <ModalShell
        title={`${cardName} 선결제하기`}
        subtitle="현금으로 미리 낸 내역을 골라 주세요"
        onClose={onClose}
        footer={
          <Button
            type="button"
            disabled={selected.size === 0 || localBusy || busy}
            className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
            onClick={async () => {
              if (selected.size === 0 || localBusy) return;
              setLocalBusy(true);
              try {
                await onSubmit([...selected], source.trim());
              } finally {
                setLocalBusy(false);
              }
            }}
          >
            선결제 처리 · {selected.size}건
          </Button>
        }
      >
        {items.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#8B95A1]">
            미선결제 내역이 없어요
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              <span>고를 내역 {items.length}건</span>
              <button
                type="button"
                className="text-[#1F9D6A]"
                onClick={() =>
                  setSelected(
                    allSelected ? new Set() : new Set(items.map((item) => item.id)),
                  )
                }
              >
                {allSelected ? "전체 해제" : "전체 선택"}
              </button>
            </div>
            <ul className="space-y-1.5">
              {items.map((item) => {
                const on = selected.has(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggle(item.id)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                        on
                          ? "border-[#2DB87E] bg-[#E5F6EE]"
                          : "border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#1C212B]",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-md border",
                          on
                            ? "border-[#2DB87E] bg-[#2DB87E] text-white"
                            : "border-[#D7DCE1] text-transparent dark:border-[#3A414D]",
                        )}
                      >
                        <Check className="size-3.5" strokeWidth={3} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                          {txTitle(item)}
                        </span>
                        <span className="block text-[11px] text-[#8B95A1]">
                          {formatKoreanDateShort(item.date)}
                          {item.installmentMonths > 1
                            ? ` · ${item.installmentMonths}개월 할부`
                            : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                        {money(item.amount, hide)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="rounded-xl bg-[#F7F8FA] px-3.5 py-2.5 dark:bg-[#1C212B]">
              <p className="flex items-center justify-between text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                <span>선택 합계</span>
                <span className="font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  {money(total, hide)}
                </span>
              </p>
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-normal text-[#4E5968] dark:text-[#C5CDD6]">
                출처
              </p>
              <PrepaidSourcePicker value={source} onChange={setSource} />
            </div>
          </>
        )}
      </ModalShell>
    </AnimatedModal>
  );
}

function TodayTab({
  dash,
  hide,
  onBuy,
  onResist,
  onAction,
  onPink,
  onOpenSettings,
  onEdit,
  onAddSalary,
  onAddSide,
  onOpenCardSettings,
  onGoSettingsCards,
  onOpenGoal,
  onAddGoal,
  onOpenMoney,
  onOpenCategory,
  onAddCategory,
  onOpenBills,
  onQuickAdd,
  onQuickSaved,
  onOpenRecap,
  onRecapAction,
  onBulk,
  onToast,
}: {
  dash: Dashboard;
  hide: boolean;
  onBuy: () => void;
  onResist: () => void;
  onAction: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onPink: (state: PinkCelebrationState) => void;
  onOpenSettings: () => void;
  onEdit: (item: Transaction) => void;
  onQuickAdd: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onQuickSaved: (message: string, undoId?: string) => void;
  onOpenRecap: () => void;
  onRecapAction: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onBulk: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onToast: (message: string) => void;
  onAddSalary: () => void;
  onAddSide: () => void;
  onOpenCardSettings: (id: string) => void;
  onGoSettingsCards: () => void;
  onOpenGoal: (id: string) => void;
  onAddGoal: () => void;
  onOpenMoney: () => void;
  onOpenCategory: (id: string) => void;
  onAddCategory: () => void;
  onOpenBills: () => void;
}) {
  const [pane, setPane] = useState<"today" | "goals">("today");
  const [paneMotion, setPaneMotion] = useState<"from-left" | "from-right">("from-left");
  const paneRootRef = useRef<HTMLDivElement | null>(null);
  const paneTouchRef = useRef<{
    startX: number;
    startY: number;
    startedAt: number;
    tracking: boolean;
  } | null>(null);
  const suppressPaneClickRef = useRef(false);
  const suppressPaneClickTimerRef = useRef<number | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [prepaidOpen, setPrepaidOpen] = useState(false);
  const [cardPickOpen, setCardPickOpen] = useState(false);
  const [prepayPickerOpen, setPrepayPickerOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [resellOpen, setResellOpen] = useState(false);
  const pendingResell = (dash.resellItems ?? []).filter((item) => item.status === "pending");
  const goals = dash.savingsGoals ?? [];
  const emergencyRatio =
    dash.emergencyTarget > 0 ? dash.settings.emergencySaved / dash.emergencyTarget : 0;
  const activeSpend = activeCardId
    ? (dash.cardSpend.find((card) => card.cardId === activeCardId) ?? null)
    : null;
  const activeCard = activeCardId
    ? (dash.cards.find((card) => card.id === activeCardId) ?? null)
    : null;
  const activeItems = activeCardId
    ? dash.monthItems.filter(
        (item) => item.cardId === activeCardId && item.type === "expense",
      )
    : [];
  const activeExcluded = activeItems.filter((item) => item.excludedFromBudget).length;
  const activeName = activeSpend?.name ?? activeCard?.name ?? "카드";
  const activeColor = activeSpend?.color ?? activeCard?.color ?? "#2DB87E";
  const activeBenefit = activeSpend?.benefit ?? activeCard?.benefit ?? "";
  const activeTotal = activeSpend
    ? activeSpend.spent
    : activeItems
        .filter((item) => !item.excludedFromBudget)
        .reduce((sum, item) => sum + item.amount, 0);
  const activeUnprepaid = activeItems.filter((item) => !item.prepaid);
  const activePrepaidTotal = activeSpend
    ? activeSpend.prepaidThisMonth
    : activeItems
        .filter((item) => item.prepaid)
        .reduce((sum, item) => sum + item.amount, 0);
  const activePayback = activeSpend?.paybackDeduction ?? 0;
  const activeNextExpected = activeSpend
    ? activeSpend.nextMonthExpected
    : Math.max(0, activeTotal - activePrepaidTotal);

  const selectedItems = [...selectedIds]
    .map(
      (id) =>
        dash.monthItems.find((item) => item.id === id) ??
        dash.todayItems.find((item) => item.id === id),
    )
    .filter((item): item is Transaction => Boolean(item));
  const allExcluded =
    selectedItems.length > 0 && selectedItems.every((item) => item.excludedFromBudget);

  function enterSelect() {
    setSelectedIds(new Set());
    setSelectMode(true);
  }

  function exitSelect() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setPrepaidOpen(false);
    setCardPickOpen(false);
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk(
    body: Record<string, unknown>,
    successMessage: string,
  ): Promise<void> {
    if (bulkBusy || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const ids = [...selectedIds];
      const next = await onBulk({ action: "bulk_update_tx", ids, ...body });
      if (next) {
        exitSelect();
        onToast(successMessage);
      }
    } finally {
      setBulkBusy(false);
    }
  }

  useEffect(() => {
    return () => {
      if (suppressPaneClickTimerRef.current != null) {
        window.clearTimeout(suppressPaneClickTimerRef.current);
      }
    };
  }, []);

  function switchPane(next: "today" | "goals") {
    if (next === pane) return;
    setPaneMotion(next === "goals" ? "from-right" : "from-left");
    setPane(next);
    if (next === "goals" && selectMode) exitSelect();
  }

  function canStartPaneSwipe(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    if (
      target.closest(
        "input, textarea, select, [contenteditable='true'], [role='slider'], [role='dialog'], [data-no-swipe]",
      )
    ) {
      return false;
    }
    const root = paneRootRef.current;
    let node: Element | null = target;
    while (node && node !== root) {
      const style = window.getComputedStyle(node);
      if (style.overflowX === "auto" || style.overflowX === "scroll") {
        return false;
      }
      node = node.parentElement;
    }
    return true;
  }

  function suppressNextPaneClick() {
    suppressPaneClickRef.current = true;
    if (suppressPaneClickTimerRef.current != null) {
      window.clearTimeout(suppressPaneClickTimerRef.current);
    }
    suppressPaneClickTimerRef.current = window.setTimeout(() => {
      suppressPaneClickRef.current = false;
      suppressPaneClickTimerRef.current = null;
    }, 350);
  }

  function handlePaneTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (e.touches.length !== 1 || !canStartPaneSwipe(e.target)) {
      paneTouchRef.current = null;
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    paneTouchRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startedAt: Date.now(),
      tracking: true,
    };
  }

  function handlePaneTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    const gesture = paneTouchRef.current;
    if (!gesture?.tracking) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - gesture.startX;
    const dy = touch.clientY - gesture.startY;
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
      gesture.tracking = false;
      return;
    }
    if (Date.now() - gesture.startedAt > 900) {
      gesture.tracking = false;
    }
  }

  function handlePaneTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    const gesture = paneTouchRef.current;
    paneTouchRef.current = null;
    if (!gesture?.tracking) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - gesture.startX;
    const dy = touch.clientY - gesture.startY;
    const elapsed = Date.now() - gesture.startedAt;
    if (elapsed > 800 || Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.4) {
      return;
    }
    if (dx < 0 && pane === "today") {
      suppressNextPaneClick();
      switchPane("goals");
    } else if (dx > 0 && pane === "goals") {
      suppressNextPaneClick();
      switchPane("today");
    }
  }

  function handlePaneClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (!suppressPaneClickRef.current) return;
    suppressPaneClickRef.current = false;
    if (suppressPaneClickTimerRef.current != null) {
      window.clearTimeout(suppressPaneClickTimerRef.current);
      suppressPaneClickTimerRef.current = null;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <div
      ref={paneRootRef}
      className="space-y-3"
      onTouchStart={handlePaneTouchStart}
      onTouchMove={handlePaneTouchMove}
      onTouchEnd={handlePaneTouchEnd}
      onTouchCancel={() => {
        paneTouchRef.current = null;
      }}
      onClickCapture={handlePaneClickCapture}
    >
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
        {(
          [
            { id: "today", label: "오늘" },
            { id: "goals", label: "목표" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => switchPane(item.id)}
            className={cn(
              "rounded-xl py-2 text-[13px] font-medium",
              pane === item.id
                ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                : "text-[#8B95A1]",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        key={pane}
        className={cn(
          "space-y-3",
          paneMotion === "from-right" ? "ledger-pane-from-right" : "ledger-pane-from-left",
        )}
      >
      {pane === "goals" ? (
        <>
          <GoalsPane
            dash={dash}
            hide={hide}
            goals={goals}
            emergencyRatio={emergencyRatio}
            onAction={onAction}
            onPink={onPink}
            onOpenGoal={onOpenGoal}
            onAddGoal={onAddGoal}
            onOpenMoney={onOpenMoney}
            onOpenCategory={onOpenCategory}
            onAddCategory={onAddCategory}
            onOpenBills={onOpenBills}
            onAddSalary={onAddSalary}
            onAddSide={onAddSide}
            onOpenCardSettings={onOpenCardSettings}
            onGoSettingsCards={onGoSettingsCards}
            onOpenSettings={onOpenSettings}
            onBuy={onBuy}
            onResist={onResist}
            onToast={onToast}
          />
        </>
      ) : (
        <>
          <CheerPhotoStrip dash={dash} hide={hide} onOpenSettings={onOpenSettings} />

          <TodayHero dash={dash} hide={hide} onOpenMoney={onOpenMoney} />

          <QuickAdd
            key={dash.today}
            dash={dash}
            date={dash.today}
            onSubmit={onQuickAdd}
            onSaved={onQuickSaved}
          />

          {pendingResell.length > 0 ? (
            <button
              type="button"
              onClick={() => setResellOpen(true)}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#E5E8EB] bg-white px-3.5 py-2.5 text-left transition-colors hover:bg-[#F7F8FA] dark:border-[#2A303C] dark:bg-[#1C212B] dark:hover:bg-[#20252f]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Package className="size-4 shrink-0 text-[#1F9D6A]" />
                <span className="truncate text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                  판매 대기 {pendingResell.length}건
                </span>
                <span className="truncate text-[11.5px] text-[#8B95A1]">
                  매입 {money(pendingResell.reduce((sum, item) => sum + item.costAmount, 0), hide)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-[#1F9D6A]">
                판매 정산
                <ArrowRight className="size-3.5" />
              </span>
            </button>
          ) : null}

          <div>
            <TodayCardStrip
              dash={dash}
              hide={hide}
              activeCardId={activeCardId}
              onToggle={(cardId) =>
                setActiveCardId((current) => (current === cardId ? null : cardId))
              }
              onGoSettings={onGoSettingsCards}
            />
          </div>

          {activeCardId && activeBenefit ? (
            <BenefitTags benefit={activeBenefit} className="-mt-1 px-1" />
          ) : null}

          {activeCardId ? (
            <Card>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: activeColor }}
                    />
                    <span className="truncate">{activeName} · 이번 달</span>
                  </p>
                  <p className="mt-1 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                    총 {activeItems.length}건 · 합계 {money(activeTotal, hide)}
                    {activeExcluded > 0 ? ` · 통계 제외 ${activeExcluded}건` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {activeItems.length > 0 && !selectMode ? (
                    <button
                      type="button"
                      className="rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-medium text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
                      onClick={enterSelect}
                    >
                      선택
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
                    onClick={() => onOpenCardSettings(activeCardId)}
                  >
                    상세/편집
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1.5">
                <div className="min-w-0 rounded-xl bg-white px-2.5 py-2 dark:bg-[#171A21]">
                  <p className="truncate text-[10.5px] font-normal text-[#8B95A1]">실제 사용</p>
                  <p className="mt-0.5 truncate text-[13px] font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                    {money(activeTotal, hide)}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl bg-white px-2.5 py-2 dark:bg-[#171A21]">
                  <p className="truncate text-[10.5px] font-normal text-[#8B95A1]">선결제</p>
                  <p
                    className={cn(
                      "mt-0.5 truncate text-[13px] font-semibold tracking-tight tabular-nums",
                      activePrepaidTotal > 0
                        ? "text-[#191F28] dark:text-[#F2F4F6]"
                        : "text-[#B0B8C1] dark:text-[#6B7684]",
                    )}
                  >
                    {money(activePrepaidTotal, hide)}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl bg-white px-2.5 py-2 dark:bg-[#171A21]">
                  <p className="truncate text-[10.5px] font-normal text-[#8B95A1]">
                    결제일 납부액
                  </p>
                  <p className="mt-0.5 truncate text-[13px] font-semibold tracking-tight tabular-nums text-[#1F9D6A]">
                    {money(activeNextExpected, hide)}
                  </p>
                </div>
              </div>
              {activePayback > 0 ? (
                <p className="mt-1.5 text-right text-[11.5px] font-medium tabular-nums text-[#1F9D6A]">
                  모두의카드 페이백 차감 −{money(activePayback, hide)}
                </p>
              ) : null}
              <div className="mt-3 flex items-center justify-between gap-2">
                {activeSpend && activeSpend.performanceTarget > 0 ? (
                  <p
                    className={cn(
                      "min-w-0 truncate text-[11.5px] font-normal",
                      activeSpend.performanceMet ? "tone-text-ok" : "text-[#8B95A1]",
                    )}
                  >
                    {activeSpend.performanceMet
                      ? "실적 충족"
                      : `실적 ${compactMoney(activeSpend.performanceRemaining, hide)} 남음 · 하루 ${compactMoney(activeSpend.performanceDailyNeed, hide)}`}
                  </p>
                ) : (
                  <span className="text-[11.5px] font-normal text-[#B0B8C1] dark:text-[#5B6673]">
                    무실적
                  </span>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 rounded-lg border-[#E5E8EB] text-[12px] dark:border-[#2A303C]"
                  onClick={() => setPrepayPickerOpen(true)}
                >
                  <CreditCard className="size-3.5" />
                  선결제하기
                </Button>
              </div>

              <div className="mt-2">
                <TxList
                  items={activeItems}
                  hide={hide}
                  onEdit={onEdit}
                  emptyTitle="이 카드로 쓴 내역이 없어요"
                  selectionActive={selectMode}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                />
              </div>
              <button
                type="button"
                className="mt-1 text-[11.5px] font-normal text-[#8B95A1]"
                onClick={() => setActiveCardId(null)}
              >
                필터 해제
              </button>

              {prepayPickerOpen ? (
                <PrepayPickerSheet
                  cardName={activeName}
                  items={activeUnprepaid}
                  hide={hide}
                  busy={bulkBusy}
                  onClose={() => setPrepayPickerOpen(false)}
                  onSubmit={async (ids, source) => {
                    setBulkBusy(true);
                    try {
                      const next = await onBulk({
                        action: "bulk_update_tx",
                        ids,
                        op: "prepaid",
                        payload: { source },
                      });
                      if (next) {
                        setPrepayPickerOpen(false);
                        onToast(`${ids.length}건 선결제 처리했어요`);
                      }
                    } finally {
                      setBulkBusy(false);
                    }
                  }}
                />
              ) : null}
            </Card>
          ) : null}

          <div className="flex items-center justify-between pt-1">
            <p className="text-[14px] font-semibold">오늘 기록</p>
            <div className="flex items-center gap-2">
              <p className="text-[13px] font-medium tabular-nums">
                {money(dash.todayExpense, hide)}
              </p>
              {dash.todayItems.length > 0 && !selectMode ? (
                <button
                  type="button"
                  className="rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-medium text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
                  onClick={enterSelect}
                >
                  선택
                </button>
              ) : null}
            </div>
          </div>
          <TxList
            items={dash.todayItems}
            hide={hide}
            onEdit={onEdit}
            showDate={false}
            emptyTitle="오늘은 아직 기록이 없어요"
            emptyHint="위 '바로 기록'에서 첫 지출을 가볍게 남겨 보세요."
            selectionActive={selectMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
          />

          {dash.todayRecap.closed ? (
            <div className="flex items-center gap-2 rounded-2xl bg-[#E5F6EE]/60 px-4 py-2.5 dark:bg-[#163528]/60">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={onOpenRecap}
              >
                <CheckCircle2 className="size-4 shrink-0 text-[#1F9D6A]" />
                <span className="truncate text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                  오늘 마감 완료
                  {dash.todayRecap.closedAt
                    ? ` · ${formatClockKst(dash.todayRecap.closedAt)}`
                    : ""}
                </span>
              </button>
              <button
                type="button"
                className="shrink-0 text-[12px] font-normal text-[#8B95A1]"
                onClick={() => {
                  void onRecapAction({ action: "reopen_day" }).then((next) => {
                    if (next) onToast("마감을 해제했어요");
                  });
                }}
              >
                마감 해제
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#2DB87E] text-[14px] font-semibold text-white shadow-[var(--ledger-shadow-btn)] transition-colors hover:bg-[#24A06D]"
              onClick={onOpenRecap}
            >
              <Moon className="size-4" />
              오늘 소비 마감하기
            </button>
          )}
        </>
      )}
      </div>

      {selectMode ? (
        <BulkActionBar
          className="absolute inset-x-4 bottom-[calc(92px+env(safe-area-inset-bottom))]"
          count={selectedIds.size}
          excludeLabel={allExcluded ? "정산 제외 해제" : "정산 제외"}
          onPrepaid={() => setPrepaidOpen(true)}
          onExclude={() =>
            void runBulk(
              { op: "exclude", payload: { excluded: !allExcluded } },
              allExcluded
                ? "정산 제외를 풀었어요"
                : `${selectedIds.size}건 정산에서 제외했어요`,
            )
          }
          onCard={() => setCardPickOpen(true)}
          onCancel={exitSelect}
        />
      ) : null}
      {prepaidOpen ? (
        <PrepaidSourceSheet
          count={selectedIds.size}
          busy={bulkBusy}
          onClose={() => setPrepaidOpen(false)}
          onSubmit={(source) =>
            void runBulk(
              { op: "prepaid", payload: { source } },
              `${selectedIds.size}건 선결제 처리했어요`,
            )
          }
        />
      ) : null}
      {cardPickOpen ? (
        <CardPickSheet
          count={selectedIds.size}
          cards={dash.cards ?? []}
          busy={bulkBusy}
          onClose={() => setCardPickOpen(false)}
          onPick={(cardId) =>
            void runBulk(
              { op: "card", payload: { cardId } },
              cardId ? "카드를 바꿨어요" : "카드를 비웠어요",
            )
          }
        />
      ) : null}
      {resellOpen ? (
        <ResellSettleModal
          open={resellOpen}
          items={dash.resellItems ?? []}
          hide={hide}
          onClose={() => setResellOpen(false)}
          onAction={onAction}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}

function ResellSettleModal({
  open,
  items,
  hide,
  onClose,
  onAction,
  onToast,
}: {
  open: boolean;
  items: ResellItem[];
  hide: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onToast: (message: string) => void;
}) {
  const pending = items.filter((item) => item.status === "pending");
  const sold = items.filter((item) => item.status === "sold");
  const [selectedId, setSelectedId] = useState("");
  const [saleAmount, setSaleAmount] = useState("");
  const [soldAt, setSoldAt] = useState(todayKeyKst());
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedId(pending[0]?.id ?? "");
    setSaleAmount("");
    setSoldAt(todayKeyKst());
    setBusy(false);
    setDeletingId(null);
    // Reset only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const selected =
    pending.find((item) => item.id === selectedId) ?? pending[0] ?? null;
  const saleParsed = saleAmount.trim() === "" ? null : parseWonInput(saleAmount);
  const netProfit =
    selected && saleParsed != null
      ? resellNetProfit(selected.costAmount, saleParsed)
      : null;
  const tone = netProfit == null ? "even" : resellProfitTone(netProfit);

  async function settle() {
    if (!selected || saleParsed == null || busy) return;
    setBusy(true);
    try {
      const next = await onAction({
        action: "settle_resell_sale",
        id: selected.id,
        saleAmount: saleParsed,
        soldAt,
      });
      if (!next) return;
      const profit = resellNetProfit(selected.costAmount, saleParsed);
      onToast(
        profit > 0
          ? `정산 완료 · 순수익 ${formatWon(profit)}을 부업 수입으로 기록했어요`
          : profit < 0
            ? `정산 완료 · 리셀 손실 ${formatWon(-profit)} 표시했어요`
            : "정산 완료 · 본전이라 기록할 차액이 없어요",
      );
      if (pending.length <= 1) onClose();
      else {
        setSaleAmount("");
        setSelectedId(pending.filter((item) => item.id !== selected.id)[0]?.id ?? "");
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(item: ResellItem) {
    if (deletingId || busy) return;
    setDeletingId(item.id);
    try {
      const next = await onAction({ action: "delete_resell_item", id: item.id });
      if (next) onToast("리셀 항목을 삭제했어요");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="판매 정산">
      <ModalShell
        title="판매 정산"
        subtitle="매입가를 뺀 실질 순수익만 기록해요"
        onClose={onClose}
      >
        {pending.length === 0 ? (
          <p className="py-3 text-[13px] text-[#8B95A1]">판매 대기 중인 리셀이 없어요.</p>
        ) : (
          <>
            {pending.length > 1 ? (
              <div className="divide-y divide-[#F2F4F6] dark:divide-[#2A303C]">
                {pending.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 py-2.5 text-left",
                      selected?.id === item.id ? "text-[#191F28] dark:text-[#F2F4F6]" : "text-[#8B95A1]",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          selected?.id === item.id ? "bg-[#2DB87E]" : "bg-[#E5E8EB] dark:bg-[#2A303C]",
                        )}
                      />
                      <span className="truncate text-[13px] font-medium">{item.title}</span>
                    </span>
                    <span className="shrink-0 text-[12px] font-semibold tabular-nums">
                      매입 {money(item.costAmount, hide)}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            {selected ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 truncate text-[14px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                    {selected.title}
                  </p>
                  <button
                    type="button"
                    disabled={deletingId === selected.id}
                    className="shrink-0 text-[11.5px] font-medium text-[#8B95A1] disabled:opacity-50"
                    onClick={() => void removeItem(selected)}
                  >
                    매입 삭제
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-[#8B95A1]">매입가 · {formatKoreanDateShort(selected.boughtAt)}</span>
                  <span className="font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                    -{money(selected.costAmount, hide)}
                  </span>
                </div>

                <Field label="판매가">
                  <WonInput value={saleAmount} onChange={setSaleAmount} placeholder="판매한 금액" />
                </Field>
                <QuickAmountButtons amount={saleAmount} onAdd={setSaleAmount} />
                <Field label="판매일">
                  <Input
                    type="date"
                    value={soldAt}
                    onChange={(e) => setSoldAt(e.target.value)}
                  />
                </Field>

                <div className="rounded-2xl bg-[#F7F8FA] px-4 py-3.5 dark:bg-[#1C212B]">
                  <p className="text-[11.5px] font-normal text-[#8B95A1]">정산 미리보기</p>
                  <p
                    className={cn(
                      "mt-1 text-[22px] leading-none font-semibold tracking-tight tabular-nums",
                      tone === "profit"
                        ? "text-[#1F9D6A]"
                        : tone === "loss"
                          ? "tone-text-over"
                          : "text-[#6B7684]",
                    )}
                  >
                    {netProfit == null
                      ? "판매가를 입력해 주세요"
                      : resellProfitLabel(netProfit)}
                  </p>
                  {netProfit != null ? (
                    <p className="mt-1.5 text-[11.5px] text-[#8B95A1]">
                      {netProfit > 0
                        ? "순수익을 부업 수입으로 기록해요"
                        : netProfit < 0
                          ? "차액 손실은 '리셀 손실'로 표시해요"
                          : "차액이 없어 수입·지출 기록은 남기지 않아요"}
                    </p>
                  ) : null}
                </div>

                <Button
                  type="button"
                  disabled={busy || saleParsed == null}
                  className="h-11 w-full rounded-xl"
                  onClick={() => void settle()}
                >
                  판매 정산
                </Button>
              </>
            ) : null}
          </>
        )}

        {sold.length > 0 ? (
          <div className="border-t border-[#E5E8EB] pt-3 dark:border-[#2A303C]">
            <p className="mb-1 text-[11.5px] font-normal text-[#8B95A1]">정산 완료 {sold.length}건</p>
            <ul className="divide-y divide-[#F2F4F6] dark:divide-[#2A303C]">
              {sold.map((item) => {
                const profit = item.netProfit ?? 0;
                return (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                        {item.title}
                      </span>
                      <span className="block text-[11px] text-[#8B95A1]">
                        {item.soldAt ? formatKoreanDateShort(item.soldAt) : ""} · 매입 {money(item.costAmount, hide)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-[12.5px] font-semibold tabular-nums",
                        profit > 0
                          ? "text-[#1F9D6A]"
                          : profit < 0
                            ? "tone-text-over"
                            : "text-[#6B7684]",
                      )}
                    >
                      {profit > 0 ? "+" : profit < 0 ? "-" : ""}
                      {money(Math.abs(profit), hide)}
                    </span>
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      className="shrink-0 text-[11px] font-medium text-[#8B95A1] disabled:opacity-50"
                      onClick={() => void removeItem(item)}
                    >
                      삭제
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </ModalShell>
    </AnimatedModal>
  );
}

function CalendarTab({
  dash,
  hide,
  viewDate,
  onPick,
  onEdit,
  onDelete,
  onSavePayday,
}: {
  dash: Dashboard;
  hide: boolean;
  viewDate: string;
  onPick: (date: string) => void;
  onEdit: (item: Transaction) => void;
  onDelete: (id: string) => void;
  onSavePayday: (day: number) => void;
}) {
  const [y, m] = viewDate.split("-").map(Number);
  const [paydayEditOpen, setPaydayEditOpen] = useState(false);
  const cells = calendarGrid(y!, m! - 1);
  const monthPay = paydayForMonth(y!, m! - 1, dash.settings.payday);
  const byDate = useMemo(() => {
    const map = new Map(dash.calendarDays.map((d) => [d.date, d]));
    return map;
  }, [dash.calendarDays]);
  const dayItems = dash.monthItems.filter((t) => t.date === viewDate);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className="grid size-8 place-items-center rounded-full hover:bg-[#F4F5F7]"
          onClick={() => onPick(addDaysKey(`${viewDate.slice(0, 7)}-01`, -1))}
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-[15px] font-semibold">
          {y}년 {m}월
        </p>
        <button
          type="button"
          className="grid size-8 place-items-center rounded-full hover:bg-[#F4F5F7]"
          onClick={() => {
            const nextMonth = m === 12 ? 1 : m! + 1;
            const nextYear = m === 12 ? y! + 1 : y!;
            onPick(`${nextYear}-${String(nextMonth).padStart(2, "0")}-01`);
          }}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Card>
          <p className="text-[11px] text-[#8B95A1]">들어옴</p>
          <p className="mt-1 text-[15px] font-semibold text-[#1F9D6A]">{money(dash.monthIncome, hide)}</p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">나감</p>
          <p className="mt-1 text-[15px] font-semibold">{money(dash.monthExpense, hide)}</p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">부수익</p>
          <p className="mt-1 text-[15px] font-semibold">{money(dash.monthSideIncome, hide)}</p>
        </Card>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[#8B95A1]">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((date, idx) => {
          if (!date) return <div key={`e-${idx}`} />;
          const info = byDate.get(date);
          const selected = date === viewDate;
          return (
            <button
              key={date}
              type="button"
              onClick={() => onPick(date)}
              className={cn(
                "flex min-h-[58px] flex-col items-center rounded-xl px-0.5 py-1 hover:bg-[#F7F8FA] dark:hover:bg-[#20252f]",
                info?.overLimit ? "tone-ring-over" : "",
              )}
              title={[
                info?.noSpend ? "무지출 데이" : null,
                info?.resist ? "참음 성공" : null,
              ]
                .filter(Boolean)
                .join(" · ") || undefined}
            >
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full text-[12px] font-medium",
                  selected
                    ? "bg-[#2DB87E] text-white dark:bg-[#3DBE86]"
                    : weekdayIndex(date) === 0
                      ? "text-[#F04452]"
                      : "text-[#191F28] dark:text-[#F2F4F6]",
                )}
              >
                {Number(date.slice(8))}
              </span>
              {info && info.expense > 0 ? (
                <span className="mt-0.5 text-[9px] font-normal text-[#8B95A1]">
                  {hide ? "•" : Math.round(info.expense / 1000) + "천"}
                </span>
              ) : null}
              {info && info.income > 0 ? (
                <span className="text-[9px] font-normal text-[#1F9D6A]">
                  {hide ? "•" : "+" + Math.round(info.income / 1000) + "천"}
                </span>
              ) : null}
              {info && (info.noSpend || info.resist) ? (
                <span className="mt-0.5 flex h-4 items-center gap-0.5 text-[10px] leading-none">
                  {info.noSpend ? <span aria-label="무지출" className="text-[12px] leading-none">👍🏻</span> : null}
                  {info.resist ? <span aria-label="참음">💪</span> : null}
                </span>
              ) : null}
              <span className="mt-auto flex gap-0.5 pt-0.5">
                {info?.payday ? <span className="size-1.5 rounded-full bg-[#2DB87E]" /> : null}
                {info?.cardDue ? <span className="size-1.5 rounded-full bg-[#3D7EA6]" /> : null}
                {info?.bill ? <span className="size-1.5 rounded-full bg-[#C9842A]" /> : null}
                {info?.debtRepay ? <span className="size-1.5 rounded-full bg-[#7A5EA7]" /> : null}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8B95A1]">
        <span>👍🏻 무지출</span>
        <span>💪 참음 성공</span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-[#2DB87E]" /> 월급
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-[#3D7EA6]" /> 카드값
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-[#C9842A]" /> 고정비·구독
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-[#7A5EA7]" /> 빚 상환일
        </span>
      </div>
      <button
        type="button"
        onClick={() => setPaydayEditOpen(true)}
        className="flex w-full items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-left ring-1 ring-black/[0.04] dark:bg-[#171A21] dark:ring-white/[0.06]"
      >
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
          <span className="size-1.5 shrink-0 rounded-full bg-[#2DB87E]" />
          <span className="truncate">
            월급날 {paydayHint(dash.settings, monthPay.actualDate, monthPay.adjusted)}
          </span>
        </span>
        <span className="shrink-0 text-[11.5px] font-medium text-[#1F9D6A]">변경</span>
      </button>
      <Card>
        <p className="mb-2 text-[14px] font-semibold">{formatKoreanDate(viewDate)}</p>
        {byDate.get(viewDate)?.payday ? (
          <p className="mb-2 text-[12px] font-medium text-[#1F9D6A]">
            월급날
            {byDate.get(viewDate)?.paydayAdjusted
              ? ` (주말·공휴일 보정 → 원래 ${dash.settings.payday}일)`
              : ""}
            {" · 예정 "}
            {money(dash.settings.salaryAmount, hide)}
            {dash.salaryReceived ? ` · 들어옴 ${money(dash.monthSalaryIncome, hide)}` : ""}
          </p>
        ) : monthPay.adjusted && Number(viewDate.slice(8)) === dash.settings.payday ? (
          <p className="mb-2 text-[12px] font-normal text-[#8B95A1]">
            월급날 {paydayHint(dash.settings, monthPay.actualDate, true)}
          </p>
        ) : null}
        {(dash.cardSpend ?? [])
          .filter((card) => card.billingDay === Number(viewDate.slice(8)))
          .map((card) => (
            <p key={card.cardId} className="mb-1 text-[12px] text-[#3D7EA6]">
              {card.name} 결제 {money(card.dueAmount, hide)}
            </p>
          ))}
        {dash.fixedCosts
          .filter((item) => item.active && item.billingDay === Number(viewDate.slice(8)))
          .map((item) => (
            <p key={item.id} className="mb-1 text-[12px] text-[#C9842A]">
              {item.name} {money(item.amount, hide)}
            </p>
          ))}
        {dash.subscriptions
          .filter((item) => item.active && item.billingDay === Number(viewDate.slice(8)))
          .map((item) => (
            <p key={item.id} className="mb-1 text-[12px] text-[#C9842A]">
              {item.name} {money(item.amount, hide)}
            </p>
          ))}
        {byDate.get(viewDate)?.debtRepay ? (
          <p className="mb-1 text-[12px] font-medium text-[#7A5EA7]">
            빚 상환일{byDate.get(viewDate)?.debtRepay && dash.debt.remainingAmount > 0
              ? ` · 남은 빚 ${money(dash.debt.remainingAmount, hide)}`
              : ""}
          </p>
        ) : null}
        {byDate.get(viewDate)?.noSpend ? (
          <p className="mb-1 text-[12px] font-medium text-[#1F9D6A]">👍🏻 무지출 데이</p>
        ) : null}
        {dash.resistAll
          .filter((item) => item.date === viewDate)
          .map((item) => (
            <p key={item.id} className="mb-1 text-[12px] font-medium text-[#E91E8C]">
              💪 참음 {money(item.amount, hide)}
              {item.allocationLabel ? ` → ${item.allocationLabel}` : ""}
              {item.memo ? ` · ${item.memo}` : ""}
            </p>
          ))}
        <TxList
          items={dayItems}
          hide={hide}
          onEdit={onEdit}
          emptyTitle="이 날은 기록이 없어요"
          emptyHint="다른 날짜를 눌러 보거나 새 기록을 추가해 보세요."
        />
      </Card>
      {paydayEditOpen ? (
        <PaydayEditModal
          dash={dash}
          onClose={() => setPaydayEditOpen(false)}
          onSave={(day) => {
            onSavePayday(day);
            setPaydayEditOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function PaydayEditModal({
  dash,
  onClose,
  onSave,
}: {
  dash: Dashboard;
  onClose: () => void;
  onSave: (day: number) => void;
}) {
  const [draft, setDraft] = useState(String(dash.settings.payday));
  const parsed = Number(draft);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 31;
  const [py, pm] = dash.today.split("-").map(Number);
  const preview = paydayForMonth(
    py!,
    pm! - 1,
    valid ? parsed : dash.settings.payday,
  );
  const previewDay = valid ? parsed : dash.settings.payday;
  return (
    <AnimatedModal open onClose={onClose} ariaLabel="월급날 변경">
      <ModalShell
        title="월급날"
        subtitle="매달 며칠에 월급이 들어오나요?"
        onClose={onClose}
        footer={
          <Button
            type="button"
            disabled={!valid}
            className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D] disabled:opacity-50"
            onClick={() => {
              if (valid) onSave(parsed);
            }}
          >
            저장
          </Button>
        }
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Input
              value={draft}
              inputMode="numeric"
              maxLength={2}
              aria-label="월급날 (1~31일)"
              onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 2))}
              className="h-11 w-20 min-w-0 text-center text-[16px] font-semibold tabular-nums"
            />
            <span className="text-[13px] font-medium text-[#6B7684] dark:text-[#C5CDD6]">일</span>
          </div>
          <p className="text-[12px] font-medium text-[#1F9D6A]">
            {paydayHint({ payday: previewDay }, preview.actualDate, preview.adjusted)}
          </p>
          <p className="text-[11.5px] leading-4 text-[#8B95A1]">
            주말·공휴일이면 직전 평일에 들어와요. 1~31일까지 고를 수 있고, 짧은 달은 그 달
            말일로 맞춰져요.
            <br />이번 달 입금일 → {formatKoreanDate(preview.actualDate)}
          </p>
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

function StatsTab({
  dash,
  hide,
  onAction,
  onOpenCalendar,
}: {
  dash: Dashboard;
  hide: boolean;
  onAction: (body: Record<string, unknown>) => void;
  onOpenCalendar: () => void;
}) {
  const total = dash.monthExpense || 1;
  const monthSlices = dash.categories
    .filter((c) => c.kind === "expense")
    .map((c) => ({
      name: c.name,
      color: c.color,
      amount: dash.monthItems
        .filter(
          (t) => t.type === "expense" && !t.excludedFromBudget && t.categoryId === c.id,
        )
        .reduce((s, t) => s + t.amount, 0),
    }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const weekDelta = dash.weekExpense - dash.prevWeekExpense;
  const monthByCat = dash.categories
    .filter((c) => c.kind === "expense")
    .map((c) => ({
      ...c,
      spent: dash.monthItems
        .filter(
          (t) => t.type === "expense" && !t.excludedFromBudget && t.categoryId === c.id,
        )
        .reduce((s, t) => s + t.amount, 0),
    }))
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  const [saved, setSaved] = useState(
    toManWonInput(dash.thisMonthLog?.savedAmount || dash.settings.savingsAmount || 0),
  );
  const [invested, setInvested] = useState(
    toManWonInput(dash.thisMonthLog?.investAmount || dash.settings.investAmount || 0),
  );
  const [emergency, setEmergency] = useState(
    toManWonInput(dash.thisMonthLog?.emergencyAmount || dash.settings.emergencyAmount || 0),
  );
  const [memo, setMemo] = useState(dash.thisMonthLog?.memo ?? "");
  const [receiptOpen, setReceiptOpen] = useState(false);

  useEffect(() => {
    setSaved(
      toManWonInput(dash.thisMonthLog?.savedAmount || dash.settings.savingsAmount || 0),
    );
    setInvested(
      toManWonInput(dash.thisMonthLog?.investAmount || dash.settings.investAmount || 0),
    );
    setEmergency(
      toManWonInput(dash.thisMonthLog?.emergencyAmount || dash.settings.emergencyAmount || 0),
    );
    setMemo(dash.thisMonthLog?.memo ?? "");
  }, [dash.thisMonthLog, dash.settings.savingsAmount, dash.settings.investAmount, dash.settings.emergencyAmount]);

  const spendTone =
    dash.spendLevel === "hard" || dash.spendLevel === "tight"
      ? "tone-text-over"
      : dash.spendLevel === "ok"
        ? "tone-text-warn"
        : "tone-text-ok";

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Card>
          <p className="text-[11px] text-[#8B95A1]">참은 돈</p>
          <p className="mt-1 text-[15px] font-semibold text-[#E91E8C]">
            {money(dash.resistTotal, hide)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#8B95A1]">
            이번 달 {money(dash.monthResist, hide)}
          </p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">빚 줄어든 금액</p>
          <p className="mt-1 text-[15px] font-semibold text-[#1F9D6A]">
            {money(dash.debt.repaidAmount, hide)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#8B95A1]">
            {dash.debt.initialAmount > 0 ? formatRatio(dash.debt.progress) : "빚 없음"}
          </p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">부업 수익</p>
          <p className="mt-1 text-[15px] font-semibold">
            {money(dash.monthSideIncome, hide)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#8B95A1]">이번 달</p>
        </Card>
      </div>
      <NetWorthChart history={dash.netWorthHistory} hide={hide} />
      <Card className="flex items-center justify-between py-3">
        <p className="text-[12.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          고정 구독료 합계
        </p>
        <p className="text-[15px] font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
          {money(dash.subscriptionMonthly, hide)}
          <span className="ml-1 text-[11px] font-normal text-[#8B95A1]">/월</span>
        </p>
      </Card>
      <div>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => setReceiptOpen(true)}
        >
          <Receipt className="size-4" />
          월말 결산 영수증
        </Button>
      </div>
      <CategoryDonut slices={monthSlices} hide={hide} />
      <MonthFlow dash={dash} hide={hide} onOpenCalendar={onOpenCalendar} />
      <div className="grid grid-cols-2 gap-2">
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 주</p>
          <p className="mt-1 text-[18px] font-semibold">{money(dash.weekExpense, hide)}</p>
          {dash.budgetActive ? (
            <p className="mt-1 text-[11px] leading-4 text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
          ) : null}
        </Card>
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 달</p>
          <p className="mt-1 text-[18px] font-semibold">{money(dash.monthExpense, hide)}</p>
        </Card>
      </div>
      <div className={cn("grid gap-2", dash.monthIncome > 0 ? "grid-cols-3" : "grid-cols-1")}>
        {dash.monthIncome > 0 ? (
          <>
            <Card>
              <p className="text-[11px] text-[#8B95A1]">총 수입</p>
              <p className="mt-1 text-[15px] font-semibold tabular-nums tone-text-ok">
                +{money(dash.monthIncome, hide)}
              </p>
            </Card>
            <Card>
              <p className="text-[11px] text-[#8B95A1]">부업·기타 수입</p>
              <p className="mt-1 text-[15px] font-semibold tabular-nums">
                {money(dash.monthOtherIncome, hide)}
              </p>
            </Card>
          </>
        ) : null}
        <Card>
          <p className="text-[11px] text-[#8B95A1]">카드 결제</p>
          <p className="mt-1 text-[15px] font-semibold tabular-nums">{money(dash.cardDueTotal, hide)}</p>
        </Card>
      </div>
      <Card>
        <p className="text-[12px] text-[#8B95A1]">지난주 대비</p>
        <p
          className={cn(
            "mt-1 text-[18px] font-semibold",
            weekDelta > 0 ? "tone-text-over" : "tone-text-ok",
          )}
        >
          {weekDelta > 0 ? "+" : ""}
          {money(weekDelta, hide)}
        </p>
        <p className="mt-1 text-[12px] text-[#8B95A1]">
          지난주 {money(dash.prevWeekExpense, hide)} · 이번 달 식비 {money(dash.monthFood, hide)}
        </p>
      </Card>
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[14px] font-semibold">카드별 소비</p>
          <p className="text-[13px] font-medium">
            {money(dash.cardMonthTotal, hide)} · 결제 {money(dash.cardDueTotal, hide)}
          </p>
        </div>
        <CardSpendList dash={dash} hide={hide} />
      </Card>
      {dash.budgetActive ? (
      <Card>
        <p className="text-[12px] text-[#8B95A1]">소비 진단</p>
        <p className={cn("mt-1 text-[18px] font-semibold", spendTone)}>
          {SPEND_LEVEL_LABEL[dash.spendLevel]}
        </p>
        <p className="mt-1 text-[12px] text-[#8B95A1]">
          월급 대비 지출 {dash.settings.salaryAmount > 0 ? formatRatio(dash.spendRatio) : "—"}
          {" · "}식비 {dash.settings.salaryAmount > 0 ? formatRatio(dash.foodSalaryRatio) : "—"}
        </p>
        <div className="mt-3 space-y-2.5">
          {dash.diagnosisBars.map((bar) => (
            <div key={bar.key}>
              <div className="mb-1 flex justify-between text-[13px]">
                <span>{bar.name}</span>
                <span className="font-medium">
                  {money(bar.spent, hide)} · {formatRatio(bar.salaryRatio)}
                </span>
              </div>
              <ProgressBar value={bar.spent} max={dash.settings.salaryAmount || 1} />
            </div>
          ))}
        </div>
      </Card>
      ) : null}
      <Card>
        <p className="mb-3 text-[14px] font-semibold">이번 달 항목 비율</p>
        <div className="space-y-2.5">
          {monthByCat.length === 0 ? (
            <p className="text-[13px] text-[#8B95A1]">아직 지출이 없습니다.</p>
          ) : (
            monthByCat.map((c) => (
              <div key={c.id}>
                <div className="mb-1 flex justify-between text-[13px]">
                  <span>{c.name}</span>
                  <span className="font-medium">
                    {money(c.spent, hide)} · {Math.round((c.spent / total) * 100)}%
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#2A303C]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.round((c.spent / total) * 100)}%`,
                      background: c.color,
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
      <Card>
        <p className="mb-1 text-[14px] font-semibold">이번 달 저축 기록</p>
        <p className="mb-3 text-[12px] text-[#8B95A1]">
          누적 저축 {money(dash.accumulatedSaved, hide)} · {dash.settings.investName}{" "}
          {money(dash.accumulatedInvest, hide)} · 비상금 {money(dash.accumulatedEmergency, hide)}
        </p>
        <label className="mb-2 block text-[12px] text-[#8B95A1]">저축</label>
        <ManWonInput value={saved} onChange={setSaved} />
        <label className="mt-2 mb-2 block text-[12px] text-[#8B95A1]">{dash.settings.investName}</label>
        <ManWonInput value={invested} onChange={setInvested} />
        <label className="mt-2 mb-2 block text-[12px] text-[#8B95A1]">비상금</label>
        <ManWonInput value={emergency} onChange={setEmergency} />
        <label className="mt-2 mb-2 block text-[12px] text-[#8B95A1]">메모</label>
        <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="선택" />
        <Button
          type="button"
          className="mt-3 h-10 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() =>
            onAction({
              action: "save_savings_log",
              periodKey: dash.periodKey,
              savedAmount: parseManWonInput(saved) ?? 0,
              investAmount: parseManWonInput(invested) ?? 0,
              emergencyAmount: parseManWonInput(emergency) ?? 0,
              memo,
            })
          }
        >
          이번 달 기록
        </Button>
        {dash.savingsLogs.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {dash.savingsLogs.map((log) => (
              <li key={log.id} className="flex items-center justify-between text-[12px]">
                <span className="text-[#8B95A1]">{log.periodKey.slice(0, 7)}</span>
                <span className="font-medium">
                  저축 {money(log.savedAmount, hide)} · 투자 {money(log.investAmount, hide)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      {receiptOpen ? (
        <ReceiptModal
          open={receiptOpen}
          dash={dash}
          hide={hide}
          onClose={() => setReceiptOpen(false)}
        />
      ) : null}
    </div>
  );
}


function NetWorthChart({
  history,
  hide,
}: {
  history: NetWorthPoint[];
  hide: boolean;
}) {
  const width = 320;
  const height = 144;
  const padX = 12;
  const padY = 18;
  const bounds = netWorthBounds(history);
  const span = Math.max(1, bounds.max - bounds.min);
  const x = (i: number) =>
    history.length <= 1 ? width / 2 : padX + (i * (width - padX * 2)) / (history.length - 1);
  const y = (value: number) => padY + ((bounds.max - value) / span) * (height - padY * 2);
  const points = history.map((point, i) => `${x(i)},${y(point.netWorth)}`).join(" ");
  const zeroY = y(0);
  const latest = history[history.length - 1];
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <TrendingUp className="size-4 text-[#1F9D6A]" />
          순자산 꺾은선
        </p>
        <span className="text-[10.5px] font-normal text-[#8B95A1]">
          (저금통+저축) − (빚+카드값)
        </span>
      </div>
      <p className="mt-2 text-[24px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
        {money(latest?.netWorth ?? 0, hide)}
      </p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-2 h-[144px] w-full"
        role="img"
        aria-label="월별 순자산 꺾은선 그래프"
      >
        <defs>
          <linearGradient id="nw-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#2DB87E" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2DB87E" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          x2={width - padX}
          y1={zeroY}
          y2={zeroY}
          stroke="#E5E8EB"
          strokeWidth="1"
          strokeDasharray="3 4"
          className="dark:stroke-[#2A303C]"
        />
        {history.length > 1 ? (
          <>
            <polygon
              points={`${x(0)},${zeroY} ${points} ${x(history.length - 1)},${zeroY}`}
              fill="url(#nw-fill)"
            />
            <polyline
              points={points}
              fill="none"
              stroke="#2DB87E"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}
        {history.map((point, i) => (
          <g key={point.month}>
            <circle
              cx={x(i)}
              cy={y(point.netWorth)}
              r="3.8"
              fill="#2DB87E"
              stroke="#ffffff"
              strokeWidth="2"
              className="dark:stroke-[#171A21]"
            />
            <text
              x={x(i)}
              y={height - 2}
              textAnchor="middle"
              style={{ fill: "#8B95A1", fontSize: 9, fontWeight: 600 }}
            >
              {point.label}
            </text>
          </g>
        ))}
      </svg>
      {latest ? (
        <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
          {(
            [
              { label: "저금통", value: latest.jars },
              { label: "저축", value: latest.savings },
              { label: "남은 빚", value: latest.debt },
              { label: "카드값", value: latest.card },
            ] as const
          ).map((item) => (
            <div key={item.label} className="rounded-lg bg-white px-1 py-1.5 dark:bg-[#171A21]">
              <p className="text-[9.5px] font-normal text-[#8B95A1]">{item.label}</p>
              <p className="mt-0.5 text-[10.5px] font-medium tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(item.value, hide)}
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

function ReceiptModal({
  open,
  dash,
  hide,
  onClose,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
}) {
  const rows: Array<{ label: string; value: string; tone?: string }> = [
    { label: "총 수입", value: `+${money(dash.monthIncome, hide)}`, tone: "tone-text-ok" },
    { label: "총 지출", value: money(dash.monthExpense, hide) },
    {
      label: "남은 생활비",
      value: dash.livingLeft >= 0 ? money(dash.livingLeft, hide) : `${money(Math.abs(dash.livingLeft), hide)} 초과`,
      tone: dash.livingLeft >= 0 ? "tone-text-ok" : "tone-text-over",
    },
    { label: "카드 결제 예정", value: money(dash.cardDueTotal, hide) },
    { label: "빚 갚은 돈", value: money(dash.debt.repaidThisMonth, hide), tone: "tone-text-ok" },
    { label: "저금통에 모은 돈", value: money(dash.monthJarAdded, hide), tone: "tone-text-ok" },
    { label: "참은 돈", value: `${money(dash.monthResist, hide)} (총 ${money(dash.resistTotal, hide)})`, tone: "text-[#E91E8C]" },
    { label: "무지출 데이", value: `${dash.noSpendDays}일` },
    {
      label: "가장 많이 쓴 곳",
      value:
        dash.topSpendAmount > 0
          ? `${dash.topSpendName} ${money(dash.topSpendAmount, hide)}`
          : "없음",
    },
  ];
  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="월말 결산 영수증">
      <ModalShell title={`${dash.monthLabel} 결산 영수증`} onClose={onClose}>
        <div className="rounded-[14px] border border-dashed border-[#D7DCE1] bg-white px-4 py-4 dark:border-[#3A414D] dark:bg-[#171A21]">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold tracking-tight">COTD 영수증</p>
            <Receipt className="size-4 text-[#1F9D6A]" />
          </div>
          <p className="mt-1 text-[11px] text-[#8B95A1]">{dash.monthLabel}</p>
          <ul className="mt-3 space-y-2 border-t border-dashed border-[#E5E8EB] pt-3 dark:border-[#2A303C]">
            {rows.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="text-[#6B7684]">{row.label}</span>
                <span className={cn("font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]", row.tone)}>
                  {row.value}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-dashed border-[#E5E8EB] pt-2.5 text-center text-[10.5px] font-normal text-[#8B95A1] dark:border-[#2A303C]">
            원필이와 함께한 한 달, 수고했어!
          </div>
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

function SettingsTab({
  dash,
  hide,
  dark,
  onDark,
  onSave,
  onOpenCard,
  onAddCard,
  onOpenCategory,
  onAddCategory,
  onOpenBills,
  onAddPhoto,
  onDeletePhoto,
  onPhotoError,
  onSaveMilestoneLabels,
  onToast,
  onLogout,
}: {
  dash: Dashboard;
  hide: boolean;
  dark: boolean;
  onDark: (next: boolean) => void;
  onSave: (body: Record<string, unknown>) => void;
  onOpenCard: (id: string) => void;
  onAddCard: () => void;
  onOpenCategory: (id: string) => void;
  onAddCategory: (kind: TxType) => void;
  onOpenBills: () => void;
  onAddPhoto: (dataUrl: string) => Promise<PostResult | null>;
  onDeletePhoto: (id: string) => Promise<PostResult | null>;
  onPhotoError: (message: string) => void;
  onSaveMilestoneLabels: (labels: Record<string, string>) => void;
  onToast: (message: string) => void;
  onLogout: () => void;
}) {
  const [minimizeToTray, setMinimizeToTray] = useState(isMinimizeToTrayEnabled);
  const [uploading, setUploading] = useState(false);
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cards = dash.cards ?? [];
  const photos = dash.cheerPhotos ?? [];
  const expenseCategories = selectableExpenseCategories(dash.categories);
  const incomeCategories = dash.categories.filter((category) => category.kind === "income");
  const [paydayDraft, setPaydayDraft] = useState(String(dash.settings.payday));
  const [quoteEditorOpen, setQuoteEditorOpen] = useState(false);
  const [quoteDrafts, setQuoteDrafts] = useState<Record<RecapTone, string[]>>(() =>
    cheerQuoteDraftsFrom(dash.settings.cheerQuotes),
  );
  const [milestoneLabels, setMilestoneLabels] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const item of mergeMilestones(dash.settings.milestoneLabels)) {
      init[String(item.amount)] = item.label;
    }
    return init;
  });
  const milestoneLabelsKey = JSON.stringify(dash.settings.milestoneLabels);

  const quoteDraftsKey = JSON.stringify(dash.settings.cheerQuotes ?? {});

  useEffect(() => {
    const init: Record<string, string> = {};
    for (const item of mergeMilestones(JSON.parse(milestoneLabelsKey) as Record<string, string>)) {
      init[String(item.amount)] = item.label;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMilestoneLabels(init);
  }, [milestoneLabelsKey]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPaydayDraft(String(dash.settings.payday));
  }, [dash.settings.payday]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuoteDrafts(cheerQuoteDraftsFrom(JSON.parse(quoteDraftsKey) as CheerQuotes));
  }, [quoteDraftsKey]);

  const paydayValue = Number(paydayDraft);
  const paydayValid =
    Number.isInteger(paydayValue) && paydayValue >= 1 && paydayValue <= 31;
  const [paydayYear, paydayMonth] = dash.today.split("-").map(Number);
  const paydayPreview = paydayForMonth(
    paydayYear!,
    paydayMonth! - 1,
    paydayValid ? paydayValue : dash.settings.payday,
  );
  const customQuoteTones = RECAP_TONES.filter(
    (tone) => (dash.settings.cheerQuotes?.[tone]?.length ?? 0) > 0,
  ).length;

  function updateQuoteLine(tone: RecapTone, index: number, value: string) {
    setQuoteDrafts((prev) => ({
      ...prev,
      [tone]: prev[tone].map((line, i) =>
        i === index ? value.slice(0, CHEER_QUOTE_MAX_LENGTH) : line,
      ),
    }));
  }

  function removeQuoteLine(tone: RecapTone, index: number) {
    setQuoteDrafts((prev) => ({
      ...prev,
      [tone]: prev[tone].filter((_, i) => i !== index),
    }));
  }

  function addQuoteLine(tone: RecapTone) {
    setQuoteDrafts((prev) => {
      if (prev[tone].length >= CHEER_QUOTES_MAX_PER_TONE) return prev;
      return { ...prev, [tone]: [...prev[tone], ""] };
    });
  }

  function saveCheerQuotes() {
    onSave({ cheerQuotes: cheerQuotesFromDrafts(quoteDrafts) });
    onToast("응원 문구를 저장했어요");
  }

  function resetCheerTone(tone: RecapTone) {
    setQuoteDrafts((prev) => ({ ...prev, [tone]: [...DEFAULT_CHEER_QUOTES[tone]] }));
    const saved = dash.settings.cheerQuotes ?? {};
    if (saved[tone] && saved[tone]!.length > 0) {
      const next: CheerQuotes = { ...saved };
      delete next[tone];
      onSave({ cheerQuotes: next });
    }
    onToast(`${CHEER_TONE_META[tone].label} 문구를 기본값으로 되돌렸어요`);
  }

  function resetAllCheerTones() {
    setQuoteDrafts(cheerQuoteDraftsFrom({}));
    onSave({ cheerQuotes: {} });
    onToast("응원 문구를 모두 기본값으로 되돌렸어요");
  }

  async function handlePhotoFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (files.length === 0 || uploading) return;
    const remaining = Math.max(0, MAX_CHEER_PHOTOS - photos.length);
    if (remaining === 0) {
      onPhotoError(`응원 사진은 ${MAX_CHEER_PHOTOS}장까지 보관할 수 있습니다.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const targets = files.slice(0, remaining);
    const skipped = files.length - targets.length;
    setUploading(true);
    setPhotoProgress({ done: 1, total: targets.length });
    let added = 0;
    let failed = 0;
    try {
      for (let i = 0; i < targets.length; i += 1) {
        setPhotoProgress({ done: i + 1, total: targets.length });
        try {
          const dataUrl = await fileToCheerPhotoDataUrl(targets[i]!);
          if (dataUrl.length > MAX_CHEER_PHOTO_DATA_URL_LENGTH) {
            throw new Error("사진 용량이 너무 큽니다.");
          }
          const next = await onAddPhoto(dataUrl);
          if (next) added += 1;
          else failed += 1;
        } catch {
          failed += 1;
        }
      }
    } finally {
      setUploading(false);
      setPhotoProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
    if (added > 0 && failed === 0 && skipped === 0) {
      onToast(
        added > 1 ? `응원 사진 ${added}장을 추가했어요` : "응원 사진을 추가했어요",
      );
      return;
    }
    const parts: string[] = [];
    if (added > 0) parts.push(`${added}장 추가`);
    if (failed > 0) parts.push(`${failed}장은 추가하지 못했어요`);
    if (skipped > 0) parts.push(`최대 ${MAX_CHEER_PHOTOS}장이라 ${skipped}장은 건너뛰었어요`);
    if (parts.length > 0) onPhotoError(parts.join(" · "));
  }

  async function handlePhotoDelete(id: string) {
    if (deletingPhotoId) return;
    setDeletingPhotoId(id);
    await onDeletePhoto(id);
    setDeletingPhotoId(null);
  }

  return (
    <div className="space-y-3">
      <AccordionSection
        title="카드 · 구독"
        summary={cards.length > 0 ? `카드 ${cards.length}장` : "카드를 추가해 보세요"}
        defaultOpen
      >
        <div className="space-y-2.5">
          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                카드 관리
              </p>
              <button
                type="button"
                className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
                onClick={onAddCard}
              >
                + 카드 추가
              </button>
            </div>
            {cards.length === 0 ? (
              <button
                type="button"
                className="w-full rounded-2xl bg-[#F7F8FA] px-3.5 py-3 text-left text-[12px] text-[#8B95A1] dark:bg-[#1C212B]"
                onClick={onAddCard}
              >
                아직 카드가 없어요. 첫 카드를 추가해 보세요.
                <span className="ml-1 font-medium text-[#1F9D6A]">추가 →</span>
              </button>
            ) : (
              <div className="space-y-1.5">
                {cards.map((card) => {
                  const spend = dash.cardSpend.find((item) => item.cardId === card.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => onOpenCard(card.id)}
                      className="flex w-full items-start justify-between gap-2 rounded-2xl bg-[#F7F8FA] px-3.5 py-2.5 text-left dark:bg-[#1C212B]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ background: card.color }}
                          />
                          <span className="truncate">{card.name}</span>
                          {!card.active ? (
                            <span className="rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-medium text-[#8B95A1] dark:bg-[#171A21]">
                              중지
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1 block text-[11.5px] leading-4 text-[#8B95A1]">
                          한도 {card.monthLimit > 0 ? compactMoney(card.monthLimit, hide) : "없음"}
                          {card.performanceTarget > 0
                            ? ` · 실적 ${compactMoney(card.performanceTarget, hide)}`
                            : ""}
                          {card.billingDay > 0 ? ` · ${card.billingDay}일 결제` : ""}
                          {spend ? ` · 실제 사용 ${money(spend.spent, hide)}` : ""}
                          {spend && spend.paybackDeduction > 0
                            ? ` · 페이백 차감 −${money(spend.paybackDeduction, hide)}`
                            : ""}
                        </span>
                        <BenefitTags benefit={card.benefit} className="mt-1.5" />
                      </span>
                      <span className="shrink-0 text-[12px] font-medium text-[#1F9D6A]">편집</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#171A21]"
            onClick={onOpenBills}
          >
            <span className="text-[12px] text-[#8B95A1]">고정비와 구독 관리·추가</span>
            <span className="shrink-0 text-[12px] font-medium text-[#1F9D6A]">관리</span>
          </button>
        </div>
      </AccordionSection>

      <AccordionSection
        title="카테고리 관리"
        summary={`지출 ${expenseCategories.length} · 수입 ${incomeCategories.length}`}
        defaultOpen
      >
        <div className="space-y-3 rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
          {([
            { kind: "expense" as const, label: "지출", items: expenseCategories },
            { kind: "income" as const, label: "수입", items: incomeCategories },
          ]).map((group) => (
            <div key={group.kind}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  {group.label}
                </p>
                <button
                  type="button"
                  className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
                  onClick={() => onAddCategory(group.kind)}
                >
                  + 추가
                </button>
              </div>
              {group.items.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {group.items.map((category) => {
                    const tone = categoryTone(category.color);
                    return (
                      <button
                        key={category.id}
                        type="button"
                        aria-label={`${category.name} 카테고리 편집`}
                        className="min-h-9 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-transform active:scale-[0.97]"
                        style={{ background: tone.bg, color: tone.fg }}
                        onClick={() => onOpenCategory(category.id)}
                      >
                        {category.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[12px] text-[#8B95A1]">
                  아직 {group.label} 카테고리가 없어요.
                </p>
              )}
            </div>
          ))}
        </div>
      </AccordionSection>

      <AccordionSection
        title="예산 · 월급"
        summary={`월급날 ${dash.settings.payday}일 · ${monthKeyLabel(dash.settings.budgetStartMonth)}부터`}
      >
        <div className="space-y-2.5">
          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="settings-payday-input"
                className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]"
              >
                월급날
              </label>
              <span className="shrink-0 text-[11.5px] font-normal text-[#1F9D6A]">
                {paydayHint(
                  { payday: paydayValid ? paydayValue : dash.settings.payday },
                  paydayPreview.actualDate,
                  paydayPreview.adjusted,
                )}
              </span>
            </div>
            <div className="mt-2 flex min-w-0 items-center gap-2">
              <Input
                id="settings-payday-input"
                value={paydayDraft}
                inputMode="numeric"
                maxLength={2}
                aria-label="월급날 (1~31일)"
                onChange={(e) =>
                  setPaydayDraft(e.target.value.replace(/\D/g, "").slice(0, 2))
                }
                className="h-9 w-16 min-w-0 text-center tabular-nums"
              />
              <span className="text-[12px] font-medium text-[#6B7684] dark:text-[#C5CDD6]">일</span>
              <Button
                type="button"
                disabled={!paydayValid || paydayValue === dash.settings.payday}
                className="ml-auto h-9 rounded-xl bg-[#2DB87E] px-3 text-[12px] text-white hover:bg-[#24A06D] disabled:opacity-50"
                onClick={() => {
                  if (paydayValid) onSave({ payday: paydayValue });
                }}
              >
                저장
              </Button>
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-[#8B95A1]">
              주말·공휴일이면 직전 평일에 들어와요. 이번 달 입금일 →{" "}
              {formatKoreanDate(paydayPreview.actualDate)}
            </p>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <p className="mb-2 text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
              예산·월급 배분 시작 월
            </p>
            <div className="flex min-w-0 items-center gap-2">
              <Input
                type="month"
                value={dash.settings.budgetStartMonth}
                min="2000-01"
                max="2100-12"
                onChange={(e) => {
                  const value = e.target.value;
                  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
                    onSave({ budgetStartMonth: value });
                  }
                }}
                className="min-w-0 max-w-full flex-1"
              />
            </div>
            <p className="mt-2 text-[11.5px] font-normal text-[#4E5968] dark:text-[#C5CDD6]">
              {dash.budgetActive
                ? `${monthKeyLabel(dash.settings.budgetStartMonth)}부터 적용 중`
                : `${monthKeyLabel(dash.settings.budgetStartMonth)} 1일부터 적용`}
            </p>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <p className="mb-2 text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
              주 시작 요일
            </p>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    onSave({ weekStartDay: idx });
                  }}
                  className={cn(
                    "min-w-0 rounded-xl py-2 text-[12px] font-medium",
                    dash.settings.weekStartDay === idx
                      ? "bg-[#2DB87E] text-white"
                      : "bg-[#F7F8FA] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  참음 도감 문구
                </p>
                <p className="mt-1 text-[11.5px] text-[#8B95A1]">
                  3만~100만 단계 이름을 직접 바꿔요
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 text-[12px] font-medium text-[#8B95A1]"
                onClick={() => {
                  const init: Record<string, string> = {};
                  for (const item of DEFAULT_MILESTONES) {
                    init[String(item.amount)] = item.label;
                  }
                  setMilestoneLabels(init);
                }}
              >
                기본값
              </button>
            </div>
            <div className="mt-2.5 space-y-1.5">
              {DEFAULT_MILESTONES.map((item) => (
                <div key={item.amount} className="flex min-w-0 items-center gap-2">
                  <span className="w-[52px] shrink-0 text-[11.5px] font-medium tabular-nums text-[#6B7684]">
                    {formatManWon(item.amount)}
                  </span>
                  <Input
                    value={milestoneLabels[String(item.amount)] ?? ""}
                    onChange={(e) =>
                      setMilestoneLabels((prev) => ({
                        ...prev,
                        [String(item.amount)]: e.target.value.slice(0, 30),
                      }))
                    }
                    placeholder={item.label}
                    className="h-9 min-w-0 flex-1 rounded-lg text-[12.5px]"
                  />
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              className="mt-2.5 h-10 w-full rounded-xl"
              onClick={() => onSaveMilestoneLabels(milestoneLabels)}
            >
              도감 문구 저장
            </Button>
          </div>
        </div>
      </AccordionSection>

      <AccordionSection
        title="앱 · 백업"
        summary={`응원 사진 ${photos.length}장 · ${dark ? "다크" : "라이트"}`}
      >
        <div className="space-y-2.5">
          <div className="space-y-3 rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <ToggleSwitch
              label="금액 숨기기"
              checked={dash.settings.hideAmounts}
              onChange={(next) => onSave({ hideAmounts: next })}
            />
            <ToggleSwitch label="다크 모드" checked={dark} onChange={onDark} />
            {isLedgerDesktop() ? (
              <ToggleSwitch
                label="닫으면 트레이로"
                checked={minimizeToTray}
                onChange={(next) => {
                  setMinimizeToTray(next);
                  setMinimizeToTrayEnabled(next);
                  notifyDesktopMinimizeToTray(next);
                }}
              />
            ) : null}
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                응원 사진
              </p>
              <span className="text-[11.5px] font-normal text-[#8B95A1]">
                {photos.length}/{MAX_CHEER_PHOTOS}
              </span>
            </div>
            <div className={photos.length > 0 ? "grid grid-cols-3 gap-2" : ""}>
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="relative aspect-square overflow-hidden rounded-2xl bg-[#F7F8FA] dark:bg-[#1C212B]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.dataUrl}
                    alt="응원 사진"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="사진 삭제"
                    disabled={deletingPhotoId === photo.id}
                    className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm disabled:opacity-40"
                    onClick={() => void handlePhotoDelete(photo.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
              {photos.length < MAX_CHEER_PHOTOS ? (
                <label
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#D8DEE5] bg-[#F7F8FA] text-[11.5px] font-medium text-[#8B95A1] dark:border-[#2A303C] dark:bg-[#1C212B]",
                    photos.length > 0 ? "aspect-square" : "w-full py-6",
                    uploading && "pointer-events-none opacity-60",
                  )}
                >
                  <ImagePlus className="size-5" />
                  {uploading
                    ? photoProgress
                      ? `추가 중 (${photoProgress.done}/${photoProgress.total})`
                      : "추가 중"
                    : "사진 추가"}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => void handlePhotoFiles(e.target.files)}
                  />
                </label>
              ) : null}
            </div>
            <p className="mt-2 text-[11px] leading-4 text-[#8B95A1]">
              여러 장을 한 번에 고를 수 있어요 (최대 {MAX_CHEER_PHOTOS}장)
            </p>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <button
              type="button"
              aria-expanded={quoteEditorOpen}
              className="flex w-full items-center justify-between gap-2 text-left"
              onClick={() => setQuoteEditorOpen((v) => !v)}
            >
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  응원 문구
                </span>
                <span className="mt-0.5 block text-[11.5px] font-normal text-[#8B95A1]">
                  {customQuoteTones > 0
                    ? `직접 설정 ${customQuoteTones}/${RECAP_TONES.length}구간 · 나머지는 기본 문구`
                    : "기본 문구가 구간별로 랜덤으로 나와요"}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-[#1F9D6A]">
                {quoteEditorOpen ? "접기" : "편집"}
                <ChevronDown
                  className={cn(
                    "size-4 text-[#B0B8C1] transition-transform duration-200",
                    quoteEditorOpen ? "rotate-180" : "",
                  )}
                />
              </span>
            </button>
            {quoteEditorOpen ? (
              <div className="mt-3 space-y-3 border-t border-[#F2F4F6] pt-3 dark:border-[#2A303C]">
                {RECAP_TONES.map((tone) => {
                  const meta = CHEER_TONE_META[tone];
                  const lines = quoteDrafts[tone];
                  const isDefault =
                    !cheerQuoteLinesDifferFromDefault(tone, lines.map(cleanCheerQuoteDraft).filter(Boolean));
                  return (
                    <div key={tone} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 text-[12px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                          {meta.label}{" "}
                          <span className="font-normal text-[#8B95A1]">· {meta.range}</span>
                        </p>
                        <button
                          type="button"
                          className="shrink-0 text-[11px] font-medium text-[#8B95A1]"
                          onClick={() => resetCheerTone(tone)}
                        >
                          기본값
                        </button>
                      </div>
                      {lines.map((line, index) => (
                        <div key={`${tone}-${index}`} className="flex min-w-0 items-center gap-1.5">
                          <Input
                            value={line}
                            maxLength={CHEER_QUOTE_MAX_LENGTH}
                            aria-label={`${meta.label} 응원 문구 ${index + 1}`}
                            onChange={(e) => updateQuoteLine(tone, index, e.target.value)}
                            className="h-9 min-w-0 flex-1 rounded-lg text-[12px]"
                          />
                          <button
                            type="button"
                            aria-label={`${meta.label} 문구 삭제`}
                            className="grid size-8 shrink-0 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#FFF1F1] hover:text-[#F04452]"
                            onClick={() => removeQuoteLine(tone, index)}
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        disabled={lines.length >= CHEER_QUOTES_MAX_PER_TONE}
                        className="text-[11.5px] font-medium text-[#1F9D6A] disabled:opacity-40"
                        onClick={() => addQuoteLine(tone)}
                      >
                        + 문구 추가{isDefault ? "" : " (수정 중)"}
                      </button>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-2 border-t border-[#F2F4F6] pt-2.5 dark:border-[#2A303C]">
                  <button
                    type="button"
                    className="shrink-0 text-[11.5px] font-medium text-[#8B95A1]"
                    onClick={resetAllCheerTones}
                  >
                    전체 기본값
                  </button>
                  <Button
                    type="button"
                    className="h-9 rounded-xl bg-[#2DB87E] px-3.5 text-[12px] text-white hover:bg-[#24A06D]"
                    onClick={saveCheerQuotes}
                  >
                    문구 저장
                  </Button>
                </div>
                <p className="text-[11px] leading-4 text-[#8B95A1]">
                  빈 줄은 저장되지 않아요. 한 구간을 다 지우면 그 구간은 기본 문구로 돌아갑니다.
                </p>
              </div>
            ) : null}
          </div>

          <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={onLogout}>
            로그아웃
          </Button>
        </div>
      </AccordionSection>
    </div>
  );
}

function CardSheet({
  open,
  cardId,
  dash,
  hide,
  onClose,
  onAction,
  onDelete,
  onEdit,
  onAddTx,
}: {
  open: boolean;
  cardId: string | "new" | null;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
  onDelete: (id: string) => void;
  onEdit: (item: Transaction) => void;
  onAddTx: (cardId: string) => void;
}) {
  const card = (dash.cards ?? []).find((item) => item.id === cardId) ?? null;
  const spend = (dash.cardSpend ?? []).find((item) => item.cardId === cardId) ?? null;
  const items = dash.monthItems.filter((item) => item.cardId === cardId);
  const [name, setName] = useState("");
  const [limit, setLimit] = useState("");
  const [perf, setPerf] = useState("");
  const [benefit, setBenefit] = useState("");
  const [billingDay, setBillingDay] = useState("");
  const [statement, setStatement] = useState("");
  const [includeExpectedBill, setIncludeExpectedBill] = useState(false);
  const [paybackAmount, setPaybackAmount] = useState("");
  const [paybackMonth, setPaybackMonth] = useState("");
  const [paybackMemo, setPaybackMemo] = useState("");
  const cardPaybacks = (dash.cardPaybacks ?? []).filter(
    (item) => item.cardId === cardId,
  );
  const paybackParsed = parseWonInput(paybackAmount) ?? 0;

  useEffect(() => {
    if (!open) return;
    const current = (dash.cards ?? []).find((item) => item.id === cardId) ?? null;
    setName(current?.name ?? "");
    setLimit(toManWonInput(current?.monthLimit || 0));
    setPerf(toManWonInput(current?.performanceTarget || 0));
    setBenefit(current?.benefit ?? "");
    setBillingDay(current?.billingDay ? String(current.billingDay) : "");
    setStatement(formatWonInput(String(current?.statementAmount || "")));
    setIncludeExpectedBill(current?.includeExpectedBill ?? false);
    setPaybackAmount("");
    setPaybackMemo("");
    setPaybackMonth(nextBillingMonthKey(dash.today, current?.billingDay ?? 0));
    // Reset when the sheet opens for a card, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cardId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={card ? card.name : "카드 추가"}>
      <ModalShell title={card ? card.name : "카드 추가"} onClose={onClose}>
        {spend ? (
          <>
            <div className="rounded-3xl bg-[#F7F8FA] px-4 py-4 dark:bg-[#1C212B]">
              <div className="grid grid-cols-3 gap-1.5">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-normal text-[#8B95A1]">
                    실제 사용
                  </p>
                  <p className="mt-1 truncate text-[19px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                    {money(spend.spent, hide)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-normal text-[#8B95A1]">선결제</p>
                  <p
                    className={cn(
                      "mt-1 truncate text-[19px] leading-none font-semibold tracking-tight tabular-nums",
                      spend.prepaidThisMonth > 0
                        ? "text-[#191F28] dark:text-[#F2F4F6]"
                        : "text-[#B0B8C1] dark:text-[#6B7684]",
                    )}
                  >
                    {money(spend.prepaidThisMonth, hide)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-normal text-[#8B95A1]">
                    결제일 납부액
                  </p>
                  <p className="mt-1 truncate text-[19px] leading-none font-semibold tracking-tight tabular-nums text-[#1F9D6A]">
                    {money(spend.nextMonthExpected, hide)}
                  </p>
                </div>
              </div>
              {spend.paybackDeduction > 0 ? (
                <p className="mt-2 text-[12px] font-medium tabular-nums text-[#1F9D6A]">
                  모두의카드 페이백 차감 −{money(spend.paybackDeduction, hide)}
                </p>
              ) : null}
              {spend.expectedIncluded > 0 ? (
                <p className="mt-1.5 text-[11.5px] font-normal text-[#8B95A1]">
                  결제 예정액 {money(spend.expectedIncluded, hide)} 포함
                </p>
              ) : null}
              {spend.billingDay > 0 ? (
                <p className="mt-2 text-[13px] font-medium tabular-nums text-[#3D7EA6]">
                  {spend.billingDay}일 결제 {money(spend.dueAmount, hide)}
                  {spend.dueManual ? " · 직접 입력" : " · 지난달 사용"}
                  {spend.prepaidDeduction > 0
                    ? ` · 선결제 ${money(spend.prepaidDeduction, hide)} 차감`
                    : ""}
                  {spend.paybackDeduction > 0
                    ? ` · 페이백 ${money(spend.paybackDeduction, hide)} 차감`
                    : ""}
                </p>
              ) : null}
              {spend.performanceTarget > 0 ? (
                <p
                  className={cn(
                    "mt-1.5 text-[13px] font-medium",
                    spend.performanceMet ? "tone-text-ok" : "tone-text-warn",
                  )}
                >
                  {spend.performanceMet
                    ? "실적 충족"
                    : `실적 ${compactMoney(spend.performanceRemaining, hide)} 남음 · ${spend.performanceDaysLeft}일 · 하루 ${compactMoney(spend.performanceDailyNeed, hide)}`}
                </p>
              ) : null}
              {spend.monthLimit > 0 ? (
                <div className="mt-2.5">
                  <ProgressBar
                    value={spend.spent}
                    max={spend.monthLimit}
                    tone={spend.status === "over" ? "over" : spend.status === "warn" ? "warn" : "green"}
                  />
                </div>
              ) : null}
            </div>
            <Card className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
                  <CreditCard className="size-4 shrink-0 text-[#1F9D6A]" />
                  <span className="truncate">모두의카드 페이백</span>
                </p>
                <span className="shrink-0 truncate text-[11px] font-normal text-[#8B95A1]">
                  대상 카드 · {card?.name ?? spend.name}
                </span>
              </div>
              <p className="text-[11px] leading-4 text-[#8B95A1]">
                후불교통카드 이용대금에서 환급받는 금액을 기록하면 그 정산 월의
                결제일 납부액에서 차감돼요. 생활비·소비 통계에는 더하지 않아요.
              </p>
              {cardPaybacks.length > 0 ? (
                <ul className="space-y-1">
                  {cardPaybacks.map((payback) => (
                    <li
                      key={payback.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 dark:bg-[#171A21]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                          {payback.memo || "모두의카드 페이백"} · {monthKeyLabel(payback.monthKey)}
                        </span>
                        <span className="block text-[10.5px] text-[#8B95A1]">
                          정산일 {formatKoreanDateShort(payback.date)}
                        </span>
                      </span>
                      <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[#1F9D6A]">
                        −{money(payback.amount, hide)}
                      </span>
                      <button
                        type="button"
                        aria-label="페이백 삭제"
                        className="shrink-0 text-[11px] font-medium text-[#8B95A1]"
                        onClick={() => onAction({ action: "delete_card_payback", id: payback.id })}
                      >
                        삭제
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <Field label="페이백 금액">
                  <WonInput
                    value={paybackAmount}
                    onChange={setPaybackAmount}
                    placeholder="예: 30,000"
                  />
                </Field>
                <Field label="정산 월">
                  <Input
                    type="month"
                    value={paybackMonth}
                    onChange={(e) => setPaybackMonth(e.target.value)}
                    min="2000-01"
                    max="2100-12"
                    className="min-w-0 max-w-full"
                  />
                </Field>
              </div>
              <Input
                value={paybackMemo}
                onChange={(e) => setPaybackMemo(e.target.value.slice(0, 80))}
                placeholder="메모 (예: 12월 교통비 페이백)"
                maxLength={80}
              />
              <Button
                type="button"
                disabled={paybackParsed <= 0 || !paybackMonth}
                className="h-10 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
                onClick={() => {
                  if (!cardId || cardId === "new" || paybackParsed <= 0) return;
                  onAction({
                    action: "add_card_payback",
                    cardId,
                    amount: paybackParsed,
                    monthKey: paybackMonth,
                    memo: paybackMemo.trim(),
                    date: dash.today,
                  });
                  setPaybackAmount("");
                  setPaybackMemo("");
                }}
              >
                페이백 추가
              </Button>
            </Card>
            <TxList
              items={items}
              hide={hide}
              onEdit={onEdit}
              emptyTitle="이 카드로 쓴 내역이 아직 없어요"
            />
            <Button
              type="button"
              className="h-11 w-full rounded-2xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
              onClick={() => onAddTx(spend.cardId)}
            >
              이 카드로 기록
            </Button>
          </>
        ) : null}
        <Field label="카드 이름">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 신한" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="이번 달 한도">
            <ManWonInput value={limit} onChange={setLimit} />
          </Field>
          <Field label="실적 기준">
            <ManWonInput value={perf} onChange={setPerf} />
          </Field>
        </div>
        <Field label="혜택">
          <div>
            <textarea
              value={benefit}
              onChange={(e) => setBenefit(e.target.value)}
              rows={3}
              maxLength={CARD_BENEFIT_MAX_LENGTH}
              placeholder="예: 멤버십 50% (네이버플러스·쿠팡와우) / 간편결제 10% (카카오·네이버)"
              className="min-h-[84px] w-full resize-none rounded-2xl border border-transparent bg-[#F7F8FA] px-3.5 py-2.5 text-[14px] leading-5 font-medium tracking-tight text-[#191F28] transition-[border-color,background-color] outline-none placeholder:font-normal placeholder:text-[#B0B8C1] focus-visible:border-[#2DB87E] focus-visible:bg-white focus-visible:ring-3 focus-visible:ring-[#2DB87E]/15 dark:bg-[#1C212B] dark:text-[#F2F4F6] dark:placeholder:text-[#6B7684] dark:focus-visible:border-[#3DBE86] dark:focus-visible:ring-[#3DBE86]/20"
            />
            <p className="mt-1 text-right text-[10.5px] text-[#8B95A1] tabular-nums">
              {benefit.length}/{CARD_BENEFIT_MAX_LENGTH}
            </p>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="결제일">
            <Input
              value={billingDay}
              onChange={(e) => setBillingDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              placeholder="예: 25"
              inputMode="numeric"
            />
          </Field>
          <Field label="결제 예정액">
            <WonInput value={statement} onChange={setStatement} placeholder="비우면 지난달" />
          </Field>
        </div>
        <div className="rounded-2xl bg-[#F7F8FA] px-4 py-3 dark:bg-[#1C212B]">
          <ToggleSwitch
            label="결제 예정액을 이번 달 사용·실적에 포함"
            checked={includeExpectedBill}
            onChange={setIncludeExpectedBill}
          />
        </div>
        <Button
          type="button"
          className="h-11 w-full rounded-2xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            onAction(
              card
                ? {
                    action: "update_card",
                    id: card.id,
                    name,
                    monthLimit: parseManWonInput(limit) ?? 0,
                    performanceTarget: parseManWonInput(perf) ?? 0,
                    benefit,
                    billingDay: Number(billingDay) || 0,
                    statementAmount: parseWonInput(statement) ?? 0,
                    includeExpectedBill,
                  }
                : {
                    action: "add_card",
                    name,
                    monthLimit: parseManWonInput(limit) ?? 0,
                    performanceTarget: parseManWonInput(perf) ?? 0,
                    benefit,
                    billingDay: Number(billingDay) || 0,
                    statementAmount: parseWonInput(statement) ?? 0,
                    includeExpectedBill,
                  },
            );
            onClose();
          }}
        >
          저장
        </Button>
        {card ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-2xl text-[#F04452]"
            onClick={() => {
              onAction({ action: "delete_card", id: card.id });
              onClose();
            }}
          >
            삭제
          </Button>
        ) : null}
      </ModalShell>
    </AnimatedModal>
  );
}

function GoalSheet({
  open,
  goalId,
  dash,
  hide,
  onClose,
  onAction,
}: {
  open: boolean;
  goalId: string | "new" | null;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
}) {
  const goal = (dash.savingsGoals ?? []).find((item) => item.id === goalId) ?? null;
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    if (!open) return;
    const current = (dash.savingsGoals ?? []).find((item) => item.id === goalId) ?? null;
    setName(current?.name ?? "");
    setTarget(toManWonInput(current?.targetAmount || 0));
    setSaved(toManWonInput(current?.savedAmount || 0));
    // Reset when the sheet opens for a goal, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, goalId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={goal ? goal.name : "저축 목표"}>
      <ModalShell title={goal ? goal.name : "저축 목표 추가"} onClose={onClose}>
        {goal ? (
          <p className="text-[12px] text-[#8B95A1]">
            {money(goal.savedAmount, hide)} / {money(goal.targetAmount, hide)} ·{" "}
            {formatRatio(goal.ratio)}
          </p>
        ) : null}
        <Field label="목표 이름">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 여행 자금" />
        </Field>
        <Field label="목표 금액">
          <ManWonInput value={target} onChange={setTarget} />
        </Field>
        <Field label="지금까지 모은 금액">
          <ManWonInput value={saved} onChange={setSaved} />
        </Field>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            onAction(
              goal
                ? {
                    action: "update_savings_goal",
                    id: goal.id,
                    name,
                    targetAmount: parseManWonInput(target) ?? 0,
                    savedAmount: parseManWonInput(saved) ?? 0,
                  }
                : {
                    action: "add_savings_goal",
                    name,
                    targetAmount: parseManWonInput(target) ?? 0,
                    savedAmount: parseManWonInput(saved) ?? 0,
                  },
            );
            onClose();
          }}
        >
          저장
        </Button>
        {goal ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-xl text-[#F04452]"
            onClick={() => {
              onAction({ action: "delete_savings_goal", id: goal.id });
              onClose();
            }}
          >
            삭제
          </Button>
        ) : null}
      </ModalShell>
    </AnimatedModal>
  );
}

function MoneySheet({
  open,
  dash,
  hide,
  onClose,
  onSave,
  onRecordSalary,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => void;
  onRecordSalary: () => void;
}) {
  const [salary, setSalary] = useState("");
  const [savings, setSavings] = useState("");
  const [existing, setExisting] = useState("");
  const [existingNote, setExistingNote] = useState("");
  const [investName, setInvestName] = useState("");
  const [invest, setInvest] = useState("");
  const [emergency, setEmergency] = useState("");
  const [payday, setPayday] = useState("");
  const [foodMonth, setFoodMonth] = useState("");
  const [emergencyMonths, setEmergencyMonths] = useState("");
  const [emergencySaved, setEmergencySaved] = useState("");

  useEffect(() => {
    if (!open) return;
    setSalary(toManWonInput(dash.settings.salaryAmount || 0));
    setSavings(toManWonInput(dash.settings.savingsAmount || 0));
    setExisting(toManWonInput(dash.settings.existingSavingsAmount || 0));
    setExistingNote(dash.settings.existingSavingsNote);
    setInvestName(dash.settings.investName);
    setInvest(toManWonInput(dash.settings.investAmount || 0));
    setEmergency(toManWonInput(dash.settings.emergencyAmount || 0));
    setPayday(String(dash.settings.payday));
    setFoodMonth(toManWonInput(dash.settings.foodMonthLimit || 0));
    setEmergencyMonths(String(dash.settings.emergencyMonths));
    setEmergencySaved(toManWonInput(dash.settings.emergencySaved || 0));
    // Reset when the sheet opens, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="월급 배분">
      <ModalShell title="월급 배분" onClose={onClose}>
        <p className="text-[12px] text-[#8B95A1]">
          생활비 {money(dash.livingBudget, hide)} · 이번 달 남음 {money(dash.livingLeft, hide)}
        </p>
        <p className="text-[12px] text-[#8B95A1]">
          {dash.salaryReceived
            ? `이번 달 월급 ${money(dash.monthSalaryIncome, hide)} 들어옴`
            : `이번 달 월급은 아직 기록되지 않았습니다`}
          {` · 부수익 ${money(dash.monthSideIncome, hide)}`}
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => {
            onClose();
            onRecordSalary();
          }}
        >
          이번 달 월급 기록
        </Button>
        <Field label="월급">
          <ManWonInput value={salary} onChange={setSalary} />
        </Field>
        <Field label="매달 저축">
          <ManWonInput value={savings} onChange={setSavings} />
        </Field>
        <Field label="이미 빠지는 저축">
          <ManWonInput value={existing} onChange={setExisting} />
        </Field>
        <Field label="이미 빠지는 저축 이름">
          <Input value={existingNote} onChange={(e) => setExistingNote(e.target.value)} placeholder="예: 청년 적금" />
        </Field>
        <Field label="매달 투자 이름">
          <Input value={investName} onChange={(e) => setInvestName(e.target.value)} />
        </Field>
        <Field label="매달 투자 금액">
          <ManWonInput value={invest} onChange={setInvest} />
        </Field>
        <Field label="매달 비상금">
          <ManWonInput value={emergency} onChange={setEmergency} />
        </Field>
        <Field label="월급날">
          <Input value={payday} onChange={(e) => setPayday(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" />
        </Field>
        <Field label="식비 한 달 한도">
          <ManWonInput value={foodMonth} onChange={setFoodMonth} placeholder="비우면 주간 식비 한도 × 4" />
        </Field>
        <Field label="비상금 목표 개월">
          <Input
            value={emergencyMonths}
            onChange={(e) => setEmergencyMonths(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric"
          />
        </Field>
        <Field label="지금 모아 둔 비상금">
          <ManWonInput value={emergencySaved} onChange={setEmergencySaved} />
        </Field>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            onSave({
              salaryAmount: parseManWonInput(salary) ?? 0,
              savingsAmount: parseManWonInput(savings) ?? 0,
              existingSavingsAmount: parseManWonInput(existing) ?? 0,
              existingSavingsNote: existingNote,
              investName,
              investAmount: parseManWonInput(invest) ?? 0,
              emergencyAmount: parseManWonInput(emergency) ?? 0,
              payday: Number(payday) || 10,
              foodMonthLimit: parseManWonInput(foodMonth) ?? 0,
              emergencyMonths: Number(emergencyMonths) || 3,
              emergencySaved: parseManWonInput(emergencySaved) ?? 0,
            });
            onClose();
          }}
        >
          저장
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

function CategorySheet({
  open,
  categoryId,
  dash,
  onClose,
  onAction,
}: {
  open: boolean;
  categoryId: string | "new" | "new-income" | null;
  dash: Dashboard;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
}) {
  const isNew = categoryId === "new" || categoryId === "new-income";
  const category = !isNew && categoryId
    ? (dash.categories.find((item) => item.id === categoryId) ?? null)
    : null;
  const isIncome = category ? category.kind === "income" : categoryId === "new-income";
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(CATEGORY_COLOR_PALETTE[0].color);
  const [limit, setLimit] = useState("");
  const [bucket, setBucket] = useState<FoodBucket | "">("");

  useEffect(() => {
    if (!open) return;
    const current =
      categoryId && categoryId !== "new" && categoryId !== "new-income"
        ? (dash.categories.find((item) => item.id === categoryId) ?? null)
        : null;
    const nextIsIncome =
      current?.kind === "income" || categoryId === "new-income";
    setName(current?.name ?? "");
    setColor(
      current?.color ??
        (nextIsIncome ? CATEGORY_COLOR_PALETTE[4].color : CATEGORY_COLOR_PALETTE[0].color),
    );
    setLimit(toManWonInput(current?.weeklyLimit || 0));
    setBucket(current?.foodBucket ?? "");
    // Reset when the sheet opens for a category, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, categoryId]);

  const selectedPalette = nearestPaletteColor(color);
  const previewTone = categoryTone(color);

  return (
    <AnimatedModal
      open={open}
      onClose={onClose}
      ariaLabel={category ? `${category.name} 편집` : "항목 추가"}
    >
      <ModalShell
        title={category ? category.name : "항목 추가"}
        subtitle={isIncome ? "수입 카테고리" : "지출 카테고리"}
        onClose={onClose}
      >
        <Field label="이름">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isIncome ? "예: 상여금" : "예: 간식"}
            maxLength={20}
            aria-label="항목 이름"
          />
        </Field>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">색상</p>
            <span
              className="max-w-[55%] truncate rounded-full px-3 py-1 text-[12px] font-medium"
              style={{ background: previewTone.bg, color: previewTone.fg }}
            >
              {name.trim() || (isIncome ? "수입 항목" : "지출 항목")}
            </span>
          </div>
          <div
            className="grid grid-cols-5 gap-2"
            role="group"
            aria-label="카테고리 색상 선택"
          >
            {CATEGORY_COLOR_PALETTE.map((option) => {
              const selected =
                selectedPalette.toLowerCase() === option.color.toLowerCase();
              const tone = categoryTone(option.color);
              return (
                <button
                  key={option.color}
                  type="button"
                  aria-label={`${option.label} 색상`}
                  aria-pressed={selected}
                  title={option.label}
                  className={cn(
                    "grid h-10 place-items-center rounded-2xl transition-transform active:scale-95",
                    selected
                      ? "ring-2 ring-[#191F28] ring-offset-2 dark:ring-[#F2F4F6] dark:ring-offset-[#171A21]"
                      : "ring-1 ring-black/[0.06] dark:ring-white/[0.08]",
                  )}
                  style={{ background: tone.bg, color: tone.fg }}
                  onClick={() => setColor(option.color)}
                >
                  {selected ? <Check className="size-4" strokeWidth={3} /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {!isIncome ? (
          <>
            <Field label="주간 한도">
              <ManWonInput value={limit} onChange={setLimit} />
            </Field>
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">식비 구분</p>
              <div className="grid grid-cols-3 gap-1">
                {BUCKET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id || "none"}
                    type="button"
                    onClick={() => setBucket(opt.id)}
                    className={cn(
                      "rounded-xl py-2 text-[12px] font-medium",
                      bucket === opt.id
                        ? "bg-[#2DB87E] text-white"
                        : "bg-[#F4F5F7] text-[#4E5968] dark:bg-[#1C212B]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : null}

        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            const common = { name, color };
            onAction(
              category
                ? {
                    action: "update_category",
                    id: category.id,
                    ...common,
                    ...(category.kind === "expense"
                      ? {
                          weeklyLimit: parseManWonInput(limit) ?? 0,
                          foodBucket: bucket || null,
                        }
                      : {}),
                  }
                : {
                    action: "add_category",
                    kind: isIncome ? "income" : "expense",
                    ...common,
                    ...(isIncome
                      ? {}
                      : {
                          weeklyLimit: parseManWonInput(limit) ?? 0,
                          foodBucket: bucket || null,
                        }),
                  },
            );
            onClose();
          }}
        >
          저장
        </Button>
        {category ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-xl text-[#F04452]"
            onClick={() => {
              onAction({ action: "delete_category", id: category.id });
              onClose();
            }}
          >
            삭제
          </Button>
        ) : null}
      </ModalShell>
    </AnimatedModal>
  );
}

function BillsSheet({
  open,
  dash,
  hide,
  onClose,
  onAction,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
}) {
  const [fixedName, setFixedName] = useState("");
  const [fixedAmount, setFixedAmount] = useState("");
  const [fixedDay, setFixedDay] = useState("1");
  const [subName, setSubName] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [subDay, setSubDay] = useState("1");

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="고정비와 구독">
      <ModalShell title="고정비와 구독" onClose={onClose}>
        <p className="text-[13px] font-semibold">고정비</p>
        {dash.fixedCosts.map((item) => (
          <div key={item.id} className="flex items-center justify-between text-[13px]">
            <span>
              {item.name} · {money(item.amount, hide)}
            </span>
            <button
              type="button"
              className="text-[12px] text-[#F04452]"
              onClick={() => onAction({ action: "delete_fixed_cost", id: item.id })}
            >
              삭제
            </button>
          </div>
        ))}
        <Field label="고정비 이름">
          <Input value={fixedName} onChange={(e) => setFixedName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="금액">
            <WonInput value={fixedAmount} onChange={setFixedAmount} />
          </Field>
          <Field label="결제일">
            <Input
              value={fixedDay}
              onChange={(e) => setFixedDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              inputMode="numeric"
            />
          </Field>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => {
            onAction({
              action: "add_fixed_cost",
              name: fixedName,
              amount: parseWonInput(fixedAmount) ?? 0,
              billingDay: Number(fixedDay) || 1,
            });
            setFixedName("");
            setFixedAmount("");
          }}
        >
          고정비 추가
        </Button>
        <p className="pt-2 text-[13px] font-semibold">구독</p>
        {dash.subscriptions.map((item) => (
          <div key={item.id} className="flex items-center justify-between text-[13px]">
            <span>
              {item.name} · {money(item.amount, hide)}
            </span>
            <button
              type="button"
              className="text-[12px] text-[#F04452]"
              onClick={() => onAction({ action: "delete_subscription", id: item.id })}
            >
              삭제
            </button>
          </div>
        ))}
        <Field label="구독 이름">
          <Input value={subName} onChange={(e) => setSubName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="금액">
            <WonInput value={subAmount} onChange={setSubAmount} />
          </Field>
          <Field label="결제일">
            <Input
              value={subDay}
              onChange={(e) => setSubDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              inputMode="numeric"
            />
          </Field>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => {
            onAction({
              action: "add_subscription",
              name: subName,
              amount: parseWonInput(subAmount) ?? 0,
              billingDay: Number(subDay) || 1,
              cycle: "monthly",
            });
            setSubName("");
            setSubAmount("");
          }}
        >
          구독 추가
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

function TxModal({
  open,
  dash,
  date,
  busy,
  initialCardId,
  initialIncomeName,
  editing,
  onClose,
  onSubmit,
  onDelete,
}: {
  open: boolean;
  dash: Dashboard;
  date: string;
  busy: boolean;
  initialCardId?: string | null;
  initialIncomeName?: string | null;
  editing?: Transaction | null;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
}) {
  const [type, setType] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [memo, setMemo] = useState("");
  const [item, setItem] = useState("");
  const [reward, setReward] = useState(false);
  const [excluded, setExcluded] = useState(false);
  const [resellBuy, setResellBuy] = useState(false);
  const [cardId, setCardId] = useState("");
  const [installmentMonths, setInstallmentMonths] = useState(1);
  const [txDate, setTxDate] = useState(date);
  const [moreOpen, setMoreOpen] = useState(false);
  const baseCats =
    type === "expense"
      ? selectableExpenseCategories(dash.categories)
      : dash.categories.filter((c) => c.kind === "income");
  // 기존에 쿠팡(숨김 항목)으로 저장된 거래를 수정할 때는 현재 항목이 보이도록 유지한다.
  const cats =
    editing &&
    editing.type === type &&
    !baseCats.some((c) => c.id === editing.categoryId)
      ? [
          ...dash.categories.filter((c) => c.id === editing.categoryId),
          ...baseCats,
        ]
      : baseCats;
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const parsedAmount = parseWonInput(amount) ?? 0;
  const candidates = useMemo(
    () => buildMerchantCandidates(dash.recentItems ?? dash.monthItems ?? []),
    [dash.recentItems, dash.monthItems],
  );

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setAmount(formatWonInput(String(editing.amount)));
      setMemo(editing.memo);
      setItem(editing.item ?? "");
      setReward(editing.isReward);
      setExcluded(editing.excludedFromBudget);
      setCategoryId(editing.categoryId);
      setCardId(editing.cardId ?? "");
      setInstallmentMonths(editing.installmentMonths);
      setTxDate(editing.date);
      setResellBuy(false);
      setMoreOpen(true);
      return;
    }
    const income = Boolean(initialIncomeName);
    setMoreOpen(income || Boolean(initialCardId));
    setType(income ? "income" : "expense");
    setAmount(
      income && initialIncomeName === SALARY_CATEGORY_NAME
        ? formatWonInput(String(dash.settings.salaryAmount || ""))
        : "",
    );
    setMemo("");
    setItem("");
    setReward(false);
    setExcluded(false);
    setResellBuy(false);
    setInstallmentMonths(1);
    setTxDate(date);
    const first = income
      ? dash.categories.find(
          (c) =>
            c.kind === "income" &&
            (!initialIncomeName || c.name === initialIncomeName),
        )
      : selectableExpenseCategories(dash.categories)[0];
    setCategoryId(
      first?.id ??
        dash.categories.find((c) => c.kind === (income ? "income" : "expense"))?.id ??
        "",
    );
    const cards = dash.cards ?? [];
    if (initialCardId && cards.some((c) => c.active && c.id === initialCardId)) {
      setCardId(initialCardId);
    } else {
      const last = window.localStorage.getItem(LAST_CARD_KEY) ?? "";
      const stillActive = cards.some((c) => c.active && c.id === last);
      setCardId(stillActive ? last : (cards.find((c) => c.active)?.id ?? ""));
    }
    // Reset only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCardId, initialIncomeName, editing]);

  function switchType(next: "expense" | "income") {
    if (next === type) return;
    setType(next);
    const first =
      next === "expense"
        ? selectableExpenseCategories(dash.categories)[0]
        : dash.categories.find((c) => c.kind === "income");
    setCategoryId(first?.id ?? "");
    if (next === "income") {
      setInstallmentMonths(1);
      setReward(false);
      setResellBuy(false);
    }
  }

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={editing ? "기록 수정" : "기록 추가"}>
      <ModalShell title={editing ? "기록 수정" : "기록 추가"} onClose={onClose}>
        <div className="grid min-w-0 max-w-full grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
          {(
            [
              { id: "expense" as const, label: "지출" },
              { id: "income" as const, label: "수입 (+)" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => switchType(item.id)}
              className={cn(
                "rounded-xl py-2 text-[13px] font-medium transition-colors",
                type === item.id
                  ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                  : item.id === "income"
                    ? "tone-text-ok"
                    : "text-[#8B95A1]",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        {moreOpen ? (
          <Input
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            aria-label="날짜"
            className="min-w-0 max-w-full"
          />
        ) : null}
        <WonInput value={amount} onChange={setAmount} placeholder="금액" />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        {type === "expense" && !editing ? (
          <div className="min-w-0 max-w-full rounded-2xl bg-[#F7F8FA] px-4 py-3 dark:bg-[#1C212B]">
            <ToggleSwitch
              label="리셀 매입"
              checked={resellBuy}
              onChange={setResellBuy}
            />
            <p className="mt-2 text-[11px] leading-4 text-[#8B95A1]">
              생활비·예산에서는 빼고 카드 사용·실적에는 넣어요. 판매하면 순수익만 정산해요.
            </p>
          </div>
        ) : null}
        {!(type === "expense" && resellBuy && !editing) ? (
        <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                categoryId === c.id
                  ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                  : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
              )}
            >
              <CategoryBadge name={c.name} color={c.color} small />
              {c.name}
            </button>
          ))}
        </div>
        ) : null}
        <MerchantAutocompleteField
          label={type === "income" ? "출처 / 메모" : "사용처(결제처)"}
          value={memo}
          onChange={setMemo}
          candidates={candidates}
          placeholder={
            type === "income"
              ? "어디서 들어왔는지"
              : resellBuy && !editing
                ? "사용처 (선택)"
                : "예: 쿠팡, 바나프레소"
          }
        />
        <div className="min-w-0 max-w-full space-y-1.5">
          <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            {resellBuy && !editing ? "품목명" : "품목 (선택)"}
          </span>
          <Input
            value={item}
            onChange={(e) => setItem(e.target.value.slice(0, 80))}
            placeholder={
              resellBuy && !editing ? "예: 한정판 스니커즈" : "예: 닭가슴살"
            }
            maxLength={80}
            aria-label="품목"
          />
        </div>
        {moreOpen ? (
          <>
            {type === "expense" && activeCards.length > 0 ? (
              <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCardId("")}
                  className={cn(
                    "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                    cardId === ""
                      ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                      : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                  )}
                >
                  카드 없음
                </button>
                {activeCards.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setCardId(card.id)}
                    className={cn(
                      "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                      cardId === card.id
                        ? "text-white"
                        : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                    )}
                    style={cardId === card.id ? { background: card.color } : undefined}
                  >
                    {card.name}
                  </button>
                ))}
              </div>
            ) : null}
            {type === "expense" && !resellBuy ? (
              <>
                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                    할부
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {INSTALLMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.months}
                        type="button"
                        onClick={() => setInstallmentMonths(opt.months)}
                        className={cn(
                          "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                          installmentMonths === opt.months
                            ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                            : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {installmentMonths > 1 && parsedAmount > 0 ? (
                    <p className="mt-1.5 text-[11.5px] font-normal text-[#8B95A1] tabular-nums">
                      월 {formatWon(splitInstallment(parsedAmount, installmentMonths)[0] ?? 0)} · 총{" "}
                      {installmentMonths}회
                    </p>
                  ) : null}
                </div>
                <label className="flex items-center gap-2 px-1 text-[13px]">
                  <input
                    type="checkbox"
                    checked={reward}
                    onChange={(e) => setReward(e.target.checked)}
                  />
                  보상 소비
                </label>
              </>
            ) : null}
            {type === "expense" && resellBuy && !editing ? (
              <p className="px-1 text-[11.5px] text-[#8B95A1]">
                리셀 매입은 생활비·예산에서 자동 제외되고, 판매 정산 때 순수익만 부업 수입으로 잡혀요.
              </p>
            ) : (
              <label className="flex items-start gap-2 px-1 text-[13px]">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={excluded}
                  onChange={(e) => setExcluded(e.target.checked)}
                />
                <span>
                  통계/예산에서 제외 (정산·환급 등)
                  <span className="block text-[11px] leading-4 text-[#8B95A1]">
                    목록에는 남지만 합계·예산·카드 소비 계산에서 빠져요.
                  </span>
                </span>
              </label>
            )}
          </>
        ) : (
          <button
            type="button"
            className="px-1 text-left text-[12px] font-medium text-[#8B95A1]"
            onClick={() => setMoreOpen(true)}
          >
            날짜, 카드, 할부, 정산 제외 더보기
          </button>
        )}
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-2xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            if (type === "expense") {
              window.localStorage.setItem(LAST_CARD_KEY, cardId);
            }
            const isResell = type === "expense" && resellBuy && !editing;
            void onSubmit(
              isResell
                ? {
                    action: "add_resell_buy",
                    date: txDate,
                    title: item.trim() || memo.trim() || "리셀 매입",
                    costAmount: parsedAmount,
                    categoryId,
                    cardId,
                  }
                : {
                    date: txDate,
                    type,
                    amount: parsedAmount,
                    categoryId,
                    cardId: type === "expense" ? cardId : "",
                    memo,
                    item,
                    isReward: type === "expense" && reward,
                    excludedFromBudget: excluded,
                    installmentMonths: type === "expense" ? installmentMonths : 1,
                  },
            );
          }}
        >
          저장
        </Button>
        {editing && onDelete ? (
          <button
            type="button"
            className="w-full text-center text-[13px] font-medium text-[#F04452]"
            onClick={onDelete}
          >
            삭제
          </button>
        ) : null}
      </ModalShell>
    </AnimatedModal>
  );
}

function BuyModal({
  open,
  dash,
  hide,
  onClose,
  onBought,
  onResist,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onBought: () => void;
  onResist: (amount: number, memo: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const expenseCats = selectableExpenseCategories(dash.categories);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setCategoryId(expenseCats[0]?.id ?? "");
    // Reset only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const parsed = parseWonInput(amount) ?? 0;
  const spend = dash.categorySpend.find((c) => c.categoryId === categoryId);
  const remainingAfter =
    spend && spend.weeklyLimit > 0 ? spend.weeklyLimit - spend.spent - parsed : null;

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="살까 말까">
      <ModalShell title="이거 살까?" onClose={onClose}>
        <p className="text-[13px] text-[#8B95A1]">
          금액을 넣으면 이번 주 한도가 얼마나 줄어드는지 보여 줍니다.
        </p>
        <WonInput value={amount} onChange={setAmount} placeholder="금액" />
        <select
          className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          {expenseCats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {spend && parsed > 0 ? (
          <Card>
            <p className="text-[13px]">
              지금 남은 한도 {money(Math.max(0, spend.remaining), hide)}
            </p>
            <p
              className={cn(
                "mt-1 text-[16px] font-semibold",
                remainingAfter != null && remainingAfter < 0
                  ? "tone-text-over"
                  : "tone-text-ok",
              )}
            >
              사고 나면{" "}
              {remainingAfter == null
                ? "한도 없음"
                : money(remainingAfter, hide)}
            </p>
          </Card>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl"
            onClick={() => void onResist(parsed || 0, "참음")}
            disabled={!parsed}
          >
            참았다
          </Button>
          <Button
            type="button"
            className="h-11 rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
            onClick={onBought}
          >
            그래도 산다
          </Button>
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

function ResistModal({
  open,
  dash,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  dash: Dashboard;
  busy: boolean;
  onClose: () => void;
  onSubmit: (amount: number, memo: string, target: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [target, setTarget] = useState("none");
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAmount("");
    setMemo("");
    setTarget("none");
  }, [open]);
  const jars = dash.savingsJars ?? [];
  const debtActive = dash.debt.initialAmount > 0 && dash.debt.remainingAmount > 0;
  const options: Array<{ id: string; label: string; hint?: string }> = [
    ...(debtActive
      ? [{ id: "debt", label: "빚 갚기", hint: "남은 빚에서 바로 차감" }]
      : []),
    ...jars.map((jar) => ({ id: jar.id, label: jar.name, hint: "저금통에 바로 적립" })),
    { id: "none", label: "적립 안 함", hint: "참은 기록만 남기기" },
  ];
  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="참은 기록">
      <ModalShell title="참은 소비" onClose={onClose}>
        <WonInput value={amount} onChange={setAmount} placeholder="참은 금액" />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모" />
        <div>
          <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            어디에 적립할까?
          </p>
          <div className="space-y-1.5">
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTarget(opt.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors",
                  target === opt.id
                    ? "border-[#2DB87E] bg-[#E5F6EE]"
                    : "border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#1C212B]",
                )}
              >
                <span className="block text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                  {opt.label}
                </span>
                {opt.hint ? (
                  <span className="shrink-0 text-[10.5px] font-normal text-[#8B95A1]">
                    {opt.hint}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => void onSubmit(parseWonInput(amount) ?? 0, memo, target)}
        >
          기록
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

function PinkCelebrationModal({
  pink,
  dash,
  onClose,
}: {
  pink: PinkCelebrationState | null;
  dash: Dashboard;
  onClose: () => void;
}) {
  const photo = dash.cheerPhotos?.[0] ?? null;
  return (
    <AnimatedModal open={pink != null} onClose={onClose} ariaLabel="원필이 칭찬 카드" fixed>
      {pink ? (
        <div className="flex min-h-0 flex-col">
          <div className="flex shrink-0 items-center justify-between px-5 pt-5 pb-2">
            <p className="text-[15px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
              원필이의 한마디
            </p>
            <button
              type="button"
              aria-label="닫기"
              className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
              onClick={onClose}
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            <div className="rounded-[22px] bg-gradient-to-br from-[#FFF5F7] via-[#FFF0F5] to-[#FFEBF3] px-4 py-4 ring-1 ring-[#FFD6E4]/80 dark:from-[#2A1A22] dark:via-[#261820] dark:to-[#22141C] dark:ring-[#5C3048]/50">
              <div className="flex items-center gap-3">
                <div className="aspect-square w-[84px] shrink-0 overflow-hidden rounded-2xl bg-white/70 dark:bg-[#1A1216]/80">
                  {photo ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={photo.dataUrl}
                      alt="응원 사진"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="grid size-full place-items-center">
                      <Heart className="size-7 fill-[#FF8BC4] text-[#FF8BC4]" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-[11.5px] font-medium text-[#E91E8C] dark:text-[#FF8BC4]">
                    <Sparkles className="size-3" />
                    원필이 한마디
                  </p>
                  <p className="mt-1 text-[18px] leading-tight font-semibold tracking-tight text-[#191F28] dark:text-[#FCE7F0]">
                    {pink.title}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[15px] leading-snug font-semibold text-[#E91E8C] dark:text-[#FF8BC4]">
                {pink.message}
              </p>
              {pink.detail ? (
                <p className="mt-1.5 text-[12px] font-normal text-[#6B7684] dark:text-[#C9B2C0]">
                  {pink.detail}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              className="mt-3 h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
              onClick={onClose}
            >
              확인
            </Button>
          </div>
        </div>
      ) : null}
    </AnimatedModal>
  );
}

function RecapModal({
  open,
  dash,
  hide,
  onClose,
  onAction,
  onToast,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onToast: (message: string) => void;
}) {
  const [photoIndex, setPhotoIndex] = useState(0);
  // 임의의 시작 시드(대시보드를 받은 뒤에만 그려져 서버/하이드레이션 불일치 없음)
  const [quoteSeed] = useState(() => Math.floor(Math.random() * 100_000));
  const [quoteTick, setQuoteTick] = useState(0);
  const [pending, setPending] = useState(false);
  const photos = dash.cheerPhotos ?? [];
  const photo = photos.length > 0 ? (photos[photoIndex % photos.length] ?? null) : null;
  const summary = useMemo(() => summarizeDay(dash.todayItems), [dash.todayItems]);
  const hasAnyExpense = dash.todayItems.some((item) => item.type === "expense");
  // 통계 제외 지출만 있는 날은 0원(무지출) 티어가 아니라 그 지출을 기준으로 평가한다.
  const cheerAmount =
    dash.todayExpense > 0 ? dash.todayExpense : hasAnyExpense ? summary.excludedTotal : 0;
  const quotesKey = JSON.stringify(dash.settings.cheerQuotes ?? {});
  const cheer = useMemo(
    () =>
      cheerForSpend(cheerAmount, {
        quotes: dash.settings.cheerQuotes,
        seed: quoteSeed + quoteTick,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cheerAmount, quotesKey, quoteSeed, quoteTick],
  );
  const zeroDay = cheer.tone === "zero" && !hasAnyExpense;
  const closed = dash.todayRecap.closed;
  const closedClock = dash.todayRecap.closedAt
    ? formatClockKst(dash.todayRecap.closedAt)
    : "";

  async function markClosed() {
    if (pending) return;
    setPending(true);
    const next = await onAction({ action: "close_day" });
    setPending(false);
    if (next) {
      onToast("오늘 마감 완료");
      onClose();
    }
  }

  async function reopen() {
    if (pending) return;
    setPending(true);
    const next = await onAction({ action: "reopen_day" });
    setPending(false);
    if (next) onToast("마감을 해제했어요");
  }

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="오늘의 소비 리캡">
      <div className="flex min-h-0 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-5 pb-2">
          <div className="min-w-0">
            <p className="text-[17px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
              오늘의 소비
            </p>
            <p className="mt-0.5 text-[11.5px] font-normal text-[#8B95A1]">
              {formatKoreanDate(dash.today)}
            </p>
          </div>
          <button
            type="button"
            aria-label="닫기"
            className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
            onClick={onClose}
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          <div
            className={cn(
              "rounded-2xl bg-gradient-to-br from-[#FFF5F7] via-[#FFF0F5] to-[#FFEBF3] px-4 py-3.5 ring-1 ring-[#FFD6E4]/80",
              "dark:from-[#2A1A22] dark:via-[#261820] dark:to-[#22141C] dark:ring-[#5C3048]/50",
            )}
          >
            <div className="flex items-center gap-3">
              <div className="relative w-[112px] shrink-0 pb-3 pr-3">
                <div className="overflow-hidden rounded-2xl bg-white/70 dark:bg-[#1A1216]/80">
                  <div className="relative aspect-square">
                    {photo ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.dataUrl}
                          alt="응원 사진"
                          className="size-full rounded-2xl object-cover"
                        />
                      </>
                    ) : (
                      <div className="grid size-full place-items-center">
                        <Heart className="size-8 fill-[#FF8BC4] text-[#FF8BC4]" />
                      </div>
                    )}
                  </div>
                </div>
                {photos.length > 1 ? (
                  <button
                    type="button"
                    aria-label="다른 사진·문구"
                    title="다른 사진·문구 보기"
                    className="absolute right-0 bottom-0 z-10 grid size-7 place-items-center rounded-full bg-white text-[#8B95A1] shadow-[0_2px_8px_rgba(25,31,40,0.12)] ring-1 ring-black/[0.06] transition-colors hover:text-[#E91E8C] dark:bg-[#252B36] dark:text-[#A3AEB9] dark:ring-white/[0.08] dark:hover:text-[#FF8BC4]"
                    onClick={() => {
                      setPhotoIndex((index) => (index + 1) % photos.length);
                      setQuoteTick((t) => t + 1);
                    }}
                  >
                    <RefreshCw className="size-3.5" />
                  </button>
                ) : null}
              </div>
              <div className="min-w-0 flex-1 text-center">
                <p className="text-[13px] leading-snug font-semibold tracking-tight text-[#E91E8C] dark:text-[#FF8BC4]">
                  원필이의 오늘 소비 평가
                </p>
                {zeroDay ? (
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-[10.5px] font-medium text-[#E91E8C] ring-1 ring-[#FFD6E4] dark:bg-[#1A1216]/70 dark:text-[#FF8BC4] dark:ring-[#5C3048]/60">
                    <Sparkles className="size-3" />
                    무지출 데이 달성!
                  </span>
                ) : null}
                <p className="mt-1.5 text-[20px] leading-tight font-semibold tracking-tight text-[#191F28] dark:text-[#FCE7F0]">
                  {cheer.message}
                </p>
                <button
                  type="button"
                  aria-label="응원 문구 바꾸기"
                  className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 text-[10.5px] font-medium text-[#8B95A1] transition-colors hover:text-[#E91E8C] dark:bg-[#1A1216]/60 dark:text-[#A3AEB9]"
                  onClick={() => setQuoteTick((t) => t + 1)}
                >
                  <RefreshCw className="size-3" />
                  문구 바꾸기
                </button>
              </div>
            </div>
            <div className="mt-3">
              <div
                className="relative h-3 overflow-hidden rounded-full bg-white/90 shadow-inner dark:bg-[#1A1216]/80"
                aria-hidden
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FF9EC8] via-[#FF6BA9] to-[#F25C9B] transition-[width] duration-500 ease-out"
                  style={{ width: `${cheer.barPercent}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-3 rounded-[22px] bg-[#F7F8FA] p-4 dark:bg-[#1C212B]">
            <div className="flex items-baseline justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  오늘 총 지출
                </span>
                <span className="text-[22px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                  {money(dash.todayExpense, hide)}
                </span>
              </div>
              {summary.excludedCount > 0 ? (
                <p className="mt-1 text-right text-[11px] font-normal text-[#8B95A1]">
                  통계 제외 {summary.excludedCount}건 · {money(summary.excludedTotal, hide)}
                </p>
              ) : null}

            {summary.categories.length > 0 ? (
              <ul className="mt-3 space-y-1.5 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
                {summary.categories.map((cat) => (
                  <li
                    key={cat.categoryId}
                    className="flex items-center justify-between gap-2 text-[12.5px]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: cat.color }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                      {money(cat.amount, hide)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {summary.topExpense ? (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
                <span className="flex min-w-0 items-baseline gap-1 text-[12.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  <span className="shrink-0">가장 큰 지출</span>
                  <span className="min-w-0 truncate font-normal text-[#8B95A1]">
                    {txTitle(summary.topExpense)}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                  {money(summary.topExpense.amount, hide)}
                </span>
              </div>
            ) : null}

            {dash.budgetActive ? (
              <p className="mt-3 border-t border-dashed border-[#E5E8EB] pt-2.5 text-[12.5px] font-medium text-[#4E5968] dark:border-[#2A303C] dark:text-[#C5CDD6]">
                이번 주 남은 생활비{" "}
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    dash.weekLivingLeft < 0 ? "tone-text-over" : "tone-text-ok",
                  )}
                >
                  {dash.weekLivingLeft < 0
                    ? `${money(Math.abs(dash.weekLivingLeft), hide)} 초과`
                    : money(dash.weekLivingLeft, hide)}
                </span>
              </p>
            ) : null}
          </div>

          {closed ? (
            <div className="mt-3 space-y-2">
              <p className="text-center text-[11.5px] font-normal text-[#8B95A1]">
                오늘 마감 완료{closedClock ? ` · ${closedClock}` : ""}
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                className="h-11 w-full rounded-xl"
                onClick={() => void reopen()}
              >
                마감 해제
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              disabled={pending}
              className="mt-3 h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
              onClick={() => void markClosed()}
            >
              마감 완료
            </Button>
          )}
        </div>
      </div>
    </AnimatedModal>
  );
}
