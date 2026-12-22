"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FOOD_BUCKET_LABEL, type Dashboard, type SavingsGoal } from "@/lib/ledger-types";
import { debtMilestoneMessage, extraRepaymentMonthsSaved } from "@/lib/debt";
import { cn } from "@/lib/utils";
import { PostResult, PinkCelebrationState } from "./types";
import { money, compactMoney, formatRatio, MeterTone, usedTone, toneText, paydayHint } from "./helpers";
import { Card, AccordionSection, BenefitTags, LimitRow, ProgressBar, CheckRow } from "./shared";

import { DebtGaugeCard, DebtSheet, RepayModal, JarCards, JarSheet, ResistDexCard, BudgetZeroCard, CashflowGlance } from "./goals-widgets";

export function GoalsPane({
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
          <button
            type="button"
            className="mt-1.5 block w-full text-left text-[11.5px] font-normal text-[#8B95A1] underline-offset-2 hover:text-[#4E5968] hover:underline"
            onClick={onOpenSettings}
          >
            설정 → 예산 · 월급에서 예산 시작 체크하기 →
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
