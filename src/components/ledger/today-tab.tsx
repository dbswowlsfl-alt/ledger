"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CreditCard, Moon, Package, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Dashboard, type Transaction } from "@/lib/ledger-types";
import { formatClockKst } from "@/lib/time";
import { cn } from "@/lib/utils";

import { PostResult, PinkCelebrationState } from "./types";
import { money, compactMoney } from "./helpers";
import { Card, BulkActionBar, PrepaidSourceSheet, CardPickSheet, BenefitTags, TxList } from "./shared";
import { GoalsPane } from "./goals-pane";
import { QuickAdd } from "./quick-add";
import { TodayCardStrip, TodayHero, CheerPhotoStrip, PrepayPickerSheet, ResellSettleModal } from "./today-widgets";

export function TodayTab({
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
