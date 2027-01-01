"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Heart, ImagePlus, Plus, RefreshCw, Shuffle } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon, formatWonNumber, parseWonInput } from "@/lib/money";
import { cheerForSpend } from "@/lib/recap";
import { type Dashboard, type ResellItem, type Transaction } from "@/lib/ledger-types";
import { resellNetProfit, resellProfitLabel, resellProfitTone } from "@/lib/resell";
import { daysInclusive, formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import {
  WONPIL_BIRTHDAY_MESSAGE,
  isWonpilBirthday,
  mergeCheerPhotoSrcs,
  pickWonpilQuote,
} from "@/lib/wonpil-bundle";
import { cn } from "@/lib/utils";

import { PostResult } from "./types";
import { money, compactMoney, formatRatio, MeterTone, usedTone, toneText, toneFill, toneSoft, dailyAllowance, txTitle } from "./helpers";
import { Field, Card, ModalShell, PrepaidSourcePicker, WonInput, QuickAmountButtons, ProgressBar } from "./shared";

export function TodayCardStrip({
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

export function HeroAmount({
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

export function TodayHero({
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
    <div className="flex flex-col gap-4 rounded-[22px] bg-white px-4 pt-4 pb-3.5 shadow-[0_1px_2px_rgba(25,31,40,0.04)] ring-1 ring-black/[0.05] dark:bg-[#1C212B] dark:ring-white/[0.06]">
      <div className="flex flex-col gap-2">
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
          <p className="flex items-baseline gap-1.5 text-[12px] font-medium text-[#8B95A1]">
            이번 달 수입{" "}
            <span className="text-[13px] font-semibold tabular-nums tone-text-ok">
              +{money(dash.monthIncome, hide)}
            </span>
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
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
            <div className="flex flex-col gap-1.5">
              <ProgressBar
                value={dash.weekExpense}
                max={dash.weeklyLivingBudget}
                tone={weekTone}
              />
              <div className="flex items-center justify-between text-[11.5px] text-[#8B95A1]">
                <span>
                  {money(dash.weekExpense, hide)} / {money(dash.weeklyLivingBudget, hide)}
                </span>
                <span className={cn("font-medium", toneText(weekTone))}>
                  {dash.weeklyLivingBudget > 0 ? formatRatio(weekRatio) : "—"}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#F7F8FA] px-3 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-normal text-[#8B95A1]">이번 주 예산</p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  {money(dash.weeklyLivingBudget, hide)}
                </p>
              </div>
              <div className="rounded-xl bg-[#F7F8FA] px-3 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-normal text-[#8B95A1]">이번 주 마감</p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  {weekDday}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{formatKoreanDateShort(dash.weekEnd)}</p>
              </div>
              <div className="rounded-xl bg-[#F7F8FA] px-3 py-2 dark:bg-[#171A21]">
                <p className="text-[10.5px] font-normal text-[#8B95A1]">하루 권장</p>
                <p className={cn("mt-0.5 text-[12.5px] font-semibold", toneText(weekTone))}>
                  {money(weekDaily, hide)}
                </p>
                <p className="text-[10px] text-[#8B95A1]">{weekDaysLeft}일 남음</p>
              </div>
            </div>
            <p className="text-[11.5px] font-normal text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-[11.5px] text-[#8B95A1]">
                이번 달 남은 생활비{" "}
                <b className="font-semibold text-[#4E5968] dark:text-[#C5CDD6]">
                  {money(dash.livingLeft, hide)}
                </b>
              </p>
              <button
                type="button"
                className="-my-2.5 inline-flex min-h-[44px] shrink-0 items-center px-1 text-[11.5px] font-medium text-[#1F9D6A]"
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

export function CheerPhotoStrip({
  dash,
  hide,
  onOpenSettings,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpenSettings: () => void;
}) {
  const photos = useMemo(() => mergeCheerPhotoSrcs(dash.cheerPhotos), [dash.cheerPhotos]);
  const [index, setIndex] = useState(() =>
    Math.floor(Math.random() * Math.max(1, mergeCheerPhotoSrcs(dash.cheerPhotos).length)),
  );
  // 임의의 시작 시드(컴포넌트는 대시보드를 받은 뒤에만 그려져 서버/하이드레이션 불일치 없음)
  const [quoteSeed] = useState(() => Math.floor(Math.random() * 100_000));
  const [quoteTick, setQuoteTick] = useState(0);
  const [wonpilQuote, setWonpilQuote] = useState(() => pickWonpilQuote());
  const [wonpilBirthday] = useState(() => isWonpilBirthday());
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
    setWonpilQuote((prev) => pickWonpilQuote({ exclude: prev }));
  }
  const hasOwnPhotos = (dash.cheerPhotos?.length ?? 0) > 0;
  return (
    <Card className="px-3.5 py-3">
      <div className="flex items-center gap-3">
        <div className="relative w-[64px] shrink-0">
          <div className="aspect-square overflow-hidden rounded-2xl border border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#171A21]">
            {photo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={photo}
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
              onClick={() => {
                setQuoteTick((t) => t + 1);
                setWonpilQuote((prev) => pickWonpilQuote({ exclude: prev }));
              }}
            >
              <RefreshCw className="size-3" />
            </button>
          </div>
          {wonpilQuote ? (
            <p className="mt-0.5 whitespace-pre-line text-[11px] leading-4 font-normal text-[#8B95A1] dark:text-[#A3AEB9]">
              {wonpilQuote}
            </p>
          ) : null}
          {wonpilBirthday ? (
            <p className="mt-0.5 text-[10.5px] leading-4 font-medium text-[#E91E8C] dark:text-[#FF8BC4]">
              {WONPIL_BIRTHDAY_MESSAGE}
            </p>
          ) : null}
          {!hasOwnPhotos ? (
            <button
              type="button"
              className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#1F9D6A]"
              onClick={onOpenSettings}
            >
              <ImagePlus className="size-3.5" />
              내 응원 사진 추가
            </button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export function PrepayPickerSheet({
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

export function ResellSettleModal({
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
