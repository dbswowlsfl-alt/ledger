"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Heart,
  ImagePlus,
  Minus,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  SunMedium,
  Trash2,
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
  type CardSpend,
  type CategorySpend,
  type Dashboard,
  type FoodBucket,
  type SavingsGoal,
  type Transaction,
} from "@/lib/ledger-types";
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
            <span className="grid size-10 place-items-center rounded-full bg-[#E5F6EE] text-[12px] font-bold text-[#1F9D6A]">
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
                          className="grid size-6 place-items-center rounded-full text-[#B0B8C1] hover:bg-[#F4F5F7]"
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
                          className="grid size-6 place-items-center rounded-full text-[#B0B8C1] hover:bg-[#F4F5F7]"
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
                  onAdd={() => {
                    setTxCardId(null);
                    setTxEdit(null);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                  onBuy={() => setBuyOpen(true)}
                  onResist={() => setResistOpen(true)}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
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
                  className="h-11 rounded-full bg-[#1F9D6A] px-4 text-white shadow-md hover:bg-[#178556]"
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
                  className="ledger-toast pointer-events-auto flex max-w-full items-center gap-2.5 rounded-2xl bg-[#191F28] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_10px_30px_rgba(25,31,40,0.25)] dark:bg-[#F2F4F6] dark:text-[#191F28]"
                >
                  <span className="truncate">{toast.message}</span>
                  {toast.undoId ? (
                    <button
                      type="button"
                      className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-bold text-[#8EE0B8] dark:bg-black/10 dark:text-[#178556]"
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
                        if (item.id === "stats" || item.id === "settings") {
                          setViewDate(todayKeyKst());
                        }
                      }}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-semibold",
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
                  busy={busy}
                  onClose={() => {
                    clearError();
                    setResistOpen(false);
                  }}
                  onSubmit={async (amount, memo) => {
                    const next = await run(() =>
                      postLedger({ action: "add_resist", amount, memo, date: viewDate }, viewDate),
                    );
                    if (next) setResistOpen(false);
                  }}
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
          className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] dark:hover:bg-[#1C212B]"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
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
      <div className="flex flex-wrap gap-1.5">
        {PREPAID_SOURCE_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onChange(value === chip ? "" : chip)}
            className={cn(
              "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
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
    "h-9 rounded-xl bg-white/10 px-2 text-[12px] font-semibold text-white whitespace-nowrap transition-colors enabled:hover:bg-white/20 enabled:active:bg-white/25 disabled:opacity-35 dark:bg-black/[0.06] dark:text-[#191F28] dark:enabled:hover:bg-black/10";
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
        <span className="text-[12px] font-bold tabular-nums text-white dark:text-[#191F28]">
          {count}건 선택
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="text-[12px] font-semibold text-white/60 dark:text-[#191F28]/60"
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
          className="h-11 w-full rounded-2xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
            className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F8FA] px-4 py-3 text-left text-[14px] font-semibold text-[#4E5968] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1C212B] dark:text-[#C5CDD6]"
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
              className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F8FA] px-4 py-3 text-left text-[14px] font-bold text-[#191F28] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1C212B] dark:text-[#F2F4F6]"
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
          className="h-10 rounded-xl bg-[#F2F4F6] text-[13px] font-semibold text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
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
        className="flex h-10 items-center justify-center rounded-xl bg-[#F2F4F6] text-[16px] font-bold text-[#8B95A1] dark:bg-[#1C212B]"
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
        className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#E5E8EB] bg-white px-3.5 py-2.5 text-left transition-colors hover:bg-[#F7F8FA] dark:border-[#2A303C] dark:bg-[#1C212B] dark:hover:bg-[#20252f]"
        onClick={onGoSettings}
      >
        <span className="text-[12px] text-[#8B95A1]">
          아직 등록한 카드가 없어요
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-[#1F9D6A]">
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
          className="shrink-0 text-[11px] font-semibold text-[#1F9D6A]"
          onClick={onGoSettings}
        >
          설정에서 관리
        </button>
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-2">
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
                "min-w-[164px] shrink-0 rounded-2xl border-2 border-transparent px-3.5 py-3 text-left transition-colors",
                active
                  ? "border-[#1F9D6A] bg-white shadow-[0_2px_10px_rgba(31,157,106,0.16)] dark:bg-[#1C212B]"
                  : "bg-[#F7F8FA] ring-1 ring-inset ring-black/[0.04] dark:bg-[#1C212B] dark:ring-white/[0.05]",
              )}
              onClick={() => onToggle(card.cardId)}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: card.color }}
                />
                <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                  {card.name}
                </span>
                {active ? (
                  <span className="shrink-0 rounded-full tone-soft-ok px-1.5 py-0.5 text-[10px] font-bold">
                    선택됨
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 text-[19px] leading-none font-extrabold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
                {money(card.spent, hide)}
              </p>
              <p className="mt-1 text-[11px] text-[#8B95A1]">이번 달 사용</p>
              {card.monthLimit > 0 ? (
                <div className="mt-1.5">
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
                    <span className={cn("font-bold", toneText(tone))}>
                      {formatRatio(card.ratio)}
                    </span>
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-[10.5px] text-[#8B95A1]">한도 없음</p>
              )}
              {card.performanceTarget > 0 ? (
                <p
                  className={cn(
                    "mt-1 text-[10.5px] font-semibold",
                    card.performanceMet ? "tone-text-ok" : "text-[#8B95A1]",
                  )}
                >
                  {card.performanceMet
                    ? "실적 충족"
                    : `실적 ${formatRatio(card.performanceRatio)}`}
                </p>
              ) : null}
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
        <p className="text-[13px] font-medium text-[#8B95A1]">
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
                        ? "border-[#1F9D6A] bg-[#1F9D6A] text-white"
                        : "border-[#D7DCE1] bg-white text-transparent dark:border-[#3A414D] dark:bg-[#171A21]",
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
                    {item.isReward ? (
                      <span className="shrink-0 rounded-full bg-[#FFF4E5] px-1.5 py-0.5 text-[10px] font-bold text-[#C9842A]">
                        보상
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#8B95A1]">
                    {subParts.length > 0 ? (
                      <span className="truncate">{subParts.join(" · ")}</span>
                    ) : null}
                    {item.type === "expense" && item.prepaid ? (
                      <span className="shrink-0 rounded-full bg-[#E9F2FC] px-1.5 py-0.5 text-[10px] font-bold text-[#2C6BA8] dark:bg-[#16283D] dark:text-[#98C5F3]">
                        {item.prepaidSource
                          ? `선결제 · ${item.prepaidSource}`
                          : "선결제"}
                      </span>
                    ) : null}
                    {item.type === "expense" && item.installmentMonths > 1 ? (
                      <span className="shrink-0 rounded-full bg-[#F2ECFB] px-1.5 py-0.5 text-[10px] font-bold text-[#6C4CA8] dark:bg-[#2A213D] dark:text-[#C9B2F3]">
                        {item.installmentMonths}개월 할부
                        {hide
                          ? ""
                          : ` · 월 ${formatManWon(firstInstallmentAmount(item.amount, item.installmentMonths))}`}
                      </span>
                    ) : null}
                    {item.excludedFromBudget ? (
                      <span className="shrink-0 rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-bold text-[#8B95A1] dark:bg-[#171A21]">
                        제외
                      </span>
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
      className="flex w-full items-center justify-between gap-3 rounded-xl bg-white px-3 py-2.5 text-left dark:bg-[#171A21]"
    >
      <span>
        <span className="block text-[13px] font-semibold">{label}</span>
        {hint ? <span className="block text-[11px] text-[#8B95A1]">{hint}</span> : null}
      </span>
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[11px] font-bold",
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
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#1F9D6A]/40 group-focus-visible:ring-offset-2 dark:group-focus-visible:ring-[#3DBE86]/40 dark:group-focus-visible:ring-offset-[#171A21]",
          checked ? "bg-[#1F9D6A] dark:bg-[#3DBE86]" : "bg-[#D7DCE1] dark:bg-[#3A414D]",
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

function GoalsPane({
  dash,
  hide,
  goals,
  emergencyRatio,
  onAction,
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
  onBuy,
  onResist,
}: {
  dash: Dashboard;
  hide: boolean;
  goals: SavingsGoal[];
  emergencyRatio: number;
  onAction: (body: Record<string, unknown>) => void;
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
  onBuy: () => void;
  onResist: () => void;
}) {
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
            className="py-1 text-[12px] font-semibold text-[#1F9D6A]"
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
            className="mt-2 text-[12px] font-semibold text-[#1F9D6A]"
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
            className="py-1 text-[12px] font-semibold text-[#1F9D6A]"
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
                  <span className="font-semibold text-[#1F9D6A]">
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
            className="py-1 text-[12px] font-semibold text-[#1F9D6A]"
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
          className="flex w-full items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#171A21]"
          onClick={onOpenBills}
        >
          <span className="text-[12px] text-[#8B95A1]">고정비와 구독을 관리하거나 추가해요</span>
          <span className="shrink-0 text-[12px] font-semibold text-[#1F9D6A]">관리</span>
        </button>
      </AccordionSection>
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
        <span className="text-[14px] font-extrabold text-[#1F9D6A]">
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
          className="min-h-[96px] w-full resize-none rounded-2xl border border-[#E5E8EB] bg-white px-3.5 py-3 text-[13px] leading-5 font-medium text-[#191F28] outline-none placeholder:text-[#B0B8C1] focus-visible:border-[#1F9D6A] focus-visible:ring-3 focus-visible:ring-[#1F9D6A]/15 dark:border-[#2A303C] dark:bg-[#171A21] dark:text-[#F2F4F6]"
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
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
  onMore,
}: {
  dash: Dashboard;
  date: string;
  onSubmit: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onSaved: (message: string, undoId?: string) => void;
  onMore: () => void;
}) {
  const expenseCats = dash.categories.filter((c) => c.kind === "expense");
  const incomeCats = dash.categories.filter((c) => c.kind === "income");
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const [mode, setMode] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id ?? "");
  const [memo, setMemo] = useState("");
  const [cardId, setCardId] = useState(() => lastCardId(dash));
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [smsOpen, setSmsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [quickExpanded, setQuickExpanded] = useState(false);
  const presets = frequentPresets(dash.recentItems ?? dash.monthItems);
  const hideAmounts = dash.settings.hideAmounts;
  const effectiveDate = dateOverride ?? date;
  const cats = mode === "income" ? incomeCats : expenseCats;

  function switchMode(next: "expense" | "income") {
    if (next === mode) return;
    setMode(next);
    const list = next === "income" ? incomeCats : expenseCats;
    if (!list.some((c) => c.id === categoryId)) {
      setCategoryId(list[0]?.id ?? "");
    }
  }

  function collapse() {
    setQuickExpanded(false);
    setMode("expense");
    if (!expenseCats.some((c) => c.id === categoryId)) {
      setCategoryId(expenseCats[0]?.id ?? "");
    }
  }

  async function save(
    nextAmount: number,
    nextCategory: string,
    nextMemo: string,
    reward = false,
    nextCardId: string | null = cardId || null,
  ) {
    if (nextAmount <= 0 || !nextCategory || saving) return;
    const isIncome = mode === "income";
    const categoryName =
      cats.find((c) => c.id === nextCategory)?.name ?? (isIncome ? "수입" : "지출");
    setSaving(true);
    try {
      const result = await onSubmit({
        action: "add_tx",
        date: effectiveDate,
        type: mode,
        amount: nextAmount,
        categoryId: nextCategory,
        cardId: isIncome ? "" : (nextCardId ?? ""),
        memo: nextMemo,
        isReward: !isIncome && reward,
        excludedFromBudget: false,
        prepaid: false,
        prepaidSource: "",
        installmentMonths: 1,
      });
      if (!result) return;
      if (!isIncome && typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, nextCardId ?? "");
      }
      setAmount("");
      setMemo("");
      setDateOverride(null);
      setQuickExpanded(false);
      setMode("expense");
      setCategoryId(expenseCats[0]?.id ?? "");
      const amountText = hideAmounts ? "••••" : formatWon(nextAmount);
      onSaved(
        `${categoryName} ${isIncome ? "+" : ""}${amountText} 저장했어요`,
        result.createdId,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[14px] font-bold">바로 기록</p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="flex items-center gap-1 text-[12px] font-semibold text-[#1F9D6A]"
            onClick={() => setSmsOpen(true)}
          >
            <ClipboardPaste className="size-3.5" />
            문자 붙여넣기
          </button>
          <button
            type="button"
            className="text-[12px] font-semibold text-[#8B95A1]"
            onClick={onMore}
          >
            더보기
          </button>
        </div>
      </div>
      {mode === "expense" && presets.length > 0 ? (
        <div className="-mx-0.5 mt-2 flex flex-nowrap gap-1.5 overflow-x-auto px-0.5 pb-0.5">
          {presets.map((item) => (
            <button
              key={`${item.categoryId}-${item.amount}-${item.memo}`}
              type="button"
              disabled={saving}
              className="shrink-0 whitespace-nowrap rounded-full bg-[#F2F4F6] px-3 py-1.5 text-[12px] font-semibold text-[#4E5968] disabled:opacity-60 dark:bg-[#1C212B] dark:text-[#C5CDD6]"
              onClick={() => void save(item.amount, item.categoryId, item.memo, item.isReward)}
            >
              {item.categoryName} {formatWon(item.amount)}
              {item.memo ? ` · ${item.memo}` : ""}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex items-center gap-1.5">
        <div
          className={cn(
            "flex h-11 min-w-0 flex-1 items-center gap-1 rounded-xl border bg-[#F2F4F6] px-3 transition-colors dark:bg-[#171A21]",
            quickExpanded
              ? "border-[#1F9D6A] ring-3 ring-[#1F9D6A]/15 dark:border-[#3DBE86] dark:ring-[#3DBE86]/20"
              : "border-transparent",
          )}
        >
          <input
            value={amount}
            onChange={(e) => setAmount(formatWonInput(e.target.value))}
            onFocus={() => setQuickExpanded(true)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void save(parseWonInput(amount) ?? 0, categoryId, memo);
            }}
            placeholder="금액"
            inputMode="numeric"
            aria-label="금액"
            className="min-w-0 flex-1 bg-transparent text-[15px] font-bold tracking-tight tabular-nums text-[#191F28] outline-none placeholder:font-medium placeholder:text-[#B0B8C1] dark:text-[#F2F4F6] dark:placeholder:text-[#6B7684]"
          />
          <span className="shrink-0 text-[13px] font-semibold text-[#8B95A1]">원</span>
        </div>
        {quickExpanded ? (
          <button
            type="button"
            aria-label="입력칸 접기"
            title="접기"
            className="grid h-11 w-10 shrink-0 place-items-center rounded-xl bg-[#F2F4F6] text-[#8B95A1] dark:bg-[#1C212B]"
            onClick={collapse}
          >
            <ChevronDown className="size-4 rotate-180" />
          </button>
        ) : (
          <button
            type="button"
            className="flex h-11 shrink-0 items-center gap-0.5 rounded-xl bg-[#F2F4F6] px-2.5 text-[12px] font-semibold text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
            onClick={() => setQuickExpanded(true)}
          >
            <Plus className="size-3.5" />
            입력
          </button>
        )}
        <Button
          type="button"
          disabled={saving}
          className="h-11 shrink-0 rounded-xl bg-[#1F9D6A] px-4 text-white hover:bg-[#178556]"
          onClick={() => void save(parseWonInput(amount) ?? 0, categoryId, memo)}
        >
          저장
        </Button>
      </div>
      <div
        className={cn(
          "grid transition-all duration-200 ease-out",
          quickExpanded ? "mt-2.5 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
        aria-hidden={!quickExpanded}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
              {(
                [
                  { id: "expense" as const, label: "지출" },
                  { id: "income" as const, label: "수입 (+)" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  tabIndex={quickExpanded ? undefined : -1}
                  onClick={() => switchMode(item.id)}
                  className={cn(
                    "rounded-xl py-2 text-[12.5px] font-semibold transition-colors",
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
            <QuickAmountButtons amount={amount} onAdd={setAmount} />
            <div className="grid grid-cols-3 gap-1.5">
              {cats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  tabIndex={quickExpanded ? undefined : -1}
                  onClick={() => setCategoryId(c.id)}
                  className={cn(
                    "flex h-9 items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-semibold",
                    categoryId === c.id
                      ? "bg-[#191F28] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                  )}
                >
                  <CategoryBadge name={c.name} small />
                  {c.name}
                </button>
              ))}
            </div>
            <Input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder={mode === "income" ? "어디서 들어왔는지" : "사용처"}
              tabIndex={quickExpanded ? undefined : -1}
            />
            {mode === "expense" && activeCards.length > 0 ? (
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-[11px] font-medium text-[#8B95A1]">카드</span>
                <select
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  tabIndex={quickExpanded ? undefined : -1}
                  className="h-9 min-w-0 flex-1 rounded-xl border border-[#E5E8EB] bg-white px-2.5 text-[12px] font-semibold text-[#4E5968] dark:border-[#2A303C] dark:bg-[#171A21] dark:text-[#C5CDD6]"
                >
                  <option value="">카드 없음</option>
                  {activeCards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {dateOverride ? (
              <div className="flex items-center justify-between rounded-xl bg-[#F2F4F6] px-3 py-1.5 text-[11.5px] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]">
                <span>문자 날짜로 기록: {formatKoreanDateShort(dateOverride)}</span>
                <button
                  type="button"
                  className="font-semibold text-[#1F9D6A]"
                  onClick={() => setDateOverride(null)}
                >
                  오늘로
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {smsOpen ? (
        <SmsPasteModal
          dash={dash}
          defaultDate={date}
          onClose={() => setSmsOpen(false)}
          onApply={(parsed) => {
            setAmount(formatWonInput(String(parsed.amount)));
            setCategoryId(parsed.categoryId);
            if (parsed.memo) setMemo(parsed.memo);
            if (parsed.cardId) setCardId(parsed.cardId);
            setDateOverride(parsed.date && parsed.date !== date ? parsed.date : null);
            setSmsOpen(false);
            setQuickExpanded(true);
            onSaved(
              parsed.date && parsed.date !== date
                ? `문자에서 채웠어요 · 날짜 ${formatKoreanDateShort(parsed.date)}`
                : "문자에서 채웠어요",
            );
          }}
        />
      ) : null}
    </Card>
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
              className="shrink-0 rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-semibold text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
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
      <p className="text-[12px] font-medium text-[#8B95A1]">{label}</p>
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
            <span className="text-[13px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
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
          <HeroAmount label="이번 달 쓴 금액" amount={dash.monthExpense} hide={hide} />
          <HeroAmount label="오늘 쓴 금액" amount={dash.todayExpense} hide={hide} />
        </div>
        {warming ? (
          <span className="mt-0.5 shrink-0 rounded-full bg-[#F2F4F6] px-2 py-0.5 text-[10.5px] font-bold text-[#8B95A1] dark:bg-[#2A303C]">
            워밍업
          </span>
        ) : null}
      </div>

      {dash.monthIncome > 0 ? (
        <p className="mt-2 flex items-baseline gap-1.5 text-[12px] font-semibold text-[#8B95A1]">
          이번 달 수입{" "}
          <span className="text-[13px] font-bold tabular-nums tone-text-ok">
            +{money(dash.monthIncome, hide)}
          </span>
        </p>
      ) : null}

      <div className="mt-3.5 border-t border-[#F2F4F6] pt-3 dark:border-[#2A303C]">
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
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <div className="rounded-xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-medium text-[#8B95A1]">이번 주 예산</p>
                <p className="mt-0.5 text-[12.5px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                  {money(dash.weeklyLivingBudget, hide)}
                </p>
              </div>
              <div className="rounded-xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-medium text-[#8B95A1]">이번 주 마감</p>
                <p className="mt-0.5 text-[12.5px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                  {weekDday}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{formatKoreanDateShort(dash.weekEnd)}</p>
              </div>
              <div className="rounded-xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-medium text-[#8B95A1]">하루 권장</p>
                <p className={cn("mt-0.5 text-[12.5px] font-bold", toneText(weekTone))}>
                  {money(weekDaily, hide)}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{weekDaysLeft}일 남음</p>
              </div>
            </div>
            <p className="mt-2 text-[11.5px] font-medium text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#F2F4F6] pt-2 dark:border-[#2A303C]">
              <p className="min-w-0 truncate text-[11.5px] text-[#8B95A1]">
                이번 달 남은 생활비{" "}
                <b className="font-bold text-[#4E5968] dark:text-[#C5CDD6]">
                  {money(dash.livingLeft, hide)}
                </b>
              </p>
              <button
                type="button"
                className="shrink-0 text-[11.5px] font-semibold text-[#1F9D6A]"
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
              className="shrink-0 text-[12px] font-semibold text-[#1F9D6A]"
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

function TodayTab({
  dash,
  hide,
  onAdd,
  onBuy,
  onResist,
  onAction,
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
  onAdd: () => void;
  onBuy: () => void;
  onResist: () => void;
  onAction: (body: Record<string, unknown>) => void;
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
  const [bulkBusy, setBulkBusy] = useState(false);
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
  const activeColor = activeSpend?.color ?? activeCard?.color ?? "#1F9D6A";
  const activeBenefit = activeSpend?.benefit ?? activeCard?.benefit ?? "";
  const activeTotal = activeSpend
    ? activeSpend.spent
    : activeItems
        .filter((item) => !item.excludedFromBudget)
        .reduce((sum, item) => sum + item.amount, 0);

  const selectedItems = [...selectedIds]
    .map((id) => dash.monthItems.find((item) => item.id === id) ?? dash.todayItems.find((item) => item.id === id))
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
    <div className="space-y-3">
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
            onClick={() => {
              setPane(item.id);
              if (item.id !== "today" && selectMode) exitSelect();
            }}
            className={cn(
              "rounded-xl py-2 text-[13px] font-semibold",
              pane === item.id
                ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                : "text-[#8B95A1]",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {pane === "goals" ? (
        <GoalsPane
          dash={dash}
          hide={hide}
          goals={goals}
          emergencyRatio={emergencyRatio}
          onAction={onAction}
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
          onBuy={onBuy}
          onResist={onResist}
        />
      ) : (
        <>
          <TodayHero dash={dash} hide={hide} onOpenMoney={onOpenMoney} />

          <TodayCardStrip
            dash={dash}
            hide={hide}
            activeCardId={activeCardId}
            onToggle={(cardId) =>
              setActiveCardId((current) => (current === cardId ? null : cardId))
            }
            onGoSettings={onGoSettingsCards}
          />

          {activeCardId && activeBenefit ? (
            <BenefitTags benefit={activeBenefit} className="-mt-1 px-1" />
          ) : null}

          {activeCardId ? (
            <Card>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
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
                      className="rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-semibold text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
                      onClick={enterSelect}
                    >
                      선택
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="shrink-0 text-[12px] font-semibold text-[#1F9D6A]"
                    onClick={() => onOpenCardSettings(activeCardId)}
                  >
                    상세/편집
                  </button>
                </div>
              </div>
              {activeSpend && activeSpend.performanceTarget > 0 ? (
                <p
                  className={cn(
                    "mt-1.5 text-[11.5px] font-semibold",
                    activeSpend.performanceMet ? "tone-text-ok" : "text-[#8B95A1]",
                  )}
                >
                  {activeSpend.performanceMet
                    ? "실적 충족"
                    : `실적 ${compactMoney(activeSpend.performanceRemaining, hide)} 남음 · 하루 ${compactMoney(activeSpend.performanceDailyNeed, hide)}`}
                </p>
              ) : null}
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
                className="mt-2 text-[11.5px] font-semibold text-[#8B95A1]"
                onClick={() => setActiveCardId(null)}
              >
                필터 해제
              </button>
            </Card>
          ) : null}

          <QuickAdd
            key={dash.today}
            dash={dash}
            date={dash.today}
            onSubmit={onQuickAdd}
            onSaved={onQuickSaved}
            onMore={onAdd}
          />

          <div className="flex items-center justify-between pt-1">
            <p className="text-[14px] font-bold">오늘 기록</p>
            <div className="flex items-center gap-2">
              <p className="text-[13px] font-semibold">{money(dash.todayExpense, hide)}</p>
              {dash.todayItems.length > 0 && !selectMode ? (
                <button
                  type="button"
                  className="rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-semibold text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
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
                <span className="truncate text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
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
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1F9D6A] text-[14px] font-bold text-white shadow-[var(--ledger-shadow-btn)] transition-colors hover:bg-[#178556]"
              onClick={onOpenRecap}
            >
              <Moon className="size-4" />
              오늘 소비 마감하기
            </button>
          )}
        </>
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
    </div>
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
          className="grid size-8 place-items-center rounded-full hover:bg-[#F4F5F7]"
          onClick={() => onPick(addDaysKey(`${viewDate.slice(0, 7)}-01`, -1))}
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-[15px] font-bold">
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
          <p className="mt-1 text-[15px] font-bold text-[#1F9D6A]">{money(dash.monthIncome, hide)}</p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">나감</p>
          <p className="mt-1 text-[15px] font-bold">{money(dash.monthExpense, hide)}</p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">부수익</p>
          <p className="mt-1 text-[15px] font-bold">{money(dash.monthSideIncome, hide)}</p>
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
                "flex min-h-[58px] flex-col items-center rounded-xl px-0.5 py-1 hover:bg-[#F7F8FA]",
                info?.overLimit ? "tone-ring-over" : "",
              )}
            >
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full text-[12px] font-semibold",
                  selected
                    ? "bg-[#1F9D6A] text-white dark:bg-[#3DBE86]"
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
                <span className="text-[9px] font-medium text-[#1F9D6A]">
                  {hide ? "•" : "+" + Math.round(info.income / 1000) + "천"}
                </span>
              ) : null}
              <span className="mt-0.5 flex gap-0.5">
                {info?.payday ? <span className="size-1.5 rounded-full bg-[#1F9D6A]" /> : null}
                {info?.cardDue ? <span className="size-1.5 rounded-full bg-[#3D7EA6]" /> : null}
                {info?.bill ? <span className="size-1.5 rounded-full bg-[#C9842A]" /> : null}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-[#8B95A1]">초록 월급 · 파랑 카드 결제 · 주황 고정비·구독</p>
      {monthPay.adjusted ? (
        <p className="text-[11px] font-semibold text-[#1F9D6A]">
          월급날 {paydayHint(dash.settings, monthPay.actualDate, true)}
        </p>
      ) : null}
      <Card>
        <p className="mb-2 text-[14px] font-bold">{formatKoreanDate(viewDate)}</p>
        {byDate.get(viewDate)?.payday ? (
          <p className="mb-2 text-[12px] font-semibold text-[#1F9D6A]">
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
      <CategoryDonut slices={monthSlices} hide={hide} />
      <MonthFlow dash={dash} hide={hide} onOpenCalendar={onOpenCalendar} />
      <div className="grid grid-cols-2 gap-2">
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 주</p>
          <p className="mt-1 text-[18px] font-bold">{money(dash.weekExpense, hide)}</p>
          {dash.budgetActive ? (
            <p className="mt-1 text-[11px] leading-4 text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
          ) : null}
        </Card>
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 달</p>
          <p className="mt-1 text-[18px] font-bold">{money(dash.monthExpense, hide)}</p>
        </Card>
      </div>
      <div className={cn("grid gap-2", dash.monthIncome > 0 ? "grid-cols-3" : "grid-cols-1")}>
        {dash.monthIncome > 0 ? (
          <>
            <Card>
              <p className="text-[11px] text-[#8B95A1]">총 수입</p>
              <p className="mt-1 text-[15px] font-bold tabular-nums tone-text-ok">
                +{money(dash.monthIncome, hide)}
              </p>
            </Card>
            <Card>
              <p className="text-[11px] text-[#8B95A1]">부업·기타 수입</p>
              <p className="mt-1 text-[15px] font-bold tabular-nums">
                {money(dash.monthOtherIncome, hide)}
              </p>
            </Card>
          </>
        ) : null}
        <Card>
          <p className="text-[11px] text-[#8B95A1]">카드 결제</p>
          <p className="mt-1 text-[15px] font-bold tabular-nums">{money(dash.cardDueTotal, hide)}</p>
        </Card>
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
          className="mt-3 h-10 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
    </div>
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
  onLogout: () => void;
}) {
  const [minimizeToTray, setMinimizeToTray] = useState(isMinimizeToTrayEnabled);
  const [uploading, setUploading] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cards = dash.cards ?? [];
  const photos = dash.cheerPhotos ?? [];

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
    <div className="space-y-3">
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
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[14px] font-bold">카드 관리</p>
          <button
            type="button"
            className="shrink-0 text-[12px] font-semibold text-[#1F9D6A]"
            onClick={onAddCard}
          >
            + 카드 추가
          </button>
        </div>
        {cards.length === 0 ? (
          <button
            type="button"
            className="w-full rounded-2xl bg-white px-3.5 py-3 text-left text-[12px] text-[#8B95A1] dark:bg-[#171A21]"
            onClick={onAddCard}
          >
            아직 카드가 없어요. 첫 카드를 추가해 보세요.
            <span className="ml-1 font-semibold text-[#1F9D6A]">추가 →</span>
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
                  className="flex w-full items-start justify-between gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#171A21]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: card.color }}
                      />
                      <span className="truncate">{card.name}</span>
                      {!card.active ? (
                        <span className="rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-bold text-[#8B95A1] dark:bg-[#1C212B]">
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
                  <span className="shrink-0 text-[12px] font-semibold text-[#1F9D6A]">편집</span>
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
              className="relative aspect-square overflow-hidden rounded-2xl bg-white dark:bg-[#171A21]"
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
                "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#D8DEE5] bg-white text-[11.5px] font-semibold text-[#8B95A1] dark:border-[#2A303C] dark:bg-[#171A21]",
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
                  ? "bg-[#1F9D6A] text-white"
                  : "bg-white text-[#4E5968] dark:bg-[#171A21]",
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
      <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={onLogout}>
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
            <div className="rounded-3xl bg-[#F7F8FA] px-4 py-4 dark:bg-[#1C212B]">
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
              className="h-11 w-full rounded-2xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
              className="min-h-[84px] w-full resize-none rounded-2xl border border-transparent bg-[#F7F8FA] px-3.5 py-2.5 text-[14px] leading-5 font-medium tracking-tight text-[#191F28] transition-[border-color,background-color] outline-none placeholder:font-normal placeholder:text-[#B0B8C1] focus-visible:border-[#1F9D6A] focus-visible:bg-white focus-visible:ring-3 focus-visible:ring-[#1F9D6A]/15 dark:bg-[#1C212B] dark:text-[#F2F4F6] dark:placeholder:text-[#6B7684] dark:focus-visible:border-[#3DBE86] dark:focus-visible:ring-[#3DBE86]/20"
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
          className="h-11 w-full rounded-2xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
                    ? "bg-[#1F9D6A] text-white"
                    : "bg-[#F4F5F7] text-[#4E5968] dark:bg-[#1C212B]",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
  const [cardId, setCardId] = useState("");
  const [prepaid, setPrepaid] = useState(false);
  const [prepaidSource, setPrepaidSource] = useState("");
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
      setPrepaid(editing.prepaid);
      setPrepaidSource(editing.prepaidSource);
      setInstallmentMonths(editing.installmentMonths);
      setTxDate(editing.date);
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
    setPrepaid(false);
    setPrepaidSource("");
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
      setPrepaid(false);
      setPrepaidSource("");
      setInstallmentMonths(1);
      setReward(false);
    }
  }

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={editing ? "기록 수정" : "기록 추가"}>
      <ModalShell title={editing ? "기록 수정" : "기록 추가"} onClose={onClose}>
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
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
          />
        ) : null}
        <WonInput value={amount} onChange={setAmount} placeholder="금액" />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                categoryId === c.id
                  ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                  : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
              )}
            >
              <CategoryBadge name={c.name} small />
              {c.name}
            </button>
          ))}
        </div>
        <Input
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder={type === "income" ? "어디서 들어왔는지" : "사용처"}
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
                      "rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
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
            {type === "expense" ? (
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
                            ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                            : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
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
                <div className="rounded-2xl bg-[#F7F8FA] px-4 py-3 dark:bg-[#1C212B]">
                  <ToggleSwitch label="선결제" checked={prepaid} onChange={setPrepaid} />
                  {prepaid ? (
                    <div className="mt-3">
                      <PrepaidSourcePicker
                        value={prepaidSource}
                        onChange={setPrepaidSource}
                      />
                    </div>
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
          </>
        ) : (
          <button
            type="button"
            className="px-1 text-left text-[12px] font-semibold text-[#8B95A1]"
            onClick={() => setMoreOpen(true)}
          >
            날짜, 카드, 할부, 선결제 더보기
          </button>
        )}
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-2xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
          onClick={() => {
            if (type === "expense") {
              window.localStorage.setItem(LAST_CARD_KEY, cardId);
            }
            void onSubmit({
              date: txDate,
              type,
              amount: parsedAmount,
              categoryId,
              cardId: type === "expense" ? cardId : "",
              memo,
              isReward: type === "expense" && reward,
              excludedFromBudget: excluded,
              prepaid: type === "expense" && prepaid,
              prepaidSource: type === "expense" && prepaid ? prepaidSource.trim() : "",
              installmentMonths: type === "expense" ? installmentMonths : 1,
            });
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
            className="h-11 rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (amount: number, memo: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  useEffect(() => {
    if (!open) return;
    setAmount("");
    setMemo("");
  }, [open]);
  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="참은 기록">
      <ModalShell title="참은 소비" onClose={onClose}>
        <WonInput value={amount} onChange={setAmount} placeholder="참은 금액" />
        <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모" />
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
          onClick={() => void onSubmit(parseWonInput(amount) ?? 0, memo)}
        >
          기록
        </Button>
      </ModalShell>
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

          <div className="mt-3 rounded-[22px] bg-[#F7F8FA] p-4 dark:bg-[#1C212B]">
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
              <ul className="mt-3 space-y-1.5 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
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
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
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
              <p className="mt-3 border-t border-dashed border-[#E5E8EB] pt-2.5 text-[12.5px] font-semibold text-[#4E5968] dark:border-[#2A303C] dark:text-[#C5CDD6]">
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
              className="mt-3 h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
