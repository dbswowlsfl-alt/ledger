"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Pin,
  Plus,
  Search,
  Settings,
  SunMedium,
  X,
} from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { AuthGate } from "@/components/auth-gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon, formatWonInput, parseWonInput } from "@/lib/money";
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
  formatKoreanDate,
  formatKoreanDateShort,
  todayKeyKst,
  weekdayIndex,
} from "@/lib/time";
import { cn } from "@/lib/utils";

type Tab = "today" | "calendar" | "stats" | "settings";
type PostResult = Dashboard & { createdId?: string };
type ToastState = { key: number; message: string; undoId?: string };
const QUICK_AMOUNTS = [10000, 50000, 100000] as const;

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const LAST_CARD_KEY = "ledger-last-card";
const BUCKET_OPTIONS: Array<{ id: FoodBucket | ""; label: string }> = [
  { id: "", label: "식비 아님" },
  { id: "meal", label: "밥" },
  { id: "drink", label: "카페음료" },
];
function detectFramed(): boolean {
  if (typeof window === "undefined") return false;
  return (
    isLedgerPopupMode() ||
    isLedgerDesktop() ||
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
  if (tone === "over") return "text-[#F04452]";
  if (tone === "warn") return "text-[#C9842A]";
  return "text-[#1F9D6A]";
}

function toneFill(tone: MeterTone): string {
  if (tone === "over") return "#F04452";
  if (tone === "warn") return "#E0A100";
  return "#1F9D6A";
}

function dailyAllowance(left: number, today: string, end: string): number {
  if (left <= 0) return 0;
  return Math.floor(left / Math.max(1, daysInclusive(today, end)));
}

function statusClass(status: CategorySpend["status"]): string {
  if (status === "over") return "text-[#F04452]";
  if (status === "warn") return "text-[#C9842A]";
  return "text-[#1F9D6A]";
}

function barClass(status: CategorySpend["status"]): string {
  if (status === "over") return "bg-[#F04452]";
  if (status === "warn") return "bg-[#E0A100]";
  return "bg-[#1F9D6A]";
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
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<Tab>("today");
  const [viewDate, setViewDate] = useState<string | null>(null);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const hide = dash?.settings.hideAmounts ?? false;

  const showToast = useCallback((message: string, undoId?: string) => {
    setToast({ key: Date.now(), message, undoId });
  }, []);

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
          setError(err instanceof Error ? err.message : "불러오지 못했습니다.");
          setMounted(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [viewDate, authed]);

  async function run(action: () => Promise<PostResult>): Promise<PostResult | null> {
    if (!viewDate || busy) return null;
    setBusy(true);
    try {
      const next = await action();
      setDash(next);
      setError(null);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장하지 못했습니다.");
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

  if (!mounted || !viewDate) {
    return (
      <AuthGate framed={framed}>
        <div className="flex min-h-full flex-1 items-center justify-center bg-[#F4F5F7]">
          <div className="h-9 w-9 animate-pulse rounded-full bg-[#E5E8EB]" />
        </div>
      </AuthGate>
    );
  }

  const desktop = isLedgerDesktop();

  return (
    <AuthGate framed={framed}>
      <div
        className={cn(
          "relative flex min-h-full flex-1 items-center justify-center overflow-hidden",
          desktop ? "bg-transparent p-0" : framed ? "bg-white p-0" : "bg-[#F4F5F7] px-4 py-8",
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
                : framed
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
                  {framed ? (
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
                          if (framed) window.close();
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
              <div className="mx-5 mb-2 rounded-2xl bg-[#FFF1F1] px-3.5 py-2.5 text-[12px] text-[#F04452]">
                {error}
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-16">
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
                  onOpenCard={(id) => setCardSheet(id)}
                  onAddCard={() => setCardSheet("new")}
                  onOpenGoal={(id) => setGoalSheet(id)}
                  onAddGoal={() => setGoalSheet("new")}
                  onOpenMoney={() => setMoneyOpen(true)}
                  onOpenCategory={(id) => setCategorySheet(id)}
                  onAddCategory={() => setCategorySheet("new")}
                  onOpenBills={() => setBillsOpen(true)}
                  onQuickAdd={(body) => run(() => postLedger(body, viewDate))}
                  onQuickSaved={showToast}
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
                  dark={dark}
                  onDark={(next) => {
                    setDarkMode(next);
                    setDark(next);
                  }}
                  onSave={(body) =>
                    void run(() => postLedger({ action: "update_settings", ...body }, viewDate))
                  }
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
              <div className="pointer-events-none absolute inset-x-0 bottom-[84px] z-40 flex justify-center px-5">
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

            <nav className="shrink-0 border-t border-[#E5E8EB]/80 bg-white/90 px-3 pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] dark:border-[#2A303C] dark:bg-[#171A21]/90">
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
                    await run(() =>
                      postLedger(
                        txEdit
                          ? { action: "update_tx", id: txEdit.id, ...body }
                          : { action: "add_tx", ...body },
                        viewDate,
                      ),
                    );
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
                  onClose={() => setCardSheet(null)}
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
                  onClose={() => setGoalSheet(null)}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                />
                <MoneySheet
                  open={moneyOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => setMoneyOpen(false)}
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
                  onClose={() => setCategorySheet(null)}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                />
                <BillsSheet
                  open={billsOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => setBillsOpen(false)}
                  onAction={(body) => void run(() => postLedger(body, viewDate))}
                />
                <SearchSheet
                  open={searchOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => setSearchOpen(false)}
                  onEdit={(item) => {
                    setSearchOpen(false);
                    setTxEdit(item);
                    setTxCardId(item.cardId);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                />
                <BuyModal
                  open={buyOpen}
                  dash={dash}
                  hide={hide}
                  onClose={() => setBuyOpen(false)}
                  onBought={() => {
                    setBuyOpen(false);
                    setTxEdit(null);
                    setTxIncomeName(null);
                    setTxOpen(true);
                  }}
                  onResist={async (amount, memo) => {
                    await run(() =>
                      postLedger({ action: "add_resist", amount, memo, date: viewDate }, viewDate),
                    );
                    setBuyOpen(false);
                  }}
                />
                <ResistModal
                  open={resistOpen}
                  busy={busy}
                  onClose={() => setResistOpen(false)}
                  onSubmit={async (amount, memo) => {
                    await run(() =>
                      postLedger({ action: "add_resist", amount, memo, date: viewDate }, viewDate),
                    );
                    setResistOpen(false);
                  }}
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

function QuickAmountButtons({
  amount,
  onAdd,
}: {
  amount: string;
  onAdd: (next: string) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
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
    </div>
  );
}

function TodayCardStrip({
  dash,
  hide,
  onOpen,
  onAdd,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  const cards = dash.cardSpend ?? [];
  if (cards.length === 0) {
    return (
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 rounded-2xl bg-[#F7F8FA] px-3.5 py-2 text-left dark:bg-[#1C212B]"
        onClick={onAdd}
      >
        <span className="text-[12px] text-[#8B95A1]">
          카드를 추가하면 카드별 이번 달 사용액을 모아 보여요
        </span>
        <span className="shrink-0 text-[12px] font-semibold text-[#1F9D6A]">추가</span>
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      <p className="px-0.5 text-[11px] font-medium text-[#8B95A1]">이번 달 카드</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {cards.map((card) => {
          const tone =
            card.status === "over" ? "over" : card.status === "warn" ? "warn" : "green";
          return (
            <button
              key={card.cardId}
              type="button"
              className="flex min-w-0 items-center gap-1.5 rounded-full bg-[#F7F8FA] px-2.5 py-1.5 text-left dark:bg-[#1C212B]"
              onClick={() => onOpen(card.cardId)}
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: card.color }}
              />
              <span className="max-w-[92px] truncate text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                {card.name}
              </span>
              <span className="text-[12px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                {money(card.spent, hide)}
              </span>
              {card.monthLimit > 0 ? (
                <span className={cn("text-[11px] font-bold", toneText(tone))}>
                  {formatRatio(card.ratio)}
                </span>
              ) : null}
            </button>
          );
        })}
        {dash.unassignedCardSpend > 0 ? (
          <span className="flex items-center gap-1.5 rounded-full bg-[#F7F8FA] px-2.5 py-1.5 text-[12px] text-[#8B95A1] dark:bg-[#1C212B]">
            카드 없음
            <span className="font-semibold">{money(dash.unassignedCardSpend, hide)}</span>
          </span>
        ) : null}
      </div>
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
        <p className="text-[11px] text-[#C9842A]">주간 한도의 80%를 넘었습니다.</p>
      ) : null}
      {item.status === "over" ? (
        <p className="text-[11px] text-[#F04452]">이번 주 한도를 넘었습니다.</p>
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
}: {
  items: Transaction[];
  hide: boolean;
  onEdit?: (item: Transaction) => void;
  emptyTitle?: string;
  emptyHint?: string;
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
  return (
    <ul className="divide-y divide-[#E5E8EB] dark:divide-[#2A303C]">
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            onClick={() => onEdit?.(item)}
            disabled={!onEdit}
          >
            <CategoryBadge name={item.categoryName} />
            <span className="min-w-0">
              <p className="truncate text-[14px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                {item.categoryName}
                {item.isReward ? (
                  <span className="ml-1.5 rounded-full bg-[#FFF4E5] px-1.5 py-0.5 text-[10px] font-bold text-[#C9842A]">
                    보상
                  </span>
                ) : null}
              </p>
              <p className="truncate text-[12px] text-[#8B95A1]">
                {[item.memo || "사용처 없음", item.cardName, formatKoreanDateShort(item.date)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </span>
          </button>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "text-[14px] font-bold",
                item.type === "income" ? "text-[#1F9D6A]" : "text-[#191F28] dark:text-[#F2F4F6]",
              )}
            >
              {item.type === "income" ? "+" : "-"}
              {money(item.amount, hide)}
            </span>
          </div>
        </li>
      ))}
    </ul>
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

function Donut({
  ratio,
  tone,
  label,
}: {
  ratio: number;
  tone: MeterTone;
  label: string;
}) {
  const size = 108;
  const stroke = 11;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(1, Math.max(0, ratio));
  return (
    <div className="relative size-[108px] shrink-0">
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
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={toneFill(tone)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className={cn("text-[18px] font-extrabold", toneText(tone))}>{label}</span>
      </div>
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
      <p className="text-[13px] text-[#8B95A1]">
        카드를 추가하면 한도, 실적, 혜택이 여기에 모입니다.
      </p>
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
              {money(card.spent, hide)} / {money(card.monthLimit, hide)}
            </span>
            <span className={cn("font-bold", statusClass(card.status))}>
              {formatRatio(card.ratio)}
              {" · "}
              {card.remaining >= 0
                ? `${money(card.remaining, hide)} 남음`
                : `${money(Math.abs(card.remaining), hide)} 초과`}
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
                card.performanceMet ? "text-[#1F9D6A]" : "text-[#C9842A]",
              )}
            >
              {card.performanceMet
                ? "실적 충족"
                : `실적 ${money(card.performanceRemaining, hide)} 남음 · 하루 ${money(card.performanceDailyNeed, hide)}`}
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
        </p>
      ) : null}
      {card.benefit ? (
        <p className="truncate text-[12px] text-[#4E5968] dark:text-[#C5CDD6]">{card.benefit}</p>
      ) : null}
    </div>
  );
}

function CardGlance({
  dash,
  hide,
  onOpen,
  onAdd,
  embedded = false,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
  embedded?: boolean;
}) {
  const cards = dash.cardSpend ?? [];
  const body = cards.length === 0 ? (
    <button
      type="button"
      className="w-full text-left text-[13px] text-[#8B95A1]"
      onClick={onAdd}
    >
      카드를 추가하면 이번 달 쓴 금액이 여기에 모입니다.
    </button>
  ) : (
    <div className="space-y-2">
      {cards.map((card) => {
        const tone =
          card.status === "over" ? "over" : card.status === "warn" ? "warn" : "green";
        return (
          <button
            key={card.cardId}
            type="button"
            className="w-full rounded-2xl bg-white px-3 py-2.5 text-left dark:bg-[#171A21]"
            onClick={() => onOpen(card.cardId)}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-[14px] font-bold">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: card.color }}
                />
                <span className="truncate">{card.name}</span>
              </span>
              <span className="shrink-0 text-[16px] font-extrabold">
                {money(card.spent, hide)}
              </span>
            </div>
            {card.monthLimit > 0 ? (
              <>
                <div className="mt-1 flex items-center justify-between text-[12px] text-[#8B95A1]">
                  <span>
                    {card.remaining >= 0
                      ? `${money(card.remaining, hide)} 남음`
                      : `${money(Math.abs(card.remaining), hide)} 초과`}
                  </span>
                  <span className={cn("font-bold", toneText(tone))}>
                    {formatRatio(card.ratio)}
                  </span>
                </div>
                <div className="mt-1.5">
                  <ProgressBar value={card.spent} max={card.monthLimit} tone={tone} />
                </div>
              </>
            ) : (
              <p className="mt-1 text-[12px] text-[#8B95A1]">한도 없음</p>
            )}
            {card.performanceTarget > 0 ? (
              <p
                className={cn(
                  "mt-1 text-[12px] font-semibold",
                  card.performanceMet ? "text-[#1F9D6A]" : "text-[#C9842A]",
                )}
              >
                {card.performanceMet
                  ? "실적 충족"
                  : `실적 ${money(card.performanceRemaining, hide)} 남음 · ${card.performanceDaysLeft}일 · 하루 ${money(card.performanceDailyNeed, hide)}`}
              </p>
            ) : null}
            {card.billingDay > 0 ? (
              <p className="mt-1 text-[12px] font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                {card.billingDay}일 결제 {money(card.dueAmount, hide)}
              </p>
            ) : null}
          </button>
        );
      })}
      {dash.unassignedCardSpend > 0 ? (
        <div className="flex items-center justify-between px-1 text-[12px] text-[#8B95A1]">
          <span>카드 없음</span>
          <span className="font-semibold">{money(dash.unassignedCardSpend, hide)}</span>
        </div>
      ) : null}
    </div>
  );
  if (embedded) return body;
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[14px] font-bold">이번 달 카드</p>
        <button
          type="button"
          className="text-[12px] font-semibold text-[#1F9D6A]"
          onClick={onAdd}
        >
          추가
        </button>
      </div>
      {body}
    </Card>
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
  onOpenCard,
  onAddCard,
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
  onOpenCard: (id: string) => void;
  onAddCard: () => void;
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
          onOpenCard={onOpenCard}
        />
      </AccordionSection>

      <AccordionSection
        title="이번 달 카드"
        summary={cardCount > 0 ? money(dash.cardMonthTotal, hide) : "카드를 추가해 보세요"}
        action={
          <button
            type="button"
            className="py-1 text-[12px] font-semibold text-[#1F9D6A]"
            onClick={onAddCard}
          >
            추가
          </button>
        }
      >
        <CardGlance embedded dash={dash} hide={hide} onOpen={onOpenCard} onAdd={onAddCard} />
      </AccordionSection>

      <AccordionSection
        title="보상 소비"
        summary={`이번 주 ${money(dash.weekReward, hide)} · 참음 ${money(dash.weekResist, hide)}`}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-[12px] leading-5 text-[#8B95A1]">
            살까 고민되는 소비, 잠깐 짚어 보세요.
          </p>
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
          월급 · {dash.settings.payday}일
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
  const hasMonthExpense = dash.monthItems.some((item) => item.type === "expense");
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
      tone: delta > 0 ? "text-[#F04452]" : "text-[#1F9D6A]",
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

function recentPresets(items: Transaction[]): Transaction[] {
  const seen = new Set<string>();
  const presets: Transaction[] = [];
  for (const item of items) {
    if (item.type !== "expense") continue;
    const key = `${item.categoryId}|${item.amount}|${item.memo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    presets.push(item);
    if (presets.length >= 4) break;
  }
  return presets;
}

function lastCardId(dash: Dashboard): string {
  if (typeof window === "undefined") return "";
  const last = window.localStorage.getItem(LAST_CARD_KEY) ?? "";
  const cards = dash.cards ?? [];
  if (cards.some((card) => card.active && card.id === last)) return last;
  return cards.find((card) => card.active)?.id ?? "";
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
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id ?? "");
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);
  const presets = recentPresets(dash.recentItems ?? dash.monthItems);
  const hideAmounts = dash.settings.hideAmounts;

  async function save(
    nextAmount: number,
    nextCategory: string,
    nextMemo: string,
    reward = false,
  ) {
    if (nextAmount <= 0 || !nextCategory || saving) return;
    const categoryName = expenseCats.find((c) => c.id === nextCategory)?.name ?? "지출";
    setSaving(true);
    try {
      const result = await onSubmit({
        action: "add_tx",
        date,
        type: "expense",
        amount: nextAmount,
        categoryId: nextCategory,
        cardId: lastCardId(dash),
        memo: nextMemo,
        isReward: reward,
      });
      if (!result) return;
      setAmount("");
      setMemo("");
      const amountText = hideAmounts ? "••••" : formatWon(nextAmount);
      onSaved(`${categoryName} ${amountText} 저장했어요`, result.createdId);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[14px] font-bold">바로 기록</p>
        <button
          type="button"
          className="text-[12px] font-semibold text-[#1F9D6A]"
          onClick={onMore}
        >
          더보기
        </button>
      </div>
      {presets.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {presets.map((item) => (
            <button
              key={`${item.categoryId}-${item.amount}-${item.memo}`}
              type="button"
              disabled={saving}
              className="rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[12px] font-semibold text-[#4E5968] disabled:opacity-60 dark:bg-[#1C212B] dark:text-[#C5CDD6]"
              onClick={() => void save(item.amount, item.categoryId, item.memo, item.isReward)}
            >
              {item.categoryName} {formatWon(item.amount)}
              {item.memo ? ` · ${item.memo}` : ""}
            </button>
          ))}
        </div>
      ) : null}
      <Input
        value={amount}
        onChange={(e) => setAmount(formatWonInput(e.target.value))}
        placeholder="금액"
        inputMode="numeric"
      />
      <div className="mt-2">
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {expenseCats.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategoryId(c.id)}
            className={cn(
              "flex h-8 items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-semibold",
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
        className="mt-2"
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder="사용처"
      />
      <Button
        type="button"
        disabled={saving}
        className="mt-2 h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
        onClick={() => void save(parseWonInput(amount) ?? 0, categoryId, memo)}
      >
        저장
      </Button>
    </Card>
  );
}

function SearchSheet({
  open,
  dash,
  hide,
  onClose,
  onEdit,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onEdit: (item: Transaction) => void;
}) {
  const [query, setQuery] = useState("");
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

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="기록 검색">
      <div className="space-y-3 p-5">
        <div className="flex items-center justify-between">
          <p className="text-[16px] font-bold">기록 검색</p>
          <button type="button" onClick={onClose} className="text-[#8B95A1]">
            <X className="size-4" />
          </button>
        </div>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="사용처, 카테고리, 금액"
        />
        <TxList
          items={items.slice(0, 30)}
          hide={hide}
          onEdit={onEdit}
          emptyTitle={q ? "찾는 기록이 없어요" : "아직 기록이 없어요"}
          emptyHint={q ? "다른 검색어로 찾아보세요." : undefined}
        />
      </div>
    </AnimatedModal>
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
  onOpenCard,
  onAddCard,
  onOpenGoal,
  onAddGoal,
  onOpenMoney,
  onOpenCategory,
  onAddCategory,
  onOpenBills,
  onQuickAdd,
  onQuickSaved,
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
  onAddSalary: () => void;
  onAddSide: () => void;
  onOpenCard: (id: string) => void;
  onAddCard: () => void;
  onOpenGoal: (id: string) => void;
  onAddGoal: () => void;
  onOpenMoney: () => void;
  onOpenCategory: (id: string) => void;
  onAddCategory: () => void;
  onOpenBills: () => void;
}) {
  const [pane, setPane] = useState<"today" | "goals">("today");
  const goals = dash.savingsGoals ?? [];
  const monthTone = usedTone(dash.monthExpense, dash.livingBudget);
  const usedRatio =
    dash.livingBudget > 0 ? dash.monthExpense / dash.livingBudget : 0;
  const monthDays = Math.max(1, daysInclusive(dash.today, dash.monthEnd));
  const monthDaily = dailyAllowance(dash.livingLeft, dash.today, dash.monthEnd);
  const emergencyRatio =
    dash.emergencyTarget > 0 ? dash.settings.emergencySaved / dash.emergencyTarget : 0;
  const usageBadgeClass =
    monthTone === "over"
      ? "bg-[#FFE9EA] text-[#F04452]"
      : monthTone === "warn"
        ? "bg-[#FFF4E5] text-[#C9842A]"
        : "bg-[#E5F6EE] text-[#1F9D6A]";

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
            onClick={() => setPane(item.id)}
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
          onOpenCard={onOpenCard}
          onAddCard={onAddCard}
          onBuy={onBuy}
          onResist={onResist}
        />
      ) : (
        <>
          <Card>
            <div className="flex items-start justify-between gap-2">
              <p className="text-[12px] font-medium text-[#8B95A1]">이번 달 쓴 금액</p>
              {dash.livingBudget > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-bold",
                    usageBadgeClass,
                  )}
                >
                  {formatRatio(usedRatio)} 사용
                </span>
              ) : null}
            </div>
            <div className="mt-2 flex items-center gap-4">
              <Donut
                ratio={usedRatio}
                tone={monthTone}
                label={dash.livingBudget > 0 ? formatRatio(usedRatio) : "—"}
              />
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-[26px] font-extrabold tracking-tight",
                    dash.livingLeft < 0
                      ? "text-[#F04452]"
                      : "text-[#191F28] dark:text-[#F2F4F6]",
                  )}
                >
                  {money(dash.monthExpense, hide)}
                </p>
                <p className="mt-1 text-[12px] text-[#8B95A1]">
                  {dash.livingBudget > 0
                    ? `예산 ${money(dash.livingBudget, hide)}`
                    : "생활비 예산이 아직 없어요"}
                </p>
              </div>
            </div>
            {dash.livingBudget > 0 ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-white px-3 py-2.5 dark:bg-[#171A21]">
                  <p className="text-[11px] font-medium text-[#8B95A1]">남은 생활비</p>
                  <p
                    className={cn(
                      "mt-0.5 text-[17px] font-extrabold tracking-tight",
                      dash.livingLeft < 0
                        ? "text-[#F04452]"
                        : "text-[#191F28] dark:text-[#F2F4F6]",
                    )}
                  >
                    {dash.livingLeft < 0
                      ? `${money(Math.abs(dash.livingLeft), hide)} 초과`
                      : money(dash.livingLeft, hide)}
                  </p>
                </div>
                <div className="rounded-2xl bg-white px-3 py-2.5 dark:bg-[#171A21]">
                  <p className="text-[11px] font-medium text-[#8B95A1]">오늘 권장 예산</p>
                  <p
                    className={cn(
                      "mt-0.5 text-[17px] font-extrabold tracking-tight",
                      monthTone === "over" ? "text-[#F04452]" : "text-[#1F9D6A]",
                    )}
                  >
                    {money(monthDaily, hide)}
                  </p>
                  <p className="text-[10.5px] text-[#8B95A1]">{monthDays}일 남음</p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="mt-3 w-full rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#171A21]"
                onClick={onOpenMoney}
              >
                <p className="text-[12px] leading-5 font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                  월급 배분에서 생활비 예산을 정하면 남은 생활비와 오늘 권장 예산이 여기에 나와요.
                </p>
                <p className="mt-1 text-[12px] font-bold text-[#1F9D6A]">
                  월급 배분 설정하기 →
                </p>
              </button>
            )}
            {dash.livingBudget > 0 ? (
              <button
                type="button"
                className="mt-2.5 text-[12px] font-semibold text-[#1F9D6A]"
                onClick={onOpenMoney}
              >
                월급 배분 보기
              </button>
            ) : null}
          </Card>

          <TodayCardStrip dash={dash} hide={hide} onOpen={onOpenCard} onAdd={onAddCard} />

          <QuickAdd
            dash={dash}
            date={dash.today}
            onSubmit={onQuickAdd}
            onSaved={onQuickSaved}
            onMore={onAdd}
          />

          <div className="flex items-center justify-between pt-1">
            <p className="text-[14px] font-bold">오늘 기록</p>
            <p className="text-[13px] font-semibold">{money(dash.todayExpense, hide)}</p>
          </div>
          <TxList
            items={dash.todayItems}
            hide={hide}
            onEdit={onEdit}
            emptyTitle="오늘은 아직 기록이 없어요"
            emptyHint="위 '바로 기록'에서 첫 지출을 가볍게 남겨 보세요."
          />
        </>
      )}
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
                info?.overLimit ? "ring-1 ring-[#F04452]/40" : "",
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
      <Card>
        <p className="mb-2 text-[14px] font-bold">{formatKoreanDate(viewDate)}</p>
        {byDate.get(viewDate)?.payday ? (
          <p className="mb-2 text-[12px] font-semibold text-[#1F9D6A]">
            월급날 · 예정 {money(dash.settings.salaryAmount, hide)}
            {dash.salaryReceived ? ` · 들어옴 ${money(dash.monthSalaryIncome, hide)}` : ""}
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
        .filter((t) => t.type === "expense" && t.categoryId === c.id)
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
        .filter((t) => t.type === "expense" && t.categoryId === c.id)
        .reduce((s, t) => s + t.amount, 0),
    }))
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  const [saved, setSaved] = useState(
    formatWonInput(String(dash.thisMonthLog?.savedAmount || dash.settings.savingsAmount || "")),
  );
  const [invested, setInvested] = useState(
    formatWonInput(String(dash.thisMonthLog?.investAmount || dash.settings.investAmount || "")),
  );
  const [emergency, setEmergency] = useState(
    formatWonInput(
      String(dash.thisMonthLog?.emergencyAmount || dash.settings.emergencyAmount || ""),
    ),
  );
  const [memo, setMemo] = useState(dash.thisMonthLog?.memo ?? "");

  useEffect(() => {
    setSaved(
      formatWonInput(String(dash.thisMonthLog?.savedAmount || dash.settings.savingsAmount || "")),
    );
    setInvested(
      formatWonInput(String(dash.thisMonthLog?.investAmount || dash.settings.investAmount || "")),
    );
    setEmergency(
      formatWonInput(
        String(dash.thisMonthLog?.emergencyAmount || dash.settings.emergencyAmount || ""),
      ),
    );
    setMemo(dash.thisMonthLog?.memo ?? "");
  }, [dash.thisMonthLog, dash.settings.savingsAmount, dash.settings.investAmount, dash.settings.emergencyAmount]);

  const spendTone =
    dash.spendLevel === "hard" || dash.spendLevel === "tight"
      ? "text-[#F04452]"
      : dash.spendLevel === "ok"
        ? "text-[#C9842A]"
        : "text-[#1F9D6A]";

  return (
    <div className="space-y-3">
      <CategoryDonut slices={monthSlices} hide={hide} />
      <MonthFlow dash={dash} hide={hide} onOpenCalendar={onOpenCalendar} />
      <div className="grid grid-cols-2 gap-2">
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 주</p>
          <p className="mt-1 text-[18px] font-bold">{money(dash.weekExpense, hide)}</p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 달</p>
          <p className="mt-1 text-[18px] font-bold">{money(dash.monthExpense, hide)}</p>
        </Card>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Card>
          <p className="text-[11px] text-[#8B95A1]">들어옴</p>
          <p className="mt-1 text-[15px] font-bold text-[#1F9D6A]">{money(dash.monthIncome, hide)}</p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">부수익</p>
          <p className="mt-1 text-[15px] font-bold">{money(dash.monthSideIncome, hide)}</p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">카드 결제</p>
          <p className="mt-1 text-[15px] font-bold">{money(dash.cardDueTotal, hide)}</p>
        </Card>
      </div>
      <Card>
        <p className="text-[12px] text-[#8B95A1]">지난주 대비</p>
        <p
          className={cn(
            "mt-1 text-[18px] font-bold",
            weekDelta > 0 ? "text-[#F04452]" : "text-[#1F9D6A]",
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
        <Input value={saved} onChange={(e) => setSaved(formatWonInput(e.target.value))} />
        <label className="mt-2 mb-2 block text-[12px] text-[#8B95A1]">{dash.settings.investName}</label>
        <Input value={invested} onChange={(e) => setInvested(formatWonInput(e.target.value))} />
        <label className="mt-2 mb-2 block text-[12px] text-[#8B95A1]">비상금</label>
        <Input
          value={emergency}
          onChange={(e) => setEmergency(formatWonInput(e.target.value))}
        />
        <label className="mt-2 mb-2 block text-[12px] text-[#8B95A1]">메모</label>
        <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="선택" />
        <Button
          type="button"
          className="mt-3 h-10 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
          onClick={() =>
            onAction({
              action: "save_savings_log",
              periodKey: dash.periodKey,
              savedAmount: parseWonInput(saved) ?? 0,
              investAmount: parseWonInput(invested) ?? 0,
              emergencyAmount: parseWonInput(emergency) ?? 0,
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
  dark,
  onDark,
  onSave,
  onLogout,
}: {
  dash: Dashboard;
  dark: boolean;
  onDark: (next: boolean) => void;
  onSave: (body: Record<string, unknown>) => void;
  onLogout: () => void;
}) {
  const [minimizeToTray, setMinimizeToTray] = useState(isMinimizeToTrayEnabled);
  return (
    <div className="space-y-3">
      <Card>
        <p className="mb-2 text-[14px] font-bold">화면</p>
        <p className="text-[12px] leading-5 text-[#8B95A1]">
          월급, 한도, 카드, 목표는 오늘과 목표 화면에서 숫자를 누르면 바꿉니다.
        </p>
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

  useEffect(() => {
    if (!open) return;
    const current = (dash.cards ?? []).find((item) => item.id === cardId) ?? null;
    setName(current?.name ?? "");
    setLimit(formatWonInput(String(current?.monthLimit || "")));
    setPerf(formatWonInput(String(current?.performanceTarget || "")));
    setBenefit(current?.benefit ?? "");
    setBillingDay(current?.billingDay ? String(current.billingDay) : "");
    setStatement(formatWonInput(String(current?.statementAmount || "")));
    // Reset when the sheet opens for a card, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cardId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={card ? card.name : "카드 추가"}>
      <div className="space-y-3 p-5">
        <div className="flex items-center justify-between">
          <p className="text-[16px] font-bold">{card ? card.name : "카드 추가"}</p>
          <button type="button" onClick={onClose} className="text-[#8B95A1]">
            <X className="size-4" />
          </button>
        </div>
        {spend ? (
          <>
            <p className="text-[28px] font-extrabold tracking-tight">{money(spend.spent, hide)}</p>
            <p className="text-[12px] text-[#8B95A1]">이번 달 사용</p>
            {spend.billingDay > 0 ? (
              <p className="text-[13px] font-semibold text-[#3D7EA6]">
                {spend.billingDay}일 결제 {money(spend.dueAmount, hide)}
                {spend.dueManual ? " · 직접 입력" : " · 지난달 사용"}
              </p>
            ) : null}
            {spend.performanceTarget > 0 ? (
              <p
                className={cn(
                  "text-[13px] font-semibold",
                  spend.performanceMet ? "text-[#1F9D6A]" : "text-[#C9842A]",
                )}
              >
                {spend.performanceMet
                  ? "실적 충족"
                  : `실적 ${money(spend.performanceRemaining, hide)} 남음 · ${spend.performanceDaysLeft}일 · 하루 ${money(spend.performanceDailyNeed, hide)}`}
              </p>
            ) : null}
            {spend.monthLimit > 0 ? (
              <ProgressBar
                value={spend.spent}
                max={spend.monthLimit}
                tone={spend.status === "over" ? "over" : spend.status === "warn" ? "warn" : "green"}
              />
            ) : null}
            <TxList
              items={items}
              hide={hide}
              onEdit={onEdit}
              emptyTitle="이 카드로 쓴 내역이 아직 없어요"
            />
            <Button
              type="button"
              className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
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
            <Input
              value={limit}
              onChange={(e) => setLimit(formatWonInput(e.target.value))}
              inputMode="numeric"
            />
          </Field>
          <Field label="실적 기준">
            <Input
              value={perf}
              onChange={(e) => setPerf(formatWonInput(e.target.value))}
              inputMode="numeric"
            />
          </Field>
        </div>
        <Field label="혜택">
          <Input
            value={benefit}
            onChange={(e) => setBenefit(e.target.value)}
            placeholder="예: 카페 10%"
          />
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
            <Input
              value={statement}
              onChange={(e) => setStatement(formatWonInput(e.target.value))}
              placeholder="비우면 지난달"
              inputMode="numeric"
            />
          </Field>
        </div>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
          onClick={() => {
            onAction(
              card
                ? {
                    action: "update_card",
                    id: card.id,
                    name,
                    monthLimit: parseWonInput(limit) ?? 0,
                    performanceTarget: parseWonInput(perf) ?? 0,
                    benefit,
                    billingDay: Number(billingDay) || 0,
                    statementAmount: parseWonInput(statement) ?? 0,
                  }
                : {
                    action: "add_card",
                    name,
                    monthLimit: parseWonInput(limit) ?? 0,
                    performanceTarget: parseWonInput(perf) ?? 0,
                    benefit,
                    billingDay: Number(billingDay) || 0,
                    statementAmount: parseWonInput(statement) ?? 0,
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
            className="h-11 w-full rounded-xl text-[#F04452]"
            onClick={() => {
              onAction({ action: "delete_card", id: card.id });
              onClose();
            }}
          >
            삭제
          </Button>
        ) : null}
      </div>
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
    setTarget(formatWonInput(String(current?.targetAmount || "")));
    setSaved(formatWonInput(String(current?.savedAmount || "")));
    // Reset when the sheet opens for a goal, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, goalId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={goal ? goal.name : "저축 목표"}>
      <div className="space-y-3 p-5">
        <div className="flex items-center justify-between">
          <p className="text-[16px] font-bold">{goal ? goal.name : "저축 목표 추가"}</p>
          <button type="button" onClick={onClose} className="text-[#8B95A1]">
            <X className="size-4" />
          </button>
        </div>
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
          <Input
            value={target}
            onChange={(e) => setTarget(formatWonInput(e.target.value))}
            inputMode="numeric"
          />
        </Field>
        <Field label="지금까지 모은 금액">
          <Input
            value={saved}
            onChange={(e) => setSaved(formatWonInput(e.target.value))}
            inputMode="numeric"
          />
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
                    targetAmount: parseWonInput(target) ?? 0,
                    savedAmount: parseWonInput(saved) ?? 0,
                  }
                : {
                    action: "add_savings_goal",
                    name,
                    targetAmount: parseWonInput(target) ?? 0,
                    savedAmount: parseWonInput(saved) ?? 0,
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
      </div>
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
    setSalary(formatWonInput(String(dash.settings.salaryAmount || "")));
    setSavings(formatWonInput(String(dash.settings.savingsAmount || "")));
    setExisting(formatWonInput(String(dash.settings.existingSavingsAmount || "")));
    setExistingNote(dash.settings.existingSavingsNote);
    setInvestName(dash.settings.investName);
    setInvest(formatWonInput(String(dash.settings.investAmount || "")));
    setEmergency(formatWonInput(String(dash.settings.emergencyAmount || "")));
    setPayday(String(dash.settings.payday));
    setFoodMonth(formatWonInput(String(dash.settings.foodMonthLimit || "")));
    setEmergencyMonths(String(dash.settings.emergencyMonths));
    setEmergencySaved(formatWonInput(String(dash.settings.emergencySaved || "")));
    // Reset when the sheet opens, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="월급 배분">
      <div className="max-h-[78vh] space-y-3 overflow-y-auto p-5">
        <div className="flex items-center justify-between">
          <p className="text-[16px] font-bold">월급 배분</p>
          <button type="button" onClick={onClose} className="text-[#8B95A1]">
            <X className="size-4" />
          </button>
        </div>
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
          <Input value={salary} onChange={(e) => setSalary(formatWonInput(e.target.value))} inputMode="numeric" />
        </Field>
        <Field label="매달 저축">
          <Input value={savings} onChange={(e) => setSavings(formatWonInput(e.target.value))} inputMode="numeric" />
        </Field>
        <Field label="이미 빠지는 저축">
          <Input value={existing} onChange={(e) => setExisting(formatWonInput(e.target.value))} inputMode="numeric" />
        </Field>
        <Field label="이미 빠지는 저축 이름">
          <Input value={existingNote} onChange={(e) => setExistingNote(e.target.value)} placeholder="예: 청년 적금" />
        </Field>
        <Field label="매달 투자 이름">
          <Input value={investName} onChange={(e) => setInvestName(e.target.value)} />
        </Field>
        <Field label="매달 투자 금액">
          <Input value={invest} onChange={(e) => setInvest(formatWonInput(e.target.value))} inputMode="numeric" />
        </Field>
        <Field label="매달 비상금">
          <Input value={emergency} onChange={(e) => setEmergency(formatWonInput(e.target.value))} inputMode="numeric" />
        </Field>
        <Field label="월급날">
          <Input value={payday} onChange={(e) => setPayday(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" />
        </Field>
        <Field label="식비 한 달 한도">
          <Input
            value={foodMonth}
            onChange={(e) => setFoodMonth(formatWonInput(e.target.value))}
            placeholder="비우면 주간 식비 한도 × 4"
            inputMode="numeric"
          />
        </Field>
        <Field label="비상금 목표 개월">
          <Input
            value={emergencyMonths}
            onChange={(e) => setEmergencyMonths(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric"
          />
        </Field>
        <Field label="지금 모아 둔 비상금">
          <Input
            value={emergencySaved}
            onChange={(e) => setEmergencySaved(formatWonInput(e.target.value))}
            inputMode="numeric"
          />
        </Field>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
          onClick={() => {
            onSave({
              salaryAmount: parseWonInput(salary) ?? 0,
              savingsAmount: parseWonInput(savings) ?? 0,
              existingSavingsAmount: parseWonInput(existing) ?? 0,
              existingSavingsNote: existingNote,
              investName,
              investAmount: parseWonInput(invest) ?? 0,
              emergencyAmount: parseWonInput(emergency) ?? 0,
              payday: Number(payday) || 25,
              foodMonthLimit: parseWonInput(foodMonth) ?? 0,
              emergencyMonths: Number(emergencyMonths) || 3,
              emergencySaved: parseWonInput(emergencySaved) ?? 0,
            });
            onClose();
          }}
        >
          저장
        </Button>
      </div>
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
    setLimit(formatWonInput(String(current?.weeklyLimit || "")));
    setBucket(current?.foodBucket ?? "");
    // Reset when the sheet opens for a category, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, categoryId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={category ? category.name : "항목 추가"}>
      <div className="space-y-3 p-5">
        <div className="flex items-center justify-between">
          <p className="text-[16px] font-bold">{category ? category.name : "항목 추가"}</p>
          <button type="button" onClick={onClose} className="text-[#8B95A1]">
            <X className="size-4" />
          </button>
        </div>
        <Field label="항목 이름">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 간식" />
        </Field>
        <Field label="주간 한도">
          <Input
            value={limit}
            onChange={(e) => setLimit(formatWonInput(e.target.value))}
            inputMode="numeric"
          />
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
                    weeklyLimit: parseWonInput(limit) ?? 0,
                    foodBucket: bucket || null,
                  }
                : {
                    action: "add_category",
                    name,
                    weeklyLimit: parseWonInput(limit) ?? 0,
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
      </div>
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
      <div className="max-h-[78vh] space-y-3 overflow-y-auto p-5">
        <div className="flex items-center justify-between">
          <p className="text-[16px] font-bold">고정비와 구독</p>
          <button type="button" onClick={onClose} className="text-[#8B95A1]">
            <X className="size-4" />
          </button>
        </div>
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
            <Input
              value={fixedAmount}
              onChange={(e) => setFixedAmount(formatWonInput(e.target.value))}
              inputMode="numeric"
            />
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
            <Input
              value={subAmount}
              onChange={(e) => setSubAmount(formatWonInput(e.target.value))}
              inputMode="numeric"
            />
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
      </div>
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
  const [cardId, setCardId] = useState("");
  const [txDate, setTxDate] = useState(date);
  const [moreOpen, setMoreOpen] = useState(false);
  const cats = dash.categories.filter((c) => c.kind === type);
  const activeCards = (dash.cards ?? []).filter((c) => c.active);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setAmount(formatWonInput(String(editing.amount)));
      setMemo(editing.memo);
      setReward(editing.isReward);
      setCategoryId(editing.categoryId);
      setCardId(editing.cardId ?? "");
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

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={editing ? "기록 수정" : "기록 추가"}>
      <div className="space-y-3 p-5">
        <p className="text-[18px] font-bold">{editing ? "기록 수정" : "기록 추가"}</p>
        {moreOpen ? (
          <>
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1">
              {(["expense", "income"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setType(id);
                    const first = dash.categories.find((c) => c.kind === id);
                    setCategoryId(first?.id ?? "");
                  }}
                  className={cn(
                    "rounded-xl py-2 text-[13px] font-semibold",
                    type === id ? "bg-white shadow-sm" : "text-[#8B95A1]",
                  )}
                >
                  {id === "expense" ? "지출" : "수입"}
                </button>
              ))}
            </div>
            <Input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
            />
          </>
        ) : null}
        <Input
          value={amount}
          onChange={(e) => setAmount(formatWonInput(e.target.value))}
          placeholder="금액"
        />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2 py-1 text-[12px] font-semibold",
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
        <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="사용처" />
        {moreOpen ? (
          <>
            {type === "expense" && activeCards.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCardId("")}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[12px] font-semibold",
                    cardId === ""
                      ? "bg-[#191F28] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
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
                      "rounded-full px-2.5 py-1 text-[12px] font-semibold",
                      cardId === card.id ? "text-white" : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                    style={cardId === card.id ? { background: card.color } : undefined}
                  >
                    {card.name}
                  </button>
                ))}
              </div>
            ) : null}
            {type === "expense" ? (
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={reward}
                  onChange={(e) => setReward(e.target.checked)}
                />
                보상 소비
              </label>
            ) : null}
          </>
        ) : (
          <button
            type="button"
            className="text-[12px] font-semibold text-[#8B95A1]"
            onClick={() => setMoreOpen(true)}
          >
            날짜, 카드, 수입 더보기
          </button>
        )}
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
          onClick={() => {
            if (type === "expense") {
              window.localStorage.setItem(LAST_CARD_KEY, cardId);
            }
            void onSubmit({
              date: txDate,
              type,
              amount: parseWonInput(amount) ?? 0,
              categoryId,
              cardId: type === "expense" ? cardId : "",
              memo,
              isReward: reward,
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
      </div>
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
      <div className="space-y-3 p-5">
        <p className="text-[18px] font-bold">이거 살까?</p>
        <p className="text-[13px] text-[#8B95A1]">
          금액을 넣으면 이번 주 한도가 얼마나 줄어드는지 보여 줍니다.
        </p>
        <Input
          value={amount}
          onChange={(e) => setAmount(formatWonInput(e.target.value))}
          placeholder="금액"
        />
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
                  ? "text-[#F04452]"
                  : "text-[#1F9D6A]",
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
      </div>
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
      <div className="space-y-3 p-5">
        <p className="text-[18px] font-bold">참은 소비</p>
        <Input
          value={amount}
          onChange={(e) => setAmount(formatWonInput(e.target.value))}
          placeholder="참은 금액"
        />
        <Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모" />
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-[#1F9D6A] text-white hover:bg-[#178556]"
          onClick={() => void onSubmit(parseWonInput(amount) ?? 0, memo)}
        >
          기록
        </Button>
      </div>
    </AnimatedModal>
  );
}
