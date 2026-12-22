"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, CalendarDays, ChevronLeft, ChevronRight, Minus, Pin, Plus, Search, Settings, SunMedium, X } from "lucide-react";
import { AuthGate } from "@/components/auth-gate";
import { Button } from "@/components/ui/button";
import { formatWon } from "@/lib/money";
import { isLedgerDesktop, notifyDesktopAlwaysOnTop, notifyDesktopCollapsed, notifyDesktopMinimizeToTray } from "@/lib/popup";
import { isAlwaysOnTopEnabled, isDarkMode, isMinimizeToTrayEnabled, setAlwaysOnTopEnabled, setDarkMode } from "@/lib/settings";
import { SALARY_CATEGORY_NAME, SIDE_INCOME_CATEGORY_NAME, type Dashboard, type PresetSuggestion, type Transaction } from "@/lib/ledger-types";
import { addDaysKey, formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

import { Tab, PostResult, ToastState, PinkCelebrationState } from "./ledger/types";
import { detectFramed, detectStandalone, money, formatRatio, txTitle, txAmountLabel, fetchDashboard, postLedger } from "./ledger/helpers";
import { SearchSheet } from "./ledger/search-sheet";
import { TodayTab } from "./ledger/today-tab";
import { CalendarTab } from "./ledger/calendar-tab";
import { StatsTab } from "./ledger/stats-tab";
import { SettingsTab } from "./ledger/settings-tab";
import { CardSheet } from "./ledger/modals/card-sheet";
import { GoalSheet } from "./ledger/modals/goal-sheet";
import { MoneySheet } from "./ledger/modals/money-sheet";
import { CategorySheet } from "./ledger/modals/category-sheet";
import { BillsSheet } from "./ledger/modals/bills-sheet";
import { TxModal } from "./ledger/modals/tx-modal";
import { BuyModal, ResistModal, PinkCelebrationModal, RecapModal } from "./ledger/modals/small-modals";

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
            data-app-frame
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
                  onOpenMoney={() => setMoneyOpen(true)}
                  onRestored={() => {
                    if (viewDate) void reload(viewDate);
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
