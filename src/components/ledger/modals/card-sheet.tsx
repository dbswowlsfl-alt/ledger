"use client";

import { useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWonInput, parseManWonInput, parseWonInput, toManWonInput } from "@/lib/money";
import { CARD_BENEFIT_MAX_LENGTH } from "@/lib/benefit-tags";
import { type Dashboard, type Transaction } from "@/lib/ledger-types";
import { formatKoreanDateShort, monthKeyLabel } from "@/lib/time";
import { cn } from "@/lib/utils";

import { money, compactMoney, nextBillingMonthKey } from "../helpers";
import { Field, Card, ModalShell, WonInput, ManWonInput, TxList, ProgressBar, ToggleSwitch } from "../shared";

export function CardSheet({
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
