"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type Dashboard, type Transaction } from "@/lib/ledger-types";
import { addDaysKey, calendarGrid, formatKoreanDate, paydayForMonth, weekdayIndex } from "@/lib/time";
import { cn } from "@/lib/utils";

import { WEEKDAYS, money, paydayHint } from "./helpers";
import { Card, ModalShell, TxList } from "./shared";

export function CalendarTab({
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
          aria-label="이전 달"
          className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full hover:bg-[#F4F5F7]"
          onClick={() => onPick(addDaysKey(`${viewDate.slice(0, 7)}-01`, -1))}
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-[15px] font-semibold">
          {y}년 {m}월
        </p>
        <button
          type="button"
          aria-label="다음 달"
          className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full hover:bg-[#F4F5F7]"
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

export function PaydayEditModal({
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
