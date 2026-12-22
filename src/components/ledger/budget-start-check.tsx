"use client";

import { Check, ChevronRight } from "lucide-react";
import { formatWon } from "@/lib/money";
import type { Dashboard } from "@/lib/ledger-types";
import { monthKeyLabel, paydayForMonth } from "@/lib/time";
import { cn } from "@/lib/utils";
import { paydayHint } from "./helpers";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export type BudgetReadiness = {
  readyCount: number;
  totalCount: number;
  monthReady: boolean;
  salaryReady: boolean;
  paydayReady: boolean;
  weeklyReady: boolean;
  cardReady: boolean;
  activeCards: Dashboard["cards"];
};

/** dash 의 실제 값만으로 예산 시작 준비 상태를 계산한다 (가짜 숫자 없음). */
export function budgetReadiness(dash: Dashboard): BudgetReadiness {
  const monthReady = MONTH_RE.test(dash.settings.budgetStartMonth);
  const salaryReady = dash.settings.salaryAmount > 0;
  const paydayReady =
    Number.isInteger(dash.settings.payday) &&
    dash.settings.payday >= 1 &&
    dash.settings.payday <= 31;
  const weeklyReady = dash.weeklyLivingBudget > 0;
  const activeCards = (dash.cards ?? []).filter((card) => card.active);
  const cardReady = activeCards.some(
    (card) => card.monthLimit > 0 || card.performanceTarget > 0,
  );
  const readyCount = [monthReady, salaryReady, paydayReady, weeklyReady, cardReady].filter(
    Boolean,
  ).length;
  return {
    readyCount,
    totalCount: 5,
    monthReady,
    salaryReady,
    paydayReady,
    weeklyReady,
    cardReady,
    activeCards,
  };
}

export function BudgetStartCheck({
  dash,
  onFocusMonth,
  onFocusPayday,
  onOpenSalary,
  onOpenCard,
  onAddCard,
}: {
  dash: Dashboard;
  onFocusMonth: () => void;
  onFocusPayday: () => void;
  onOpenSalary: () => void;
  onOpenCard: (id: string) => void;
  onAddCard: () => void;
}) {
  const readiness = budgetReadiness(dash);
  const {
    readyCount,
    totalCount,
    monthReady,
    salaryReady,
    paydayReady,
    weeklyReady,
    cardReady,
    activeCards,
  } = readiness;

  const [year, month] = dash.today.split("-").map(Number);
  const preview = paydayForMonth(
    year!,
    (month ?? 1) - 1,
    dash.settings.payday,
  );
  const paydayLabel = paydayHint(
    dash.settings,
    preview.actualDate,
    preview.adjusted,
  );

  const incompleteCard = activeCards.find(
    (card) => card.monthLimit <= 0 && card.performanceTarget <= 0,
  );
  const cardLabel =
    activeCards.length === 0
      ? "설정 필요"
      : cardReady
        ? `활성 ${activeCards.length}장 · 한도·실적 입력됨`
        : "한도·실적 입력 필요";

  type Row = {
    key: string;
    label: string;
    value: string;
    ready: boolean;
    hint?: string;
    onClick: () => void;
    actionLabel: string;
  };

  const rows: Row[] = [
    {
      key: "month",
      label: "시작 월",
      value: `${monthKeyLabel(dash.settings.budgetStartMonth)}${
        dash.budgetActive ? " · 적용 중" : " · 시작 전"
      }`,
      ready: monthReady,
      onClick: onFocusMonth,
      actionLabel: "시작 월 바꾸기",
    },
    {
      key: "salary",
      label: "월급 금액",
      value: salaryReady ? formatWon(dash.settings.salaryAmount) : "설정 필요",
      ready: salaryReady,
      onClick: onOpenSalary,
      actionLabel: "월급 금액 설정",
    },
    {
      key: "payday",
      label: "월급날",
      value: paydayReady ? paydayLabel : "설정 필요",
      ready: paydayReady,
      onClick: onFocusPayday,
      actionLabel: "월급날 설정",
    },
    {
      key: "weekly",
      label: "주별 생활비 예산",
      value: weeklyReady
        ? `주 ${formatWon(dash.weeklyLivingBudget)}`
        : "설정 필요",
      ready: weeklyReady,
      hint: weeklyReady
        ? undefined
        : "월급에서 저축·고정비·구독을 빼고 자동으로 나뉘어요",
      onClick: onOpenSalary,
      actionLabel: "월급 배분 설정",
    },
    {
      key: "card",
      label: "활성 카드",
      value: cardLabel,
      ready: cardReady,
      onClick: () => {
        if (activeCards.length === 0) onAddCard();
        else onOpenCard((incompleteCard ?? activeCards[0]!).id);
      },
      actionLabel: activeCards.length === 0 ? "카드 추가" : "카드 편집",
    },
  ];

  return (
    <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
          예산 시작 체크
        </p>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
            readyCount === totalCount
              ? "bg-[#E5F6EE] text-[#178556] dark:bg-[#163528] dark:text-[#8EE0B8]"
              : "bg-[#F2F4F6] text-[#8B95A1] dark:bg-[#1C212B]",
          )}
        >
          {readyCount}/{totalCount} 준비됨
        </span>
      </div>
      <p className="mt-1 text-[11.5px] leading-4 text-[#8B95A1]">
        {dash.budgetActive
          ? `${monthKeyLabel(dash.settings.budgetStartMonth)} 예산이 켜져 있어요.`
          : `${monthKeyLabel(dash.settings.budgetStartMonth)} 1일부터 예산이 켜져요.`}
      </p>

      <div className="mt-2 space-y-1">
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            onClick={row.onClick}
            aria-label={`${row.label} · ${row.actionLabel}`}
            className="flex w-full items-start gap-2 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-[#F7F8FA] dark:hover:bg-[#1C212B]"
          >
            <span
              className={cn(
                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full",
                row.ready
                  ? "bg-[#E5F6EE] text-[#1F9D6A] dark:bg-[#163528] dark:text-[#8EE0B8]"
                  : "bg-[#FFF3E8] text-[#C46B3A] dark:bg-[#3A2A1E]",
              )}
              aria-hidden="true"
            >
              {row.ready ? (
                <Check className="size-3" />
              ) : (
                <span className="size-1.5 rounded-full bg-current" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="shrink-0 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  {row.label}
                </span>
                <span
                  className={cn(
                    "min-w-0 truncate text-right text-[12px] tabular-nums",
                    row.ready
                      ? "font-medium text-[#191F28] dark:text-[#F2F4F6]"
                      : "font-medium text-[#C46B3A]",
                  )}
                >
                  {row.value}
                </span>
              </span>
              {row.hint ? (
                <span className="mt-0.5 block text-[11px] leading-4 text-[#8B95A1]">
                  {row.hint}
                </span>
              ) : null}
            </span>
            <ChevronRight
              className="mt-0.5 size-3.5 shrink-0 text-[#B0B8C1]"
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
