"use client";

import { useEffect, useMemo, useState } from "react";
import { Heart, RefreshCw, Sparkles, X } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseWonInput } from "@/lib/money";
import { cheerForSpend, summarizeDay } from "@/lib/recap";
import { type Dashboard } from "@/lib/ledger-types";
import { formatClockKst, formatKoreanDate } from "@/lib/time";
import {
  WONPIL_BIRTHDAY_MESSAGE,
  isWonpilBirthday,
  mergeCheerPhotoSrcs,
  pickWonpilQuote,
} from "@/lib/wonpil-bundle";
import { cn } from "@/lib/utils";

import { PostResult, PinkCelebrationState } from "../types";
import { money, selectableExpenseCategories, txTitle } from "../helpers";
import { Card, ModalShell, WonInput, QuickAmountButtons } from "../shared";

export function BuyModal({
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

export function ResistModal({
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

export function PinkCelebrationModal({
  pink,
  dash,
  onClose,
}: {
  pink: PinkCelebrationState | null;
  dash: Dashboard;
  onClose: () => void;
}) {
  const photos = useMemo(() => mergeCheerPhotoSrcs(dash.cheerPhotos), [dash.cheerPhotos]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [wonpilQuote, setWonpilQuote] = useState("");
  const [wonpilBirthday] = useState(() => isWonpilBirthday());
  const pinkKey = pink?.key ?? null;

  // 칭찬 카드가 새로 열릴 때마다 사진 시작 위치와 원필 문구를 새로 고른다.
  useEffect(() => {
    if (pinkKey == null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhotoIndex(Math.floor(Math.random() * Math.max(1, photos.length)));
    setWonpilQuote(pickWonpilQuote());
  }, [pinkKey, photos.length]);

  const photo = photos.length > 0 ? (photos[photoIndex % photos.length] ?? null) : null;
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
                      src={photo}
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
              {wonpilQuote ? (
                <p className="mt-2 whitespace-pre-line text-[12px] leading-snug font-normal text-[#8B5C74] dark:text-[#D2B6C4]">
                  {wonpilQuote}
                </p>
              ) : null}
              {wonpilBirthday ? (
                <p className="mt-1.5 text-[11px] leading-snug font-medium text-[#E91E8C] dark:text-[#FF8BC4]">
                  {WONPIL_BIRTHDAY_MESSAGE}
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

export function RecapModal({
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
  const [wonpilQuote, setWonpilQuote] = useState(() => pickWonpilQuote());
  const [wonpilBirthday] = useState(() => isWonpilBirthday());
  const photos = useMemo(() => mergeCheerPhotoSrcs(dash.cheerPhotos), [dash.cheerPhotos]);
  const photo = photos.length > 0 ? (photos[photoIndex % photos.length] ?? null) : null;

  // 리캡을 열 때마다 사진 시작 위치를 새로 고르고 원필 문구도 바꿔 준다.
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhotoIndex(Math.floor(Math.random() * Math.max(1, photos.length)));
    setWonpilQuote((prev) => pickWonpilQuote({ exclude: prev }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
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
                          src={photo}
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
                      setWonpilQuote((prev) => pickWonpilQuote({ exclude: prev }));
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
                {wonpilQuote ? (
                  <p className="mt-1.5 whitespace-pre-line text-[12px] leading-snug font-normal text-[#8B5C74] dark:text-[#D2B6C4]">
                    {wonpilQuote}
                  </p>
                ) : null}
                <button
                  type="button"
                  aria-label="응원 문구 바꾸기"
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 text-[10.5px] font-medium text-[#8B95A1] transition-colors hover:text-[#E91E8C] dark:bg-[#1A1216]/60 dark:text-[#A3AEB9]"
                  onClick={() => {
                    setQuoteTick((t) => t + 1);
                    setWonpilQuote((prev) => pickWonpilQuote({ exclude: prev }));
                  }}
                >
                  <RefreshCw className="size-3" />
                  문구 바꾸기
                </button>
              </div>
            </div>
            {wonpilBirthday ? (
              <p className="mt-2 text-center text-[11px] leading-snug font-medium text-[#E91E8C] dark:text-[#FF8BC4]">
                {WONPIL_BIRTHDAY_MESSAGE}
              </p>
            ) : null}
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
