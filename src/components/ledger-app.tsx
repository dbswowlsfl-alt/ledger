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
  Trophy,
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
  MAX_CHEER_PHOTO_DATA_URL_LENGTH,
  MAX_CHEER_PHOTOS,
  cheerForSpend,
  summarizeDay,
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
  SALARY_CATEGORY_NAME,
  SIDE_INCOME_CATEGORY_NAME,
  SPEND_LEVEL_LABEL,
  type BudgetPlan,
  type CardSpend,
  type CategorySpend,
  type Dashboard,
  type DebtSummary,
  type FoodBucket,
  type NetWorthPoint,
  type ResellItem,
  type ResistSummary,
  type SavingsGoal,
  type SavingsJar,
  type Transaction,
} from "@/lib/ledger-types";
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
  monthKeyLabel,
  paydayForMonth,
  todayKeyKst,
  weekdayIndex,
} from "@/lib/time";
import { cn } from "@/lib/utils";

type Tab = "today" | "calendar" | "stats" | "settings";
type PostResult = Dashboard & { createdId?: string };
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
  return `${nominal} (주말 보정 → ${dayNum}일 ${weekday})`;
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
  const res = await fetch("/api/ledger", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, date }),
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
  const [categorySheet, setCategorySheet] = useState<string | "new" | null>(null);
  const [billsOpen, setBillsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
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
        <div className="flex min-h-full flex-1 items-center justify-center bg-white dark:bg-[#0E1117]">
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
              ? "bg-white p-0 dark:bg-[#0E1117]"
              : "bg-[#F2F4F6] px-4 py-8 dark:bg-[#090B0F]",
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
            <span className="grid size-10 place-items-center rounded-full bg-[var(--ledger-accent-soft)] text-[12px] font-bold text-[var(--ledger-accent-text)]">
              ₩
            </span>
            <span className="text-left">
              <span className="block text-[14px] font-bold text-[#191F28]">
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
              "relative z-10 flex w-full flex-col overflow-hidden bg-white ledger-zoom dark:bg-[#0E1117]",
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
                    <p className="text-[26px] leading-none font-extrabold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
                      COTD
                    </p>
                    <p className="text-[12px] font-medium tracking-tight text-[#B0B8C1]">
                      Consumption of the Day
                    </p>
                  </div>
                  <div className="app-no-drag mt-2 flex items-center gap-1">
                    {tab === "today" ? (
                      <>
                        <button
                          type="button"
                          className="grid size-6 place-items-center rounded-full text-[#B0B8C1] hover:bg-[#F2F4F6]"
                          onClick={() => setViewDate(addDaysKey(viewDate, -1))}
                          aria-label="이전 날"
                        >
                          <ChevronLeft className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          className="truncate text-[13px] font-medium text-[#8B95A1]"
                          onClick={() => setViewDate(todayKeyKst())}
                          aria-label="오늘로 이동"
                        >
                          {formatKoreanDateShort(viewDate)}
                        </button>
                        <button
                          type="button"
                          className="grid size-6 place-items-center rounded-full text-[#B0B8C1] hover:bg-[#F2F4F6]"
                          onClick={() => setViewDate(addDaysKey(viewDate, 1))}
                          aria-label="다음 날"
                        >
                          <ChevronRight className="size-3.5" />
                        </button>
                      </>
                    ) : (
                      <p className="text-[15px] font-bold tracking-tight text-[#4E5968] dark:text-[#C5CDD6]">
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
                      className={alwaysOnTop ? "text-[var(--ledger-accent-text)]" : "text-[#B0B8C1]"}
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
                  onQuickAdd={(body) => run(() => postLedger(body, viewDate))}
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
                  onAddPhoto={async (dataUrl) => {
                    const next = await run(() =>
                      postLedger({ action: "add_cheer_photo", dataUrl }, viewDate),
                    );
                    if (next) showToast("응원 사진을 추가했어요");
                    return next;
                  }}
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
                  className="h-11 rounded-full bg-[var(--ledger-primary)] px-4 text-[var(--ledger-primary-fg)] shadow-md hover:bg-[var(--ledger-primary-press)]"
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

            {toast ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40 flex justify-center px-5">
                <div
                  role="status"
                  aria-live="polite"
                  className="ledger-toast pointer-events-auto flex max-w-full items-center gap-2.5 rounded-2xl bg-[#191F28] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_10px_30px_rgba(25,31,40,0.25)] dark:bg-[#F2F4F6] dark:text-[#111418]"
                >
                  <span className="truncate">{toast.message}</span>
                  {toast.undoId ? (
                    <button
                      type="button"
                      className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-bold text-[#22C55E] dark:bg-black/10 dark:text-[#15803D]"
                      onClick={() => void undoLast(toast.undoId ?? "")}
                    >
                      되돌리기
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <nav className="shrink-0 border-t border-[#E5E8EB]/80 bg-white/90 px-3 pt-1.5 pb-[calc(max(0.6rem,env(safe-area-inset-bottom))+0.75rem)] dark:border-[#27303D] dark:bg-[#0E1117]/90">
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
                        if (item.id === "stats" || item.id === "settings") {
                          setViewDate(todayKeyKst());
                        }
                      }}
                      className={cn(
                        "relative flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-semibold",
                        active ? "text-[var(--ledger-accent-text)]" : "text-[#8B95A1]",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute top-0 h-[2px] w-5 rounded-full transition-opacity",
                          active ? "bg-[var(--ledger-accent)] opacity-100" : "opacity-0",
                        )}
                      />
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

/**
 * 바탕에 바로 놓이는 납작한 섹션.
 * 흰 바탕 위에서 두꺼운 카드 박스·중첩 박스 대신 1px 헤어라인으로 구분한다.
 */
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
        "border-b border-[#E5E8EB] bg-transparent py-4 dark:border-[#1E2632]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** 섹션 사이 8px 회색 밴드 구분자 */
function SectionBand() {
  return (
    <div
      aria-hidden="true"
      className="ledger-band -mx-5 h-2 w-[calc(100%+2.5rem)] shrink-0"
    />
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
    <div className="flex min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-5 pb-3">
        <div className="min-w-0">
          <p className="truncate text-[16px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
            {title}
          </p>
          {subtitle ? (
            <p className="mt-0.5 text-[11.5px] font-medium text-[#8B95A1]">{subtitle}</p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="닫기"
          className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] dark:hover:bg-[#1B222D]"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
      {footer ? (
        <div className="shrink-0 border-t border-[#F2F4F6] px-5 py-3 dark:border-[#27303D]">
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
      <div className="flex flex-wrap gap-1.5">
        {PREPAID_SOURCE_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onChange(value === chip ? "" : chip)}
            className={cn(
              "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
              value === chip
                ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#111418]"
                : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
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
    "h-9 rounded-xl bg-white/10 px-2 text-[12px] font-semibold text-white whitespace-nowrap transition-colors enabled:hover:bg-white/20 enabled:active:bg-white/25 disabled:opacity-35 dark:bg-black/[0.06] dark:text-[#111418] dark:enabled:hover:bg-black/10";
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
        <span className="text-[12px] font-bold tabular-nums text-white dark:text-[#111418]">
          {count}건 선택
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="text-[12px] font-semibold text-white/60 dark:text-[#111418]/60"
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
          className="h-11 w-full rounded-2xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
            className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F9FA] px-4 py-3 text-left text-[14px] font-semibold text-[#4E5968] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1B222D] dark:text-[#C5CDD6]"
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
              className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F9FA] px-4 py-3 text-left text-[14px] font-bold text-[#191F28] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1B222D] dark:text-[#F2F4F6]"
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
          <span className="shrink-0 text-[14px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
            {title}
          </span>
          {summary ? (
            <span className="min-w-0 flex-1 truncate text-right text-[12px] font-medium text-[#8B95A1]">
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
      {open ? <div className="px-4 pb-3.5">{children}</div> : null}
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
    <div className={cn("flex items-center gap-2", className)}>
      <Input
        value={value}
        onChange={(e) => onChange(formatWonInput(e.target.value))}
        placeholder={placeholder}
        inputMode="numeric"
        className="min-w-0 flex-1"
      />
      <span className="shrink-0 text-[13px] font-semibold text-[#8B95A1] dark:text-[#8B95A1]">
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
      <span className="shrink-0 text-[13px] font-semibold text-[#8B95A1] dark:text-[#8B95A1]">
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
    <div className="grid grid-cols-4 gap-1.5">
      {QUICK_AMOUNTS.map((delta) => (
        <button
          key={delta}
          type="button"
          className="h-10 rounded-xl bg-[#F2F4F6] text-[13px] font-semibold text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]"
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
        className="flex h-10 items-center justify-center rounded-xl bg-[#F2F4F6] text-[16px] font-bold text-[#8B95A1] dark:bg-[#1B222D]"
        onClick={() => onAdd("")}
      >
        ×
      </button>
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
        className="flex w-full items-center justify-between gap-2 border-b border-[#E5E8EB] py-3 text-left transition-colors hover:bg-[#F7F8FA] dark:border-[#1E2632] dark:hover:bg-[#1B222D]"
        onClick={onGoSettings}
      >
        <span className="text-[12px] text-[#8B95A1]">
          아직 등록한 카드가 없어요
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-[var(--ledger-accent-text)]">
          <Plus className="size-3.5" />
          카드 추가
        </span>
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[11px] font-medium text-[#8B95A1]">
          이번 달 카드
        </p>
        <button
          type="button"
          className="shrink-0 text-[11px] font-semibold text-[var(--ledger-accent-text)]"
          onClick={onGoSettings}
        >
          설정에서 관리
        </button>
      </div>
      <div className="-mx-1 flex items-stretch gap-2 overflow-x-auto px-1 py-2">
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
                "flex h-auto min-w-[164px] shrink-0 flex-col justify-between rounded-[14px] border px-3.5 py-3 text-left transition-colors",
                active
                  ? "border-[var(--ledger-accent)] bg-white dark:border-[var(--ledger-accent)] dark:bg-[#161B24]"
                  : "border-[#E5E8EB] bg-white dark:border-[#27303D] dark:bg-[#161B24]",
              )}
              onClick={() => onToggle(card.cardId)}
            >
              <div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: card.color }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
                    {card.name}
                  </span>
                  {active ? (
                    <span className="size-1.5 shrink-0 rounded-full bg-[var(--ledger-accent)]" />
                  ) : null}
                </div>
                <p className="mt-1.5 text-[19px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
                  {money(card.spent, hide)}
                </p>
                <p className="mt-1 text-[11px] text-[#8B95A1]">이번 달 사용</p>
                <div className="mt-1.5 min-h-[26px]">
                  {card.monthLimit > 0 ? (
                    <>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#27303D]">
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
                        <span className={cn("font-bold", toneText(tone))}>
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
                  "mt-1 whitespace-nowrap text-[10.5px] font-semibold",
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
          카드 없음 <span className="font-semibold">{money(dash.unassignedCardSpend, hide)}</span>
        </p>
      ) : null}
    </div>
  );
}

function categoryBadge(name: string) {
  return (
    CATEGORY_BADGE[name] ?? {
      mark: name.slice(0, 1) || "·",
      bg: "#F2F4F6",
      fg: "#4E5968",
    }
  );
}

function CategoryBadge({ name, small }: { name: string; small?: boolean }) {
  const badge = categoryBadge(name);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center font-extrabold",
        small ? "size-6 rounded-lg text-[11px]" : "size-8 rounded-xl text-[13px]",
      )}
      style={{ background: badge.bg, color: badge.fg }}
    >
      {badge.mark}
    </span>
  );
}

const BENEFIT_CHIP_TONES = [
  "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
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
            "inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-[11px] leading-[1.3] font-semibold",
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
          <CategoryBadge name={item.name} />
          {item.name}
        </span>
        <span className={cn("font-semibold", statusClass(item.status))}>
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
          <span className={cn("font-bold", statusClass(item.status))}>
            {formatRatio(item.ratio)}
          </span>
        </div>
      ) : null}
      <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#27303D]">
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
        <p className="text-[13px] font-medium text-[#8B95A1]">
          {emptyTitle ?? "아직 기록이 없어요."}
        </p>
        {emptyHint ? <p className="text-[12px] text-[#B0B8C1]">{emptyHint}</p> : null}
      </div>
    );
  }
  const selecting = selectionActive && Boolean(onToggleSelect);
  const tagClass =
    "shrink-0 rounded-md bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7684] dark:bg-[#1B222D] dark:text-[#8B95A1]";
  return (
    <div>
      <ul className="divide-y divide-[#F2F4F6] dark:divide-[#1E2632]">
        {items.map((item) => {
          const badge = categoryBadge(item.categoryName);
          const title = item.memo || item.categoryName;
          const selected = selectedIds?.has(item.id) ?? false;
          const subParts = [
            item.memo ? item.categoryName : null,
            item.cardName,
            showDate ? formatKoreanDateShort(item.date) : null,
          ].filter(Boolean);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={selecting ? selected : undefined}
                className={cn(
                  "flex w-full items-center gap-3 px-0 py-3 text-left transition-colors enabled:active:bg-[#F7F8FA] disabled:cursor-default dark:enabled:active:bg-[#1B222D]",
                  selecting && selected ? "bg-[var(--ledger-accent-soft)]" : "",
                )}
                onClick={() => (selecting ? onToggleSelect?.(item.id) : onEdit?.(item))}
                disabled={!selecting && !onEdit}
              >
                {selecting ? (
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border transition-colors",
                      selected
                        ? "border-[var(--ledger-accent-strong)] bg-[var(--ledger-accent-strong)] text-white"
                        : "border-[#CFD6DE] bg-white text-transparent dark:border-[#3A414D] dark:bg-[#1B222D]",
                    )}
                  >
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                ) : (
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-bold"
                    style={{ background: badge.bg, color: badge.fg }}
                  >
                    {badge.mark}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-bold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
                      {title}
                    </span>
                    {item.resellBuy ? (
                      <span className={tagClass}>리셀 매입</span>
                    ) : item.isReward ? (
                      <span className={tagClass}>보상</span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#8B95A1]">
                    {subParts.length > 0 ? (
                      <span className="truncate">{subParts.join(" · ")}</span>
                    ) : null}
                    {item.type === "expense" && item.prepaid ? (
                      <span className={tagClass}>
                        {item.prepaidSource
                          ? `선결제 · ${item.prepaidSource}`
                          : "선결제"}
                      </span>
                    ) : null}
                    {item.type === "expense" && item.installmentMonths > 1 ? (
                      <span className={tagClass}>
                        {item.installmentMonths}개월 할부
                        {hide
                          ? ""
                          : ` · 월 ${formatManWon(firstInstallmentAmount(item.amount, item.installmentMonths))}`}
                      </span>
                    ) : null}
                    {item.excludedFromBudget && !item.resellBuy ? (
                      <span className={tagClass}>제외</span>
                    ) : null}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[15px] font-bold tracking-tight tabular-nums",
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
    <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#27303D]">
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
      <p className="mb-3 text-[14px] font-bold">어디에 썼나</p>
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
                className="text-[#E5E8EB] dark:text-[#27303D]"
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
              <span className="text-[13px] font-extrabold">{money(total, hide)}</span>
            </div>
          </div>
          <ul className="min-w-0 flex-1 space-y-1.5">
            {slices.map((slice) => (
              <li key={slice.name} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <CategoryBadge name={slice.name} small />
                  <span className="truncate font-semibold">{slice.name}</span>
                </span>
                <span className="shrink-0 font-bold">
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
      className="flex w-full items-center justify-between gap-3 rounded-xl bg-white px-3 py-2.5 text-left dark:bg-[#1B222D]"
    >
      <span>
        <span className="block text-[13px] font-semibold">{label}</span>
        {hint ? <span className="block text-[11px] text-[#8B95A1]">{hint}</span> : null}
      </span>
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[11px] font-bold",
          done ? "bg-[var(--ledger-accent-soft)] text-[var(--ledger-accent-text)]" : "bg-[#F2F4F6] text-[#8B95A1]",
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
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#22C55E]/40 group-focus-visible:ring-offset-2 dark:group-focus-visible:ring-offset-[#0E1117]",
          checked ? "bg-[var(--ledger-accent)]" : "bg-[#CFD6DE] dark:bg-[#3A414D]",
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
          <span className="font-semibold">{money(dash.unassignedCardSpend, hide)}</span>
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
        <span className="flex min-w-0 items-center gap-2 text-[14px] font-bold">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: card.color }} />
          <span className="truncate">{card.name}</span>
        </span>
        <span className="shrink-0 text-[14px] font-extrabold">{money(card.spent, hide)}</span>
      </div>
      {card.monthLimit > 0 ? (
        <>
          <div className="flex items-center justify-between text-[12px] text-[#8B95A1]">
            <span>
              {money(card.spent, hide)} / {compactMoney(card.monthLimit, hide)}
            </span>
            <span className={cn("font-bold", statusClass(card.status))}>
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
                "font-semibold",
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
        <p className="text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
          {card.billingDay}일 결제 {money(card.dueAmount, hide)}
          {card.daysUntilDue === 0 ? " · 오늘" : ` · ${card.daysUntilDue}일 뒤`}
          {card.prepaidDeduction > 0
            ? ` · 선결제 ${money(card.prepaidDeduction, hide)} 차감`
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
        <p className="flex items-center gap-1.5 text-[14px] font-bold">
          <HandCoins className="size-4 text-[var(--ledger-accent-text)]" />
          빚 갚기
        </p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
          onClick={onEdit}
        >
          {configured ? "빚 설정" : "빚 설정하기"}
        </button>
      </div>
      {!configured ? (
        <button
          type="button"
          className="mt-2.5 w-full rounded-xl border border-dashed border-[#CFD6DE] px-3.5 py-3.5 text-left text-[12.5px] font-medium text-[#6B7684] dark:border-[#27303D]"
          onClick={onEdit}
        >
          아직 설정한 빚이 없어요.{" "}
          <span className="font-semibold text-[var(--ledger-accent-text)]">빚 설정하기 →</span>
        </button>
      ) : (
        <>
          <div className="mt-2 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11.5px] font-medium text-[#8B95A1]">남은 빚</p>
              <p className="mt-0.5 text-[26px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
                {money(debt.remainingAmount, hide)}
              </p>
            </div>
            <p className="shrink-0 text-[15px] font-extrabold tabular-nums text-[var(--ledger-accent-text)]">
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
            <span className="shrink-0 font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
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
          <div className="mt-2 flex gap-1.5 text-[10.5px] font-bold">
            {([25, 50, 75, 100] as const).map((pct) => (
              <span
                key={pct}
                className={cn(
                  "rounded-full px-2 py-0.5",
                  debt.milestone >= pct
                    ? "tone-soft-ok"
                    : "bg-[#F2F4F6] text-[#A7B0BA] dark:bg-[#1B222D] dark:text-[#5B6673]",
                )}
              >
                {pct === 100 ? "완납" : `${pct}%`}
              </span>
            ))}
          </div>
          <Button
            type="button"
            disabled={debt.remainingAmount <= 0}
            className="mt-3 h-10 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
            onClick={onRepay}
          >
            {debt.remainingAmount <= 0 ? "완납했어요!" : "빚 갚기"}
          </Button>
          {debt.repayments.length > 0 ? (
            <details className="mt-2.5">
              <summary className="cursor-pointer list-none text-[11.5px] font-semibold text-[#8B95A1]">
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
                    <span className="shrink-0 font-bold tabular-nums">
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
          className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
              갚고 나면 <b className="font-bold text-[#191F28] dark:text-[#E8EDF2]">{money(remainingAfter, hide)}</b>
            </p>
            {remainingAfter <= 0 ? (
              <p className="text-[13px] font-extrabold tone-text-ok">완납! 빚에서 자유로워요</p>
            ) : savedMonths > 0 ? (
              <p className="text-[13px] font-extrabold text-[var(--ledger-accent-text)]">
                완납일 {savedMonths}개월 당겨졌어요!
              </p>
            ) : (
              <p className="text-[12px] font-medium text-[#6B7684]">한 번 더 디뎠어요</p>
            )}
          </Card>
        ) : null}
        <Button
          type="button"
          disabled={busy || parsed <= 0}
          className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[14px] font-bold">목적별 저금통</p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
          onClick={onAdd}
        >
          + 추가
        </button>
      </div>
      <div className="mt-1 grid grid-cols-2 divide-x divide-[#E5E8EB] dark:divide-[#1E2632]">
        {jars.map((jar) => (
          <button
            key={jar.id}
            type="button"
            onClick={() => onOpen(jar.id)}
            className="flex h-full flex-col justify-between py-2 pr-3 text-left [&:nth-child(even)]:pl-3 [&:nth-child(even)]:pr-0"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: jar.color }}
              />
              <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
                {jar.name}
              </span>
            </div>
            <p className="mt-1.5 text-[19px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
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
            <p className="mt-1.5 text-[10.5px] font-medium text-[#8B95A1]">
              눌러서 적립·인출
            </p>
          </button>
        ))}
      </div>
    </div>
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
            <div className="rounded-xl bg-[#F7F9FA] px-4 py-3.5 dark:bg-[#1B222D]">
              <p className="text-[11.5px] font-medium text-[#8B95A1]">지금 잔액</p>
              <p className="mt-1 text-[26px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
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
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F2F4F6] p-1 dark:bg-[#1B222D]">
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
                    "rounded-lg py-2 text-[12.5px] font-semibold transition-colors",
                    entryKind === item.id
                      ? "bg-white text-[#191F28] shadow-sm dark:bg-[#161B24] dark:text-[#E8EDF2]"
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
              className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
              onClick={() => void addEntry()}
            >
              {entryKind === "deposit" ? "적립하기" : "인출하기"}
            </Button>
            {jar.entries.length > 0 ? (
              <ul className="space-y-1.5 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#27303D]">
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
                        "shrink-0 font-bold tabular-nums",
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
        <div className="border-t border-dashed border-[#E5E8EB] pt-3 dark:border-[#27303D]">
          <p className="mb-2 text-[12.5px] font-bold">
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
            <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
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
                      ? "scale-110 border-[#111418] dark:border-[#E8EDF2]"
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
            className="mt-3 h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
        <p className="flex items-center gap-1.5 text-[14px] font-bold">
          <BadgeCheck className="size-4 text-[#E91E8C]" />
          내가 지켜낸 돈 도감
        </p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
          onClick={onOpenSettings}
        >
          문구 수정
        </button>
      </div>
      <p className="mt-2 text-[17px] leading-snug font-extrabold tracking-tight text-[#191F28] dark:text-[#E8EDF2]">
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
            <span className="shrink-0 font-bold text-[#4E5968] dark:text-[#C5CDD6]">
              {money(summary.remainingToNext, hide)} 남음
            </span>
          </div>
          <ProgressBar value={summary.progressToNext * 100} max={100} />
        </div>
      ) : (
        <p className="mt-2 text-[12px] font-bold tone-text-ok">도감 완주!</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        {summary.items.map((item) => (
          <div
            key={item.amount}
            className={cn(
              "flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5",
              item.achieved
                ? "border-[#22C55E]/40 bg-[var(--ledger-accent-soft)]"
                : "border-[#E5E8EB] bg-[#F7F9FA] dark:border-[#27303D] dark:bg-[#1B222D]",
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-semibold text-[#8B95A1]">
                {formatManWon(item.amount)}
              </span>
              <span
                className={cn(
                  "block truncate text-[11.5px] font-bold",
                  item.achieved
                    ? "text-[var(--ledger-accent-text)] dark:text-[var(--ledger-accent-text)]"
                    : "text-[#6B7684] dark:text-[#8B95A1]",
                )}
              >
                {item.label}
              </span>
            </span>
            {item.achieved ? (
              <Check className="size-3.5 shrink-0 text-[var(--ledger-accent-text)]" strokeWidth={3} />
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
        <p className="flex items-center gap-1.5 text-[14px] font-bold">
          <Coins className="size-4 text-[var(--ledger-accent-text)]" />
          0원 예산 배분
        </p>
        <span className="text-[11.5px] font-semibold text-[#8B95A1]">
          이번 달 예상 수입 {formatWon(plan.expectedIncome)}
        </span>
      </div>
      <p className="mt-1 text-[11.5px] text-[#8B95A1]">
        예상 총수입 {formatWon(plan.expectedIncome)}을 바구니에 나눠 담아 보세요
      </p>
      <div className="mt-3 space-y-2">
        {plan.buckets.map((bucket) => (
          <div key={bucket.id} className="flex items-center gap-2">
            <span className="w-[92px] shrink-0 truncate text-[12.5px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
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
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#27303D]">
        <span className="text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
          남은 미배분 금액
        </span>
        <span
          className={cn(
            "flex items-center gap-1 text-[13px] font-extrabold tabular-nums",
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
        className="mt-3 h-10 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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

function SideIncomeSplitCard({
  dash,
  hide,
  busyId,
  onSplit,
  onAddSide,
}: {
  dash: Dashboard;
  hide: boolean;
  busyId: string | null;
  onSplit: (transactionId: string) => void;
  onAddSide: () => void;
}) {
  const sideItems = dash.monthItems.filter(
    (item) => item.type === "income" && item.categoryName === SIDE_INCOME_CATEGORY_NAME,
  );
  const splitIds = new Set(dash.splitSideIncomeIds ?? []);
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-bold">
          <Trophy className="size-4 text-[var(--ledger-accent-text)]" />
          부업 수입 자동 분배
        </p>
        <span className="shrink-0 text-[11px] font-semibold text-[#8B95A1]">
          빚 {dash.settings.sideSplitDebt}% · 저금통 {dash.settings.sideSplitJar1}% ·{" "}
          {dash.settings.sideSplitJar2}%
        </span>
      </div>
      {sideItems.length === 0 ? (
        <button
          type="button"
          className="mt-2.5 w-full rounded-xl border border-dashed border-[#CFD6DE] px-3.5 py-3 text-left text-[12.5px] font-medium text-[#6B7684] dark:border-[#27303D]"
          onClick={onAddSide}
        >
          이번 달 부업 수입이 없어요.{" "}
          <span className="font-semibold text-[var(--ledger-accent-text)]">부업 기록하기 →</span>
        </button>
      ) : (
        <ul className="mt-2 divide-y divide-[#F2F4F6] border-t border-[#F2F4F6] dark:divide-[#1E2632] dark:border-[#1E2632]">
          {sideItems.map((item) => {
            const split = splitIds.has(item.id);
            return (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
                    {item.memo || "부업"}
                  </span>
                  <span className="block text-[11px] text-[#8B95A1]">
                    {formatKoreanDateShort(item.date)} · {money(item.amount, hide)}
                  </span>
                </span>
                {split ? (
                  <span className="shrink-0 rounded-full tone-soft-ok px-2 py-1 text-[11px] font-bold">
                    분배 완료
                  </span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === item.id}
                    className="shrink-0 rounded-lg bg-[var(--ledger-primary)] text-[11.5px] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
                    onClick={() => onSplit(item.id)}
                  >
                    자동 분배하기
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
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
  const [sideBusyId, setSideBusyId] = useState<string | null>(null);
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

  async function handleSplit(transactionId: string) {
    if (sideBusyId) return;
    setSideBusyId(transactionId);
    try {
      const prevMilestone = dash.debt.milestone;
      const next = await onAction({
        action: "split_side_income",
        transactionId,
        date: dash.today,
      });
      if (!next) return;
      if (next.debt.milestone > prevMilestone) {
        onPink({
          key: Date.now(),
          title: `빚 ${next.debt.milestone}% 돌파!`,
          message: debtMilestoneMessage(next.debt.milestone) ?? "갚아냈어요!",
          detail: `남은 빚 ${money(next.debt.remainingAmount, hide)}`,
        });
      } else {
        onToast("부업 수입을 분배했어요");
      }
    } finally {
      setSideBusyId(null);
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
    <div className="space-y-0">
      <DebtGaugeCard
        debt={dash.debt}
        hide={hide}
        onEdit={() => setDebtSheetOpen(true)}
        onRepay={() => setRepayOpen(true)}
      />

      <div className="border-b border-[#E5E8EB] py-3 dark:border-[#1E2632]">
        <JarCards
          jars={dash.savingsJars ?? []}
          hide={hide}
          onOpen={(id) => setJarSheet(id)}
          onAdd={() => setJarSheet("new")}
        />
      </div>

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

      <SideIncomeSplitCard
        dash={dash}
        hide={hide}
        busyId={sideBusyId}
        onSplit={(id) => void handleSplit(id)}
        onAddSide={onAddSide}
      />

      {dash.budgetActive ? (
        <>
      <button type="button" className="block w-full text-left" onClick={onOpenMoney}>
        <Card>
          <p className="text-[12px] font-medium text-[#8B95A1]">월급 배분</p>
          <p className="mt-1 text-[22px] font-extrabold">{money(dash.livingBudget, hide)}</p>
          <p className="mt-1 text-[12px] text-[#8B95A1]">
            생활비 · 월급 {money(dash.settings.salaryAmount, hide)}
          </p>
        </Card>
      </button>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[14px] font-bold">이번 주 생활비</p>
          <p className={cn("text-[13px] font-semibold", toneText(weekTone))}>
            {dash.weekLivingLeft >= 0
              ? `${money(dash.weekLivingLeft, hide)} 남음`
              : `${money(Math.abs(dash.weekLivingLeft), hide)} 초과`}
          </p>
        </div>
        <div className="mb-2 flex items-end justify-between">
          <p className="text-[12px] text-[#8B95A1]">
            {money(dash.weekExpense, hide)} / {money(dash.weeklyLivingBudget, hide)}
          </p>
          <p className={cn("text-[16px] font-extrabold", toneText(weekTone))}>
            {dash.weeklyLivingBudget > 0
              ? formatRatio(dash.weekExpense / dash.weeklyLivingBudget)
              : "—"}
          </p>
        </div>
        <ProgressBar value={dash.weekExpense} max={dash.weeklyLivingBudget} tone={weekTone} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[14px] font-bold">이번 달 생활비</p>
          <p className={cn("text-[13px] font-semibold", toneText(monthTone))}>
            {dash.livingLeft >= 0
              ? `${money(dash.livingLeft, hide)} 남음`
              : `${money(Math.abs(dash.livingLeft), hide)} 초과`}
          </p>
        </div>
        <div className="mb-2 flex items-end justify-between">
          <p className="text-[12px] text-[#8B95A1]">
            {money(dash.monthExpense, hide)} / {money(dash.livingBudget, hide)}
          </p>
          <p className={cn("text-[16px] font-extrabold", toneText(monthTone))}>
            {dash.livingBudget > 0 ? formatRatio(dash.monthExpense / dash.livingBudget) : "—"}
          </p>
        </div>
        <ProgressBar value={dash.monthExpense} max={dash.livingBudget} tone={monthTone} />
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[14px] font-bold">이번 달 식비</p>
          <p className={cn("text-[13px] font-semibold", toneText(foodTone))}>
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
          <p className={cn("text-[16px] font-extrabold", toneText(foodTone))}>
            {dash.foodMonthLimit > 0 ? formatRatio(dash.monthFood / dash.foodMonthLimit) : "—"}
          </p>
        </div>
        <ProgressBar value={dash.monthFood} max={dash.foodMonthLimit} tone={foodTone} />
      </Card>

      <Card>
        <p className="mb-3 text-[14px] font-bold">이번 주 식비</p>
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
                  <span className="font-medium">{FOOD_BUCKET_LABEL[row.id]}</span>
                  <span className={cn("font-semibold", toneText(tone))}>
                    {row.limit - row.spent >= 0
                      ? `${money(row.limit - row.spent, hide)} 남음`
                      : `${money(row.spent - row.limit, hide)} 초과`}
                  </span>
                </div>
                <div className="mb-1 flex justify-between text-[12px] text-[#8B95A1]">
                  <span>
                    {money(row.spent, hide)} / {money(row.limit, hide)}
                  </span>
                  <span className={cn("font-bold", toneText(tone))}>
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
            className="py-1 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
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
          <p className="text-[13px] font-bold">워밍업 기록 모드</p>
          <p className="mt-2 text-[18px] font-extrabold">
            {money(dash.monthExpense, hide)}{" "}
            <span className="text-[11px] font-medium text-[#8B95A1]">이번 달 쓴 금액</span>
          </p>
          <button
            type="button"
            className="mt-2 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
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
            className="py-1 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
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
                  <span className="font-semibold text-[var(--ledger-accent-text)]">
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
            <p className="px-1 text-[11.5px] font-medium tone-text-ok">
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
            className="py-1 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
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
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: card.color }}
                      />
                      <span className="truncate">{card.name}</span>
                    </span>
                    <span className="shrink-0 font-extrabold">{money(card.spent, hide)}</span>
                  </div>
                  {card.monthLimit > 0 ? (
                    <>
                      <p className="mt-0.5 text-[11.5px] text-[#8B95A1]">
                        {money(card.spent, hide)} / {compactMoney(card.monthLimit, hide)} ·{" "}
                        <span className={cn("font-bold", toneText(tone))}>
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
                        "mt-1 text-[11.5px] font-semibold",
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
          className="flex w-full items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#1B222D]"
          onClick={onOpenBills}
        >
          <span className="text-[12px] text-[#8B95A1]">고정비와 구독을 관리하거나 추가해요</span>
          <span className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]">관리</span>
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
        <span className="text-[14px] font-extrabold">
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
        <span className="text-[14px] font-extrabold text-[var(--ledger-accent-text)]">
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
        <span className="text-[14px] font-extrabold">{money(dash.cardDueTotal, hide)}</span>
      </button>
    </div>
  );
  if (embedded) return rows;
  return (
    <Card>
      <p className="mb-2 text-[14px] font-bold">이번 달 들어옴과 나갈 돈</p>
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
      <p className="mb-2 text-[14px] font-bold">이번 달 흐름</p>
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                {row.label}
              </p>
              <p className="text-[12px] text-[#8B95A1]">{row.hint}</p>
            </div>
            <p className={cn("shrink-0 text-[15px] font-extrabold", row.tone)}>{row.value}</p>
          </div>
        ))}
        <button
          type="button"
          className="flex w-full items-start justify-between gap-3 text-left"
          onClick={onOpenCalendar}
        >
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
              무지출 데이
            </p>
            <p className="text-[12px] text-[#8B95A1]">
              {hasMonthExpense ? "달력에서 보기" : "지출을 기록하면 집계됩니다"}
            </p>
          </div>
          <p
            className={cn(
              "shrink-0 text-[15px] font-extrabold",
              hasMonthExpense ? "text-[var(--ledger-accent-text)]" : "text-[#8B95A1]",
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
    const key = `${item.categoryId}|${item.amount}|${item.memo}`;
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
  const expenseCats = dash.categories.filter((c) => c.kind === "expense");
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
          className="min-h-[96px] w-full resize-none rounded-2xl border border-[#E5E8EB] bg-white px-3.5 py-3 text-[13px] leading-5 font-medium text-[#191F28] outline-none placeholder:text-[#B0B8C1] focus-visible:border-[var(--ledger-accent)] focus-visible:ring-3 focus-visible:ring-[#22C55E]/20 dark:border-[#27303D] dark:bg-[#1B222D] dark:text-[#F2F4F6]"
        />
        {parsed ? (
          <Card className="space-y-1.5">
            {parsed.kind === "cancel" ? (
              <p className="text-[12px] font-semibold tone-text-warn">
                취소 문자로 보여요. 정산·환급이라면 편집에서 ‘통계/예산에서 제외’를 켜 두세요.
              </p>
            ) : null}
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">금액</span>
              <span className="font-extrabold">
                {parsed.amount ? formatWon(parsed.amount) : "금액을 찾지 못했어요"}
              </span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">날짜</span>
              <span className="font-semibold">
                {parsed.date
                  ? formatKoreanDateShort(parsed.date)
                  : `오늘 (${formatKoreanDateShort(defaultDate)})`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="shrink-0 text-[#8B95A1]">사용처</span>
              <span className="truncate font-semibold">{parsed.merchant || "찾지 못했어요"}</span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">카테고리</span>
              <span className="font-semibold">{category?.name ?? "직접 선택"}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="shrink-0 text-[#8B95A1]">카드</span>
              <span className="truncate font-semibold">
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
          className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
  const expenseCats = dash.categories.filter((c) => c.kind === "expense");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const hideAmounts = dash.settings.hideAmounts;
  const defaultCategory = expenseCats[0];

  async function saveCompact() {
    const parsed = parseWonInput(amount) ?? 0;
    if (parsed <= 0 || !defaultCategory || saving) return;
    const cardId = lastCardId(dash) || null;
    setSaving(true);
    try {
      const result = await onSubmit({
        action: "add_tx",
        date,
        type: "expense",
        amount: parsed,
        categoryId: defaultCategory.id,
        cardId: cardId ?? "",
        memo: "",
        isReward: false,
        excludedFromBudget: false,
        installmentMonths: 1,
      });
      if (!result) return;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId ?? "");
      }
      setAmount("");
      onSaved(
        `${defaultCategory.name} ${hideAmounts ? "••••" : formatWon(parsed)} 저장했어요`,
        result.createdId,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card className="px-0 py-3">
        <div className="flex items-center gap-1.5">
          <div className="flex h-11 min-w-0 flex-1 items-center gap-1 rounded-xl border border-transparent bg-[#F2F4F6] px-3 transition-colors focus-within:border-[var(--ledger-accent)] focus-within:ring-3 focus-within:ring-[#22C55E]/20 dark:bg-[#1B222D]">
            <input
              value={amount}
              onChange={(e) => setAmount(formatWonInput(e.target.value))}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                void saveCompact();
              }}
              placeholder="금액"
              inputMode="numeric"
              aria-label="금액"
              className="min-w-0 flex-1 bg-transparent text-[16px] font-bold tracking-tight tabular-nums text-[#191F28] outline-none placeholder:text-[13px] placeholder:font-medium placeholder:text-[#B0B8C1] dark:text-[#E8EDF2] dark:placeholder:text-[#5B6673]"
            />
            <span className="shrink-0 text-[13px] font-semibold text-[#8B95A1]">원</span>
          </div>
          <Button
            type="button"
            disabled={saving}
            className="h-11 shrink-0 rounded-xl bg-[var(--ledger-primary)] px-4 text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
            onClick={() => void saveCompact()}
          >
            저장
          </Button>
          <button
            type="button"
            aria-label="상세 입력"
            title="상세 입력"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#E5E8EB] bg-white text-[#4E5968] transition-colors hover:bg-[#F2F4F6] dark:border-[#27303D] dark:bg-[#1B222D] dark:text-[#C5CDD6]"
            onClick={() => setDetailOpen(true)}
          >
            <Plus className="size-5" />
          </button>
        </div>
      </Card>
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
  const expenseCats = dash.categories.filter((c) => c.kind === "expense");
  const incomeCats = dash.categories.filter((c) => c.kind === "income");
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const [mode, setMode] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id ?? "");
  const [memo, setMemo] = useState("");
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
              title: memo.trim() || "리셀 매입",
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
              className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
              onClick={() => void save()}
            >
              저장
            </Button>
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-[#F2F4F6] p-1 dark:bg-[#1B222D]">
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
                    "rounded-lg py-2 text-[12.5px] font-semibold transition-colors",
                    mode === item.id
                      ? "bg-white text-[#191F28] shadow-sm dark:bg-[#161B24] dark:text-[#E8EDF2]"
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
              className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--ledger-accent-soft)] px-2.5 text-[12px] font-semibold text-[var(--ledger-accent-text)] dark:text-[var(--ledger-accent-text)]"
              onClick={() => setSmsOpen(true)}
            >
              <ClipboardPaste className="size-3.5" />
              문자
            </button>
          </div>

          {mode === "expense" && presets.length > 0 ? (
            <div>
              <p className="mb-1.5 text-[11.5px] font-semibold text-[#8B95A1]">자주 쓴 칩</p>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((item) => (
                  <button
                    key={`${item.categoryId}-${item.amount}-${item.memo}`}
                    type="button"
                    disabled={saving}
                    className="max-w-full truncate rounded-full border border-[#E5E8EB] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#4E5968] disabled:opacity-60 dark:border-[#27303D] dark:bg-[#1B222D] dark:text-[#C5CDD6]"
                    onClick={() => void savePreset(item)}
                  >
                    {item.categoryName} {formatWon(item.amount)}
                    {item.memo ? ` · ${item.memo}` : ""}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <WonInput value={amount} onChange={setAmount} placeholder="금액" />
          <QuickAmountButtons amount={amount} onAdd={setAmount} />

          {mode === "expense" ? (
            <div className="border-y border-[#E5E8EB] py-2.5 dark:border-[#1E2632]">
              <ToggleSwitch
                label="리셀 매입"
                checked={resellBuy}
                onChange={setResellBuy}
              />
              <p className="mt-1 text-[11px] leading-4 text-[#8B95A1]">
                생활비·예산에서는 빼고 카드 사용·실적에는 넣어요. 판매하면 순수익만 정산해요.
              </p>
            </div>
          ) : null}

          {!(mode === "expense" && resellBuy) ? (
          <div className="grid grid-cols-3 gap-1.5">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(c.id)}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-semibold",
                  categoryId === c.id
                    ? "bg-[#191F28] text-white dark:bg-[#E8EDF2] dark:text-[#111418]"
                    : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
                )}
              >
                <CategoryBadge name={c.name} small />
                {c.name}
              </button>
            ))}
          </div>
          ) : null}

          <Input
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder={
              mode === "income"
                ? "어디서 들어왔는지"
                : resellBuy
                  ? "품목명 (예: 한정판 스니커즈)"
                  : "사용처"
            }
          />

          <Input
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            aria-label="날짜"
          />

          {mode === "expense" && activeCards.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCardId("")}
                className={cn(
                  "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                  cardId === ""
                    ? "bg-[#191F28] text-white dark:bg-[#E8EDF2] dark:text-[#111418]"
                    : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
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
                    "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                    cardId === card.id
                      ? "text-white"
                      : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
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
                <div className="flex flex-wrap gap-1.5">
                  {INSTALLMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.months}
                      type="button"
                      onClick={() => setInstallmentMonths(opt.months)}
                      className={cn(
                        "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                        installmentMonths === opt.months
                          ? "bg-[#191F28] text-white dark:bg-[#E8EDF2] dark:text-[#111418]"
                          : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {installmentMonths > 1 && parsedAmount > 0 ? (
                  <p className="mt-1.5 text-[11.5px] font-medium text-[#8B95A1] tabular-nums">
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
          placeholder="사용처, 카테고리, 금액"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
            총 {items.length}건 · 합계 {money(expenseTotal, hide)}
            {incomeTotal > 0 ? ` · 수입 ${money(incomeTotal, hide)}` : ""}
            {excludedCount > 0 ? ` · 통계 제외 ${excludedCount}건` : ""}
          </p>
          {visible.length > 0 && !selectMode ? (
            <button
              type="button"
              className="shrink-0 rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-semibold text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]"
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
      <p className="text-[12px] font-semibold text-[#8B95A1]">{label}</p>
      <p className="mt-1.5 flex items-baseline gap-0.5 whitespace-nowrap">
        {hide ? (
          <span className="text-[27px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] sm:text-[30px] dark:text-[#F2F4F6]">
            ••••
          </span>
        ) : (
          <>
            <span className="text-[27px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] sm:text-[30px] dark:text-[#F2F4F6]">
              {formatWonNumber(amount)}
            </span>
            <span className="text-[13px] font-semibold text-[#6B7684] dark:text-[#8B95A1]">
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
    <div className="border-b border-[#E5E8EB] pb-4 dark:border-[#1E2632]">
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
          <HeroAmount label="이번 달" amount={dash.monthExpense} hide={hide} />
          <HeroAmount label="오늘" amount={dash.todayExpense} hide={hide} />
        </div>
        {warming ? (
          <span className="mt-0.5 shrink-0 text-[11px] font-semibold text-[#8B95A1]">
            워밍업
          </span>
        ) : null}
      </div>

      {dash.monthIncome > 0 ? (
        <p className="mt-2.5 flex items-baseline gap-1.5 text-[12px] font-medium text-[#8B95A1]">
          이번 달 수입{" "}
          <span className="text-[13px] font-bold tabular-nums tone-text-ok">
            +{money(dash.monthIncome, hide)}
          </span>
        </p>
      ) : null}

      <div className="mt-4">
        {hasBudget ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                이번 주 남은 생활비
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10.5px] font-bold",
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
                    <span className="text-[12px] font-bold">원 초과</span>
                  </>
                ) : (
                  <>
                    {formatWonNumber(dash.weekLivingLeft)}
                    <span className="text-[12px] font-bold">원</span>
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
                <span className={cn("font-bold", toneText(weekTone))}>
                  {dash.weeklyLivingBudget > 0 ? formatRatio(weekRatio) : "—"}
                </span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 divide-x divide-[#F2F4F6] dark:divide-[#1E2632]">
              <div className="pr-2">
                <p className="text-[10.5px] font-medium text-[#8B95A1]">이번 주 예산</p>
                <p className="mt-0.5 text-[13px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                  {money(dash.weeklyLivingBudget, hide)}
                </p>
              </div>
              <div className="px-2">
                <p className="text-[10.5px] font-medium text-[#8B95A1]">이번 주 마감</p>
                <p className="mt-0.5 text-[13px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                  {weekDday}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{formatKoreanDateShort(dash.weekEnd)}</p>
              </div>
              <div className="pl-2">
                <p className="text-[10.5px] font-medium text-[#8B95A1]">하루 권장</p>
                <p className={cn("mt-0.5 text-[13px] font-bold tabular-nums", toneText(weekTone))}>
                  {money(weekDaily, hide)}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{weekDaysLeft}일 남음</p>
              </div>
            </div>
            <p className="mt-2 text-[11.5px] font-medium text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#F2F4F6] pt-2 dark:border-[#27303D]">
              <p className="min-w-0 truncate text-[11.5px] text-[#8B95A1]">
                이번 달 남은 생활비{" "}
                <b className="font-bold text-[#4E5968] dark:text-[#C5CDD6]">
                  {money(dash.livingLeft, hide)}
                </b>
              </p>
              <button
                type="button"
                className="shrink-0 text-[11.5px] font-semibold text-[var(--ledger-accent-text)]"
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
              <b className="ml-0.5 text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                {money(dash.weekExpense, hide)}
              </b>
            </p>
            <button
              type="button"
              className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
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
  const photo = photos.length > 0 ? (photos[index % photos.length] ?? null) : null;
  const statusLine =
    dash.todayExpense === 0
      ? "오늘은 아직 0원! 완벽한 무지출 페이스"
      : `오늘 ${money(dash.todayExpense, hide)} 썼어`;
  return (
    <Card className="px-0 py-3">
      <div className="flex items-center gap-3">
        <div className="relative w-[64px] shrink-0">
          <div className="aspect-square overflow-hidden rounded-[14px] border border-[#E5E8EB] bg-[#F2F4F6] dark:border-[#27303D] dark:bg-[#1B222D]">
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
              aria-label="응원 사진 바꾸기"
              title="다른 사진"
              className="absolute -right-1.5 -bottom-1.5 grid size-6 place-items-center rounded-full bg-white text-[#6B7684] shadow-[0_2px_8px_rgba(17,20,24,0.14)] ring-1 ring-black/[0.06] dark:bg-[#1B222D] dark:text-[#B8C2CE]"
              onClick={() => setIndex((i) => (i + 1) % photos.length)}
            >
              <Shuffle className="size-3" />
            </button>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-extrabold tracking-tight text-[#191F28] dark:text-[#E8EDF2]">
            원필이가 오늘도 응원해!
          </p>
          <p className="mt-1 text-[12px] leading-4 font-medium text-[#6B7684]">{statusLine}</p>
          {!photo ? (
            <button
              type="button"
              className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--ledger-accent-text)]"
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
            className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
            <div className="flex items-center justify-between text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
              <span>고를 내역 {items.length}건</span>
              <button
                type="button"
                className="text-[var(--ledger-accent-text)]"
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
                          ? "border-[var(--ledger-accent)] bg-[var(--ledger-accent-soft)]"
                          : "border-[#E5E8EB] bg-white dark:border-[#27303D] dark:bg-[#1B222D]",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-md border",
                          on
                            ? "border-[var(--ledger-accent-strong)] bg-[var(--ledger-accent-strong)] text-white"
                            : "border-[#CFD6DE] text-transparent dark:border-[#3A4350]",
                        )}
                      >
                        <Check className="size-3.5" strokeWidth={3} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
                          {item.memo || item.categoryName}
                        </span>
                        <span className="block text-[11px] text-[#8B95A1]">
                          {formatKoreanDateShort(item.date)}
                          {item.installmentMonths > 1
                            ? ` · ${item.installmentMonths}개월 할부`
                            : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
                        {money(item.amount, hide)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="rounded-xl bg-[#F7F9FA] px-3.5 py-2.5 dark:bg-[#1B222D]">
              <p className="flex items-center justify-between text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                <span>선택 합계</span>
                <span className="font-extrabold text-[#191F28] dark:text-[#E8EDF2]">
                  {money(total, hide)}
                </span>
              </p>
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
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
  const activeColor = activeSpend?.color ?? activeCard?.color ?? "#22C55E";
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

  return (
    <div className="space-y-0">
      <div className="flex gap-5 border-b border-[#E5E8EB] dark:border-[#1E2632]">
        {(
          [
            { id: "today", label: "오늘" },
            { id: "goals", label: "목표" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setPane(item.id);
              if (item.id !== "today" && selectMode) exitSelect();
            }}
            className={cn(
              "relative pb-2.5 text-[14px] font-bold transition-colors",
              pane === item.id
                ? "text-[#191F28] dark:text-[#F2F4F6]"
                : "text-[#8B95A1]",
            )}
          >
            {item.label}
            {pane === item.id ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--ledger-accent)]"
              />
            ) : null}
          </button>
        ))}
      </div>

      {pane === "goals" ? (
        <div className="pt-3">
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
        </div>
      ) : (
        <div className="pt-1">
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
              className="flex w-full items-center justify-between gap-2 border-b border-[#E5E8EB] py-3 text-left dark:border-[#1E2632]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Package className="size-4 shrink-0 text-[var(--ledger-accent-text)]" />
                <span className="truncate text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                  판매 대기 {pendingResell.length}건
                </span>
                <span className="truncate text-[11.5px] text-[#8B95A1]">
                  매입 {money(pendingResell.reduce((sum, item) => sum + item.costAmount, 0), hide)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-[var(--ledger-accent-text)]">
                판매 정산
                <ArrowRight className="size-3.5" />
              </span>
            </button>
          ) : null}

          <div className="border-b border-[#E5E8EB] py-3 dark:border-[#1E2632]">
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
            <BenefitTags benefit={activeBenefit} className="pt-2.5" />
          ) : null}

          {activeCardId ? (
            <Card>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[13px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: activeColor }}
                    />
                    <span className="truncate">{activeName} · 이번 달</span>
                  </p>
                  <p className="mt-1 text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                    총 {activeItems.length}건 · 합계 {money(activeTotal, hide)}
                    {activeExcluded > 0 ? ` · 통계 제외 ${activeExcluded}건` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {activeItems.length > 0 && !selectMode ? (
                    <button
                      type="button"
                      className="text-[11.5px] font-semibold text-[#8B95A1]"
                      onClick={enterSelect}
                    >
                      선택
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
                    onClick={() => onOpenCardSettings(activeCardId)}
                  >
                    상세/편집
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 divide-x divide-[#F2F4F6] dark:divide-[#1E2632]">
                <div className="pr-2">
                  <p className="text-[10.5px] font-medium text-[#8B95A1]">총 쓴 금액</p>
                  <p className="mt-0.5 text-[13px] font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
                    {money(activeTotal, hide)}
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-[10.5px] font-medium text-[#8B95A1]">선결제한 금액</p>
                  <p className="mt-0.5 text-[13px] font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
                    {money(activePrepaidTotal, hide)}
                  </p>
                </div>
                <div className="pl-2">
                  <p className="text-[10.5px] font-medium text-[#8B95A1]">
                    다음 달 결제 예정
                  </p>
                  <p className="mt-0.5 text-[13px] font-extrabold tracking-tight tabular-nums text-[var(--ledger-accent-text)]">
                    {money(activeNextExpected, hide)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                {activeSpend && activeSpend.performanceTarget > 0 ? (
                  <p
                    className={cn(
                      "min-w-0 truncate text-[11.5px] font-semibold",
                      activeSpend.performanceMet ? "tone-text-ok" : "text-[#8B95A1]",
                    )}
                  >
                    {activeSpend.performanceMet
                      ? "실적 충족"
                      : `실적 ${compactMoney(activeSpend.performanceRemaining, hide)} 남음 · 하루 ${compactMoney(activeSpend.performanceDailyNeed, hide)}`}
                  </p>
                ) : (
                  <span className="text-[11.5px] font-semibold text-[#B0B8C1] dark:text-[#5B6673]">
                    무실적
                  </span>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 rounded-lg border-[#E5E8EB] text-[12px] dark:border-[#27303D]"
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
                className="mt-1 text-[11.5px] font-semibold text-[#8B95A1]"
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

          <SectionBand />

          <div className="flex items-center justify-between pt-3 pb-1">
            <p className="text-[14px] font-bold">오늘 기록</p>
            <div className="flex items-center gap-3">
              <p className="text-[13px] font-semibold tabular-nums">
                {money(dash.todayExpense, hide)}
              </p>
              {dash.todayItems.length > 0 && !selectMode ? (
                <button
                  type="button"
                  className="text-[11.5px] font-semibold text-[#8B95A1]"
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

          <div className="h-4" />

          {dash.todayRecap.closed ? (
            <div className="flex items-center gap-2 border-y border-[#E5E8EB] py-2.5 dark:border-[#1E2632]">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={onOpenRecap}
              >
                <CheckCircle2 className="size-4 shrink-0 text-[var(--ledger-accent-text)]" />
                <span className="truncate text-[13px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
                  오늘 마감 완료
                  {dash.todayRecap.closedAt
                    ? ` · ${formatClockKst(dash.todayRecap.closedAt)}`
                    : ""}
                </span>
              </button>
              <button
                type="button"
                className="shrink-0 text-[12px] font-semibold text-[#8B95A1]"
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
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ledger-primary)] text-[14px] font-bold text-[var(--ledger-primary-fg)] transition-colors hover:bg-[var(--ledger-primary-press)]"
              onClick={onOpenRecap}
            >
              <Moon className="size-4" />
              오늘 소비 마감하기
            </button>
          )}
        </div>
      )}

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
  const [autoSplit, setAutoSplit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedId(pending[0]?.id ?? "");
    setSaleAmount("");
    setSoldAt(todayKeyKst());
    setAutoSplit(true);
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
  const willSplit = autoSplit && netProfit != null && netProfit > 0;

  async function settle() {
    if (!selected || saleParsed == null || busy) return;
    setBusy(true);
    try {
      const next = await onAction({
        action: "settle_resell_sale",
        id: selected.id,
        saleAmount: saleParsed,
        soldAt,
        autoSplit,
      });
      if (!next) return;
      const profit = resellNetProfit(selected.costAmount, saleParsed);
      onToast(
        profit > 0
          ? willSplit
            ? `정산 완료 · 순수익 ${formatWon(profit)} 기록하고 자동 분배했어요`
            : `정산 완료 · 순수익 ${formatWon(profit)}을 부업 수입으로 기록했어요`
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
              <div className="divide-y divide-[#F2F4F6] dark:divide-[#1E2632]">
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
                          selected?.id === item.id ? "bg-[var(--ledger-accent)]" : "bg-[#E5E8EB] dark:bg-[#27303D]",
                        )}
                      />
                      <span className="truncate text-[13px] font-semibold">{item.title}</span>
                    </span>
                    <span className="shrink-0 text-[12px] font-bold tabular-nums">
                      매입 {money(item.costAmount, hide)}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            {selected ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 truncate text-[14px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                    {selected.title}
                  </p>
                  <button
                    type="button"
                    disabled={deletingId === selected.id}
                    className="shrink-0 text-[11.5px] font-semibold text-[#8B95A1] disabled:opacity-50"
                    onClick={() => void removeItem(selected)}
                  >
                    매입 삭제
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-[#8B95A1]">매입가 · {formatKoreanDateShort(selected.boughtAt)}</span>
                  <span className="font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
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

                <ToggleSwitch
                  label="순수익 자동 분배"
                  checked={autoSplit}
                  onChange={setAutoSplit}
                />
                <p className="-mt-1.5 text-[11px] leading-4 text-[#8B95A1]">
                  순수익만 빚 · 원필이 저금통 · 여행 저금통에 나눠 담아요.
                </p>

                <div className="border-y border-[#E5E8EB] py-3 dark:border-[#1E2632]">
                  <p className="text-[11.5px] font-medium text-[#8B95A1]">정산 미리보기</p>
                  <p
                    className={cn(
                      "mt-1 text-[22px] leading-none font-extrabold tracking-tight tabular-nums",
                      tone === "profit"
                        ? "text-[var(--ledger-accent-text)]"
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
                        ? willSplit
                          ? "순수익을 부업 수입으로 기록하고 바로 자동 분배해요"
                          : "순수익을 부업 수입으로 기록해요"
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
                  {willSplit ? "정산 + 자동 분배" : "정산하기"}
                </Button>
              </>
            ) : null}
          </>
        )}

        {sold.length > 0 ? (
          <div className="border-t border-[#E5E8EB] pt-3 dark:border-[#1E2632]">
            <p className="mb-1 text-[11.5px] font-semibold text-[#8B95A1]">정산 완료 {sold.length}건</p>
            <ul className="divide-y divide-[#F2F4F6] dark:divide-[#1E2632]">
              {sold.map((item) => {
                const profit = item.netProfit ?? 0;
                return (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                        {item.title}
                      </span>
                      <span className="block text-[11px] text-[#8B95A1]">
                        {item.soldAt ? formatKoreanDateShort(item.soldAt) : ""} · 매입 {money(item.costAmount, hide)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-[12.5px] font-bold tabular-nums",
                        profit > 0
                          ? "text-[var(--ledger-accent-text)]"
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
                      className="shrink-0 text-[11px] font-semibold text-[#8B95A1] disabled:opacity-50"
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
}: {
  dash: Dashboard;
  hide: boolean;
  viewDate: string;
  onPick: (date: string) => void;
  onEdit: (item: Transaction) => void;
  onDelete: (id: string) => void;
}) {
  const [y, m] = viewDate.split("-").map(Number);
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
          className="grid size-8 place-items-center rounded-full hover:bg-[#F2F4F6]"
          onClick={() => onPick(addDaysKey(`${viewDate.slice(0, 7)}-01`, -1))}
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-[15px] font-bold">
          {y}년 {m}월
        </p>
        <button
          type="button"
          className="grid size-8 place-items-center rounded-full hover:bg-[#F2F4F6]"
          onClick={() => {
            const nextMonth = m === 12 ? 1 : m! + 1;
            const nextYear = m === 12 ? y! + 1 : y!;
            onPick(`${nextYear}-${String(nextMonth).padStart(2, "0")}-01`);
          }}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-3 divide-x divide-[#E5E8EB] border-b border-[#E5E8EB] py-3 dark:divide-[#1E2632] dark:border-[#1E2632]">
        <div className="px-3">
          <p className="text-[11px] font-medium text-[#8B95A1]">들어옴</p>
          <p className="mt-1 text-[15px] font-bold tabular-nums text-[var(--ledger-accent-text)]">{money(dash.monthIncome, hide)}</p>
        </div>
        <div className="px-3">
          <p className="text-[11px] font-medium text-[#8B95A1]">나감</p>
          <p className="mt-1 text-[15px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">{money(dash.monthExpense, hide)}</p>
        </div>
        <div className="px-3">
          <p className="text-[11px] font-medium text-[#8B95A1]">부수익</p>
          <p className="mt-1 text-[15px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">{money(dash.monthSideIncome, hide)}</p>
        </div>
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
                "flex min-h-[64px] flex-col items-center rounded-xl px-0.5 py-1 hover:bg-[#F7F9FA] dark:hover:bg-[#1B222D]",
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
                  "grid size-6 place-items-center rounded-full text-[12px] font-semibold",
                  selected
                    ? "bg-[var(--ledger-accent-strong)] text-white"
                    : weekdayIndex(date) === 0
                      ? "text-[#F04452]"
                      : "text-[#191F28] dark:text-[#F2F4F6]",
                )}
              >
                {Number(date.slice(8))}
              </span>
              {info && info.expense > 0 ? (
                <span className="mt-0.5 text-[9px] font-medium text-[#8B95A1]">
                  {hide ? "•" : Math.round(info.expense / 1000) + "천"}
                </span>
              ) : null}
              {info && info.income > 0 ? (
                <span className="text-[9px] font-medium text-[var(--ledger-accent-text)]">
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
                {info?.payday ? <span className="size-1.5 rounded-full bg-[var(--ledger-accent)]" /> : null}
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
          <span className="size-1.5 rounded-full bg-[var(--ledger-accent)]" /> 월급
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
      {monthPay.adjusted ? (
        <p className="text-[11px] font-semibold text-[var(--ledger-accent-text)]">
          월급날 {paydayHint(dash.settings, monthPay.actualDate, true)}
        </p>
      ) : null}
      <Card>
        <p className="mb-2 text-[14px] font-bold">{formatKoreanDate(viewDate)}</p>
        {byDate.get(viewDate)?.payday ? (
          <p className="mb-2 text-[12px] font-semibold text-[var(--ledger-accent-text)]">
            월급날
            {byDate.get(viewDate)?.paydayAdjusted
              ? ` (주말 보정 → 원래 ${dash.settings.payday}일)`
              : ""}
            {" · 예정 "}
            {money(dash.settings.salaryAmount, hide)}
            {dash.salaryReceived ? ` · 들어옴 ${money(dash.monthSalaryIncome, hide)}` : ""}
          </p>
        ) : monthPay.adjusted && Number(viewDate.slice(8)) === dash.settings.payday ? (
          <p className="mb-2 text-[12px] font-medium text-[#8B95A1]">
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
          <p className="mb-1 text-[12px] font-semibold text-[#7A5EA7]">
            빚 상환일{byDate.get(viewDate)?.debtRepay && dash.debt.remainingAmount > 0
              ? ` · 남은 빚 ${money(dash.debt.remainingAmount, hide)}`
              : ""}
          </p>
        ) : null}
        {byDate.get(viewDate)?.noSpend ? (
          <p className="mb-1 text-[12px] font-semibold text-[var(--ledger-accent-text)]">👍🏻 무지출 데이</p>
        ) : null}
        {dash.resistAll
          .filter((item) => item.date === viewDate)
          .map((item) => (
            <p key={item.id} className="mb-1 text-[12px] font-semibold text-[#E91E8C]">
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
    </div>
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
    <div className="space-y-0">
      <div className="grid grid-cols-3 divide-x divide-[#E5E8EB] border-b border-[#E5E8EB] py-3 dark:divide-[#1E2632] dark:border-[#1E2632]">
        <div className="px-3">
          <p className="text-[10.5px] font-semibold text-[#8B95A1]">참은 돈</p>
          <p className="mt-1 text-[15px] font-extrabold tracking-tight tabular-nums text-[#E91E8C]">
            {money(dash.resistTotal, hide)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8B95A1]">
            이번 달 {money(dash.monthResist, hide)}
          </p>
        </div>
        <div className="px-3">
          <p className="text-[10.5px] font-semibold text-[#8B95A1]">빚 줄어든 금액</p>
          <p className="mt-1 text-[15px] font-extrabold tracking-tight tabular-nums text-[var(--ledger-accent-text)]">
            {money(dash.debt.repaidAmount, hide)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8B95A1]">
            {dash.debt.initialAmount > 0 ? formatRatio(dash.debt.progress) : "빚 없음"}
          </p>
        </div>
        <div className="px-3">
          <p className="text-[10.5px] font-semibold text-[#8B95A1]">부업 수익</p>
          <p className="mt-1 text-[15px] font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
            {money(dash.monthSideIncome, hide)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8B95A1]">이번 달</p>
        </div>
      </div>
      <NetWorthChart history={dash.netWorthHistory} hide={hide} />
      <Card className="flex items-center justify-between py-3">
        <p className="text-[12.5px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
          고정 구독료 합계
        </p>
        <p className="text-[15px] font-extrabold tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
          {money(dash.subscriptionMonthly, hide)}
          <span className="ml-1 text-[11px] font-medium text-[#8B95A1]">/월</span>
        </p>
      </Card>
      <div className="py-3">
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
      <div className="grid grid-cols-2 divide-x divide-[#E5E8EB] border-b border-[#E5E8EB] py-3 dark:divide-[#1E2632] dark:border-[#1E2632]">
        <div className="pr-3">
          <p className="text-[12px] font-medium text-[#8B95A1]">이번 주</p>
          <p className="mt-1 text-[18px] font-extrabold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">{money(dash.weekExpense, hide)}</p>
          {dash.budgetActive ? (
            <p className="mt-1 text-[11px] leading-4 text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
          ) : null}
        </div>
        <div className="pl-3">
          <p className="text-[12px] font-medium text-[#8B95A1]">이번 달</p>
          <p className="mt-1 text-[18px] font-extrabold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">{money(dash.monthExpense, hide)}</p>
        </div>
      </div>
      <div className={cn("grid divide-x divide-[#E5E8EB] border-b border-[#E5E8EB] py-3 dark:divide-[#1E2632] dark:border-[#1E2632]", dash.monthIncome > 0 ? "grid-cols-3" : "grid-cols-1")}>
        {dash.monthIncome > 0 ? (
          <>
            <div className="px-3">
              <p className="text-[11px] font-medium text-[#8B95A1]">총 수입</p>
              <p className="mt-1 text-[15px] font-bold tabular-nums tone-text-ok">
                +{money(dash.monthIncome, hide)}
              </p>
            </div>
            <div className="px-3">
              <p className="text-[11px] font-medium text-[#8B95A1]">부업·기타 수입</p>
              <p className="mt-1 text-[15px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(dash.monthOtherIncome, hide)}
              </p>
            </div>
          </>
        ) : null}
        <div className="px-3">
          <p className="text-[11px] font-medium text-[#8B95A1]">카드 결제</p>
          <p className="mt-1 text-[15px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">{money(dash.cardDueTotal, hide)}</p>
        </div>
      </div>
      <Card>
        <p className="text-[12px] text-[#8B95A1]">지난주 대비</p>
        <p
          className={cn(
            "mt-1 text-[18px] font-bold",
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
          <p className="text-[14px] font-bold">카드별 소비</p>
          <p className="text-[13px] font-semibold">
            {money(dash.cardMonthTotal, hide)} · 결제 {money(dash.cardDueTotal, hide)}
          </p>
        </div>
        <CardSpendList dash={dash} hide={hide} />
      </Card>
      {dash.budgetActive ? (
      <Card>
        <p className="text-[12px] text-[#8B95A1]">소비 진단</p>
        <p className={cn("mt-1 text-[18px] font-bold", spendTone)}>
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
                <span className="font-semibold">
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
        <p className="mb-3 text-[14px] font-bold">이번 달 항목 비율</p>
        <div className="space-y-2.5">
          {monthByCat.length === 0 ? (
            <p className="text-[13px] text-[#8B95A1]">아직 지출이 없습니다.</p>
          ) : (
            monthByCat.map((c) => (
              <div key={c.id}>
                <div className="mb-1 flex justify-between text-[13px]">
                  <span>{c.name}</span>
                  <span className="font-semibold">
                    {money(c.spent, hide)} · {Math.round((c.spent / total) * 100)}%
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#27303D]">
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
        <p className="mb-1 text-[14px] font-bold">이번 달 저축 기록</p>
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
          className="mt-3 h-10 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
                <span className="font-semibold">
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
        <p className="flex items-center gap-1.5 text-[14px] font-bold">
          <TrendingUp className="size-4 text-[var(--ledger-accent-text)]" />
          순자산 꺾은선
        </p>
        <span className="text-[10.5px] font-medium text-[#8B95A1]">
          (저금통+저축) − (빚+카드값)
        </span>
      </div>
      <p className="mt-2 text-[24px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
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
            <stop offset="0%" stopColor="#22C55E" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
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
          className="dark:stroke-[#27303D]"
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
              stroke="#22C55E"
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
              fill="#22C55E"
              stroke="#ffffff"
              strokeWidth="2"
              className="dark:stroke-[#161B24]"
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
        <div className="mt-2 grid grid-cols-4 divide-x divide-[#F2F4F6] border-t border-[#F2F4F6] pt-2 text-center dark:divide-[#1E2632] dark:border-[#1E2632]">
          {(
            [
              { label: "저금통", value: latest.jars },
              { label: "저축", value: latest.savings },
              { label: "남은 빚", value: latest.debt },
              { label: "카드값", value: latest.card },
            ] as const
          ).map((item) => (
            <div key={item.label} className="px-1">
              <p className="text-[9.5px] font-medium text-[#8B95A1]">{item.label}</p>
              <p className="mt-0.5 text-[10.5px] font-bold tabular-nums text-[#191F28] dark:text-[#E8EDF2]">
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
        <div className="rounded-[14px] border border-dashed border-[#CFD6DE] bg-white px-4 py-4 dark:border-[#3A4350] dark:bg-[#161B24]">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-extrabold tracking-tight">COTD 영수증</p>
            <Receipt className="size-4 text-[var(--ledger-accent-text)]" />
          </div>
          <p className="mt-1 text-[11px] text-[#8B95A1]">{dash.monthLabel}</p>
          <ul className="mt-3 space-y-2 border-t border-dashed border-[#E5E8EB] pt-3 dark:border-[#27303D]">
            {rows.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="text-[#6B7684]">{row.label}</span>
                <span className={cn("font-bold tabular-nums text-[#191F28] dark:text-[#E8EDF2]", row.tone)}>
                  {row.value}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-dashed border-[#E5E8EB] pt-2.5 text-center text-[10.5px] font-semibold text-[#8B95A1] dark:border-[#27303D]">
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
  onAddPhoto,
  onDeletePhoto,
  onPhotoError,
  onSaveMilestoneLabels,
  onLogout,
}: {
  dash: Dashboard;
  hide: boolean;
  dark: boolean;
  onDark: (next: boolean) => void;
  onSave: (body: Record<string, unknown>) => void;
  onOpenCard: (id: string) => void;
  onAddCard: () => void;
  onAddPhoto: (dataUrl: string) => Promise<PostResult | null>;
  onDeletePhoto: (id: string) => Promise<PostResult | null>;
  onPhotoError: (message: string) => void;
  onSaveMilestoneLabels: (labels: Record<string, string>) => void;
  onLogout: () => void;
}) {
  const [minimizeToTray, setMinimizeToTray] = useState(isMinimizeToTrayEnabled);
  const [uploading, setUploading] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cards = dash.cards ?? [];
  const photos = dash.cheerPhotos ?? [];
  const [splitDebt, setSplitDebt] = useState(String(dash.settings.sideSplitDebt));
  const [splitJar1, setSplitJar1] = useState(String(dash.settings.sideSplitJar1));
  const [splitJar2, setSplitJar2] = useState(String(dash.settings.sideSplitJar2));
  const [milestoneLabels, setMilestoneLabels] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const item of mergeMilestones(dash.settings.milestoneLabels)) {
      init[String(item.amount)] = item.label;
    }
    return init;
  });
  const milestoneLabelsKey = JSON.stringify(dash.settings.milestoneLabels);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSplitDebt(String(dash.settings.sideSplitDebt));
    setSplitJar1(String(dash.settings.sideSplitJar1));
    setSplitJar2(String(dash.settings.sideSplitJar2));
  }, [dash.settings.sideSplitDebt, dash.settings.sideSplitJar1, dash.settings.sideSplitJar2]);

  useEffect(() => {
    const init: Record<string, string> = {};
    for (const item of mergeMilestones(JSON.parse(milestoneLabelsKey) as Record<string, string>)) {
      init[String(item.amount)] = item.label;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMilestoneLabels(init);
  }, [milestoneLabelsKey]);

  const splitValues = [Number(splitDebt), Number(splitJar1), Number(splitJar2)];
  const splitSum = splitValues.reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
  const splitValid =
    splitValues.every((n) => Number.isInteger(n) && n >= 0 && n <= 100) && splitSum === 100;

  async function handlePhotoFile(file: File | undefined) {
    if (!file || uploading) return;
    if (photos.length >= MAX_CHEER_PHOTOS) {
      onPhotoError("응원 사진은 10장까지 보관할 수 있습니다.");
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await fileToCheerPhotoDataUrl(file);
      if (dataUrl.length > MAX_CHEER_PHOTO_DATA_URL_LENGTH) {
        throw new Error("사진 용량이 너무 큽니다.");
      }
      await onAddPhoto(dataUrl);
    } catch (err) {
      onPhotoError(err instanceof Error ? err.message : "사진을 추가하지 못했습니다.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handlePhotoDelete(id: string) {
    if (deletingPhotoId) return;
    setDeletingPhotoId(id);
    await onDeletePhoto(id);
    setDeletingPhotoId(null);
  }

  return (
    <div className="space-y-0">
      <Card>
        <p className="mb-2 text-[14px] font-bold">예산·월급 배분 시작 월</p>
        <div className="flex items-center gap-2">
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
            className="min-w-0 flex-1"
          />
        </div>
        <p className="mt-2 text-[11.5px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
          {dash.budgetActive
            ? `${monthKeyLabel(dash.settings.budgetStartMonth)}부터 적용 중`
            : `${monthKeyLabel(dash.settings.budgetStartMonth)} 1일부터 적용`}
        </p>
      </Card>

      <Card>
        <p className="text-[14px] font-bold">부업 수입 자동 분배 비율</p>
        <p className="mt-1 text-[11.5px] text-[#8B95A1]">
          빚 갚기 · 원필이 저금통 · 여행 저금통에 나눌 비율 (합계 100%)
        </p>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <Field label="빚 %">
            <Input
              value={splitDebt}
              onChange={(e) => setSplitDebt(e.target.value.replace(/\D/g, "").slice(0, 3))}
              inputMode="numeric"
              className="h-10 rounded-lg text-[13px]"
            />
          </Field>
          <Field label="원필이 %">
            <Input
              value={splitJar1}
              onChange={(e) => setSplitJar1(e.target.value.replace(/\D/g, "").slice(0, 3))}
              inputMode="numeric"
              className="h-10 rounded-lg text-[13px]"
            />
          </Field>
          <Field label="여행 %">
            <Input
              value={splitJar2}
              onChange={(e) => setSplitJar2(e.target.value.replace(/\D/g, "").slice(0, 3))}
              inputMode="numeric"
              className="h-10 rounded-lg text-[13px]"
            />
          </Field>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p
            className={cn(
              "text-[11.5px] font-semibold",
              splitValid ? "tone-text-ok" : "tone-text-over",
            )}
          >
            합계 {splitSum}%{splitValid ? " · OK" : " · 100%로 맞춰 주세요"}
          </p>
          <Button
            type="button"
            size="sm"
            disabled={!splitValid}
            className="shrink-0 rounded-lg bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
            onClick={() =>
              onSave({
                sideSplitDebt: Number(splitDebt),
                sideSplitJar1: Number(splitJar1),
                sideSplitJar2: Number(splitJar2),
              })
            }
          >
            비율 저장
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[14px] font-bold">참음 도감 문구</p>
            <p className="mt-1 text-[11.5px] text-[#8B95A1]">
              3만~100만 단계 이름을 직접 바꿔요
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 text-[12px] font-semibold text-[#8B95A1]"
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
            <div key={item.amount} className="flex items-center gap-2">
              <span className="w-[52px] shrink-0 text-[11.5px] font-semibold tabular-nums text-[#6B7684]">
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
                className="h-9 rounded-lg text-[12.5px]"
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
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[14px] font-bold">카드 관리</p>
          <button
            type="button"
            className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]"
            onClick={onAddCard}
          >
            + 카드 추가
          </button>
        </div>
        {cards.length === 0 ? (
          <button
            type="button"
            className="w-full rounded-2xl bg-white px-3.5 py-3 text-left text-[12px] text-[#8B95A1] dark:bg-[#1B222D]"
            onClick={onAddCard}
          >
            아직 카드가 없어요. 첫 카드를 추가해 보세요.
            <span className="ml-1 font-semibold text-[var(--ledger-accent-text)]">추가 →</span>
          </button>
        ) : (
          <div className="space-y-2">
            {cards.map((card) => {
              const spend = dash.cardSpend.find((item) => item.cardId === card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onOpenCard(card.id)}
                  className="flex w-full items-start justify-between gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#1B222D]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: card.color }}
                      />
                      <span className="truncate">{card.name}</span>
                      {!card.active ? (
                        <span className="rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-bold text-[#8B95A1] dark:bg-[#1B222D]">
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
                      {spend ? ` · 이번 달 ${money(spend.spent, hide)}` : ""}
                    </span>
                    <BenefitTags benefit={card.benefit} className="mt-1.5" />
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold text-[var(--ledger-accent-text)]">편집</span>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[14px] font-bold">응원 사진</p>
          <span className="text-[11.5px] font-semibold text-[#8B95A1]">
            {photos.length}/{MAX_CHEER_PHOTOS}
          </span>
        </div>
        <div className={photos.length > 0 ? "grid grid-cols-3 gap-2" : ""}>
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="relative aspect-square overflow-hidden rounded-2xl bg-white dark:bg-[#1B222D]"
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
                "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#D8DEE5] bg-white text-[11.5px] font-semibold text-[#8B95A1] dark:border-[#27303D] dark:bg-[#1B222D]",
                photos.length > 0 ? "aspect-square" : "w-full py-6",
                uploading && "pointer-events-none opacity-60",
              )}
            >
              <ImagePlus className="size-5" />
              {uploading ? "추가 중" : "사진 추가"}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => void handlePhotoFile(e.target.files?.[0])}
              />
            </label>
          ) : null}
        </div>
      </Card>

      <Card>
        <p className="mb-3 text-[14px] font-bold">주 시작 요일</p>
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                onSave({ weekStartDay: idx });
              }}
              className={cn(
                "rounded-xl py-2 text-[12px] font-semibold",
                dash.settings.weekStartDay === idx
                  ? "bg-[var(--ledger-accent-strong)] text-white"
                  : "bg-white text-[#4E5968] dark:bg-[#1B222D]",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <div className="space-y-3">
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
      </Card>
      <Button type="button" variant="outline" className="my-4 h-11 w-full rounded-xl" onClick={onLogout}>
        로그아웃
      </Button>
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
    // Reset when the sheet opens for a card, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cardId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={card ? card.name : "카드 추가"}>
      <ModalShell title={card ? card.name : "카드 추가"} onClose={onClose}>
        {spend ? (
          <>
            <div className="rounded-3xl bg-[#F7F9FA] px-4 py-4 dark:bg-[#1B222D]">
              <p className="text-[12px] font-medium text-[#8B95A1]">이번 달 사용</p>
              <p className="mt-1 text-[28px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(spend.spent, hide)}
              </p>
              {spend.expectedIncluded > 0 ? (
                <p className="mt-1.5 text-[11.5px] font-medium text-[#8B95A1]">
                  결제 예정액 {money(spend.expectedIncluded, hide)} 포함
                </p>
              ) : null}
              {spend.billingDay > 0 ? (
                <p className="mt-2 text-[13px] font-semibold tabular-nums text-[#3D7EA6]">
                  {spend.billingDay}일 결제 {money(spend.dueAmount, hide)}
                  {spend.dueManual ? " · 직접 입력" : " · 지난달 사용"}
                  {spend.prepaidDeduction > 0
                    ? ` · 선결제 ${money(spend.prepaidDeduction, hide)} 차감`
                    : ""}
                </p>
              ) : null}
              {spend.performanceTarget > 0 ? (
                <p
                  className={cn(
                    "mt-1.5 text-[13px] font-semibold",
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
            <TxList
              items={items}
              hide={hide}
              onEdit={onEdit}
              emptyTitle="이 카드로 쓴 내역이 아직 없어요"
            />
            <Button
              type="button"
              className="h-11 w-full rounded-2xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
              className="min-h-[84px] w-full resize-none rounded-2xl border border-transparent bg-[#F7F9FA] px-3.5 py-2.5 text-[14px] leading-5 font-medium tracking-tight text-[#191F28] transition-[border-color,background-color] outline-none placeholder:font-normal placeholder:text-[#B0B8C1] focus-visible:border-[var(--ledger-accent)] focus-visible:bg-white focus-visible:ring-3 focus-visible:ring-[#22C55E]/20 dark:bg-[#1B222D] dark:text-[#F2F4F6] dark:placeholder:text-[#6B7684]"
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
        <div className="rounded-2xl bg-[#F7F9FA] px-4 py-3 dark:bg-[#1B222D]">
          <ToggleSwitch
            label="결제 예정액을 이번 달 사용·실적에 포함"
            checked={includeExpectedBill}
            onChange={setIncludeExpectedBill}
          />
        </div>
        <Button
          type="button"
          className="h-11 w-full rounded-2xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
          className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
          className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
          onClick={() => {
            onSave({
              salaryAmount: parseManWonInput(salary) ?? 0,
              savingsAmount: parseManWonInput(savings) ?? 0,
              existingSavingsAmount: parseManWonInput(existing) ?? 0,
              existingSavingsNote: existingNote,
              investName,
              investAmount: parseManWonInput(invest) ?? 0,
              emergencyAmount: parseManWonInput(emergency) ?? 0,
              payday: Number(payday) || 25,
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
  categoryId: string | "new" | null;
  dash: Dashboard;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
}) {
  const category = dash.categories.find((item) => item.id === categoryId) ?? null;
  const [name, setName] = useState("");
  const [limit, setLimit] = useState("");
  const [bucket, setBucket] = useState<FoodBucket | "">("");

  useEffect(() => {
    if (!open) return;
    const current = dash.categories.find((item) => item.id === categoryId) ?? null;
    setName(current?.name ?? "");
    setLimit(toManWonInput(current?.weeklyLimit || 0));
    setBucket(current?.foodBucket ?? "");
    // Reset when the sheet opens for a category, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, categoryId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={category ? category.name : "항목 추가"}>
      <ModalShell title={category ? category.name : "항목 추가"} onClose={onClose}>
        <Field label="항목 이름">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 간식" />
        </Field>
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
                  "rounded-xl py-2 text-[12px] font-semibold",
                  bucket === opt.id
                    ? "bg-[var(--ledger-accent-strong)] text-white"
                    : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D]",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
          onClick={() => {
            onAction(
              category
                ? {
                    action: "update_category",
                    id: category.id,
                    name,
                    weeklyLimit: parseManWonInput(limit) ?? 0,
                    foodBucket: bucket || null,
                  }
                : {
                    action: "add_category",
                    name,
                    weeklyLimit: parseManWonInput(limit) ?? 0,
                    foodBucket: bucket || null,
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
        <p className="text-[13px] font-bold">고정비</p>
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
        <p className="pt-2 text-[13px] font-bold">구독</p>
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
  const [reward, setReward] = useState(false);
  const [excluded, setExcluded] = useState(false);
  const [resellBuy, setResellBuy] = useState(false);
  const [cardId, setCardId] = useState("");
  const [installmentMonths, setInstallmentMonths] = useState(1);
  const [txDate, setTxDate] = useState(date);
  const [moreOpen, setMoreOpen] = useState(false);
  const cats = dash.categories.filter((c) => c.kind === type);
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const parsedAmount = parseWonInput(amount) ?? 0;

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setAmount(formatWonInput(String(editing.amount)));
      setMemo(editing.memo);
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
    setReward(false);
    setExcluded(false);
    setResellBuy(false);
    setInstallmentMonths(1);
    setTxDate(date);
    const first = dash.categories.find((c) =>
      income
        ? c.kind === "income" && (!initialIncomeName || c.name === initialIncomeName)
        : c.kind === "expense",
    );
    setCategoryId(first?.id ?? dash.categories.find((c) => c.kind === (income ? "income" : "expense"))?.id ?? "");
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
    const first = dash.categories.find((c) => c.kind === next);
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
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1B222D]">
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
                "rounded-xl py-2 text-[13px] font-semibold transition-colors",
                type === item.id
                  ? "bg-white text-[#191F28] shadow-sm dark:bg-[#1B222D] dark:text-[#F2F4F6]"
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
          />
        ) : null}
        <WonInput value={amount} onChange={setAmount} placeholder="금액" />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        {type === "expense" && !editing ? (
          <div className="border-y border-[#E5E8EB] py-2.5 dark:border-[#1E2632]">
            <ToggleSwitch
              label="리셀 매입"
              checked={resellBuy}
              onChange={setResellBuy}
            />
            <p className="mt-1 text-[11px] leading-4 text-[#8B95A1]">
              생활비·예산에서는 빼고 카드 사용·실적에는 넣어요. 판매하면 순수익만 정산해요.
            </p>
          </div>
        ) : null}
        {!(type === "expense" && resellBuy && !editing) ? (
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                categoryId === c.id
                  ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#111418]"
                  : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
              )}
            >
              <CategoryBadge name={c.name} small />
              {c.name}
            </button>
          ))}
        </div>
        ) : null}
        <Input
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder={
            type === "income"
              ? "어디서 들어왔는지"
              : resellBuy && !editing
                ? "품목명 (예: 한정판 스니커즈)"
                : "사용처"
          }
        />
        {moreOpen ? (
          <>
            {type === "expense" && activeCards.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCardId("")}
                  className={cn(
                    "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                    cardId === ""
                      ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#111418]"
                      : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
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
                      "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                      cardId === card.id
                        ? "text-white"
                        : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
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
                          "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                          installmentMonths === opt.months
                            ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#111418]"
                            : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1B222D] dark:text-[#C5CDD6]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {installmentMonths > 1 && parsedAmount > 0 ? (
                    <p className="mt-1.5 text-[11.5px] font-medium text-[#8B95A1] tabular-nums">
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
            className="px-1 text-left text-[12px] font-semibold text-[#8B95A1]"
            onClick={() => setMoreOpen(true)}
          >
            날짜, 카드, 할부, 정산 제외 더보기
          </button>
        )}
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-2xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
                    title: memo.trim() || "리셀 매입",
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
            className="w-full text-center text-[13px] font-semibold text-[#F04452]"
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
  const expenseCats = dash.categories.filter((c) => c.kind === "expense");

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
                "mt-1 text-[16px] font-bold",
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
            className="h-11 rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
                    ? "border-[var(--ledger-accent)] bg-[var(--ledger-accent-soft)]"
                    : "border-[#E5E8EB] bg-white dark:border-[#27303D] dark:bg-[#1B222D]",
                )}
              >
                <span className="block text-[13px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
                  {opt.label}
                </span>
                {opt.hint ? (
                  <span className="shrink-0 text-[10.5px] font-medium text-[#8B95A1]">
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
          className="h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
            <p className="text-[15px] font-bold text-[#191F28] dark:text-[#E8EDF2]">
              원필이의 한마디
            </p>
            <button
              type="button"
              aria-label="닫기"
              className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F2F4F6] dark:hover:bg-[#1B222D]"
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
                  <p className="flex items-center gap-1 text-[11.5px] font-bold text-[#E91E8C] dark:text-[#FF8BC4]">
                    <Sparkles className="size-3" />
                    원필이 한마디
                  </p>
                  <p className="mt-1 text-[18px] leading-tight font-extrabold tracking-tight text-[#191F28] dark:text-[#FCE7F0]">
                    {pink.title}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[15px] leading-snug font-bold text-[#E91E8C] dark:text-[#FF8BC4]">
                {pink.message}
              </p>
              {pink.detail ? (
                <p className="mt-1.5 text-[12px] font-medium text-[#6B7684] dark:text-[#C9B2C0]">
                  {pink.detail}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              className="mt-3 h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
  const [pending, setPending] = useState(false);
  const photos = dash.cheerPhotos ?? [];
  const photo = photos.length > 0 ? (photos[photoIndex % photos.length] ?? null) : null;
  const summary = useMemo(() => summarizeDay(dash.todayItems), [dash.todayItems]);
  const cheer = cheerForSpend(dash.todayExpense);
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
            <p className="text-[17px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
              오늘의 소비
            </p>
            <p className="mt-0.5 text-[11.5px] font-medium text-[#8B95A1]">
              {formatKoreanDate(dash.today)}
            </p>
          </div>
          <button
            type="button"
            aria-label="닫기"
            className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F2F4F6] dark:hover:bg-[#1B222D]"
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
                    aria-label="다른 사진"
                    title="다른 사진 보기"
                    className="absolute right-0 bottom-0 z-10 grid size-7 place-items-center rounded-full bg-white text-[#8B95A1] shadow-[0_2px_8px_rgba(25,31,40,0.12)] ring-1 ring-black/[0.06] transition-colors hover:text-[#E91E8C] dark:bg-[#252B36] dark:text-[#A3AEB9] dark:ring-white/[0.08] dark:hover:text-[#FF8BC4]"
                    onClick={() =>
                      setPhotoIndex((index) => (index + 1) % photos.length)
                    }
                  >
                    <RefreshCw className="size-3.5" />
                  </button>
                ) : null}
              </div>
              <div className="min-w-0 flex-1 text-center">
                <p className="text-[13px] leading-snug font-extrabold tracking-tight text-[#E91E8C] dark:text-[#FF8BC4]">
                  원필이의 오늘 소비 평가
                </p>
                {cheer.zeroDay ? (
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-[10.5px] font-bold text-[#E91E8C] ring-1 ring-[#FFD6E4] dark:bg-[#1A1216]/70 dark:text-[#FF8BC4] dark:ring-[#5C3048]/60">
                    <Sparkles className="size-3" />
                    무지출 데이 달성!
                  </span>
                ) : null}
                <p className="mt-1.5 text-[20px] leading-tight font-extrabold tracking-tight text-[#191F28] dark:text-[#FCE7F0]">
                  {cheer.message}
                </p>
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

          <div className="mt-3 rounded-[22px] bg-[#F7F9FA] p-4 dark:bg-[#1B222D]">
            <div className="flex items-baseline justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                  오늘 총 지출
                </span>
                <span className="text-[22px] leading-none font-extrabold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                  {money(dash.todayExpense, hide)}
                </span>
              </div>
              {summary.excludedCount > 0 ? (
                <p className="mt-1 text-right text-[11px] font-medium text-[#8B95A1]">
                  통계 제외 {summary.excludedCount}건 · {money(summary.excludedTotal, hide)}
                </p>
              ) : null}

            {summary.categories.length > 0 ? (
              <ul className="mt-3 space-y-1.5 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#27303D]">
                {summary.categories.map((cat) => (
                  <li
                    key={cat.categoryId}
                    className="flex items-center justify-between gap-2 text-[12.5px]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: cat.color }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                      {money(cat.amount, hide)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {summary.topExpense ? (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#27303D]">
                <span className="flex min-w-0 items-baseline gap-1 text-[12.5px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                  <span className="shrink-0">가장 큰 지출</span>
                  <span className="min-w-0 truncate font-medium text-[#8B95A1]">
                    {summary.topExpense.categoryName}
                    {summary.topExpense.memo ? ` · ${summary.topExpense.memo}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                  {money(summary.topExpense.amount, hide)}
                </span>
              </div>
            ) : null}

            {dash.budgetActive ? (
              <p className="mt-3 border-t border-dashed border-[#E5E8EB] pt-2.5 text-[12.5px] font-semibold text-[#4E5968] dark:border-[#27303D] dark:text-[#C5CDD6]">
                이번 주 남은 생활비{" "}
                <span
                  className={cn(
                    "font-bold tabular-nums",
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
              <p className="text-center text-[11.5px] font-semibold text-[#8B95A1]">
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
              className="mt-3 h-11 w-full rounded-xl bg-[var(--ledger-primary)] text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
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
