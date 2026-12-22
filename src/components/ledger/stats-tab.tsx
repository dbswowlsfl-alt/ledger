"use client";

import { useEffect, useState } from "react";
import { Receipt, TrendingUp } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseManWonInput, toManWonInput } from "@/lib/money";
import { SPEND_LEVEL_LABEL, type Dashboard, type NetWorthPoint } from "@/lib/ledger-types";
import { netWorthBounds } from "@/lib/net-worth";
import { cn } from "@/lib/utils";

import { money, formatRatio } from "./helpers";
import { Card, ModalShell, ManWonInput, ProgressBar, CategoryDonut, CardSpendList } from "./shared";
import { MonthFlow } from "./goals-widgets";

export function StatsTab({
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
  const [receiptOpen, setReceiptOpen] = useState(false);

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
      <div className="grid grid-cols-3 gap-2">
        <Card>
          <p className="text-[11px] text-[#8B95A1]">참은 돈</p>
          <p className="mt-1 text-[15px] font-semibold text-[#E91E8C]">
            {money(dash.resistTotal, hide)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#8B95A1]">
            이번 달 {money(dash.monthResist, hide)}
          </p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">빚 줄어든 금액</p>
          <p className="mt-1 text-[15px] font-semibold text-[#1F9D6A]">
            {money(dash.debt.repaidAmount, hide)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#8B95A1]">
            {dash.debt.initialAmount > 0 ? formatRatio(dash.debt.progress) : "빚 없음"}
          </p>
        </Card>
        <Card>
          <p className="text-[11px] text-[#8B95A1]">부업 수익</p>
          <p className="mt-1 text-[15px] font-semibold">
            {money(dash.monthSideIncome, hide)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#8B95A1]">이번 달</p>
        </Card>
      </div>
      <NetWorthChart history={dash.netWorthHistory} hide={hide} />
      <Card className="flex items-center justify-between py-3">
        <p className="text-[12.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          고정 구독료 합계
        </p>
        <p className="text-[15px] font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
          {money(dash.subscriptionMonthly, hide)}
          <span className="ml-1 text-[11px] font-normal text-[#8B95A1]">/월</span>
        </p>
      </Card>
      <div>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => setReceiptOpen(true)}
        >
          <Receipt className="size-4" />
          월말 결산 영수증
        </Button>
      </div>
      <CategoryDonut slices={monthSlices} hide={hide} />
      <MonthFlow dash={dash} hide={hide} onOpenCalendar={onOpenCalendar} />
      <div className="grid grid-cols-2 gap-2">
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 주</p>
          <p className="mt-1 text-[18px] font-semibold">{money(dash.weekExpense, hide)}</p>
          {dash.budgetActive ? (
            <p className="mt-1 text-[11px] leading-4 text-[#8B95A1]">
              이 속도면 이번 주 약 {money(dash.weekProjectedExpense, hide)} 예상
            </p>
          ) : null}
        </Card>
        <Card>
          <p className="text-[12px] text-[#8B95A1]">이번 달</p>
          <p className="mt-1 text-[18px] font-semibold">{money(dash.monthExpense, hide)}</p>
        </Card>
      </div>
      <div className={cn("grid gap-2", dash.monthIncome > 0 ? "grid-cols-3" : "grid-cols-1")}>
        {dash.monthIncome > 0 ? (
          <>
            <Card>
              <p className="text-[11px] text-[#8B95A1]">총 수입</p>
              <p className="mt-1 text-[15px] font-semibold tabular-nums tone-text-ok">
                +{money(dash.monthIncome, hide)}
              </p>
            </Card>
            <Card>
              <p className="text-[11px] text-[#8B95A1]">부업·기타 수입</p>
              <p className="mt-1 text-[15px] font-semibold tabular-nums">
                {money(dash.monthOtherIncome, hide)}
              </p>
            </Card>
          </>
        ) : null}
        <Card>
          <p className="text-[11px] text-[#8B95A1]">카드 결제</p>
          <p className="mt-1 text-[15px] font-semibold tabular-nums">{money(dash.cardDueTotal, hide)}</p>
        </Card>
      </div>
      <Card>
        <p className="text-[12px] text-[#8B95A1]">지난주 대비</p>
        <p
          className={cn(
            "mt-1 text-[18px] font-semibold",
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
          <p className="text-[14px] font-semibold">카드별 소비</p>
          <p className="text-[13px] font-medium">
            {money(dash.cardMonthTotal, hide)} · 결제 {money(dash.cardDueTotal, hide)}
          </p>
        </div>
        <CardSpendList dash={dash} hide={hide} />
      </Card>
      {dash.budgetActive ? (
      <Card>
        <p className="text-[12px] text-[#8B95A1]">소비 진단</p>
        <p className={cn("mt-1 text-[18px] font-semibold", spendTone)}>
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
                <span className="font-medium">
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
        <p className="mb-3 text-[14px] font-semibold">이번 달 항목 비율</p>
        <div className="space-y-2.5">
          {monthByCat.length === 0 ? (
            <p className="text-[13px] text-[#8B95A1]">아직 지출이 없습니다.</p>
          ) : (
            monthByCat.map((c) => (
              <div key={c.id}>
                <div className="mb-1 flex justify-between text-[13px]">
                  <span>{c.name}</span>
                  <span className="font-medium">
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
        <p className="mb-1 text-[14px] font-semibold">이번 달 저축 기록</p>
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
          className="mt-3 h-10 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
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
                <span className="font-medium">
                  저축 {money(log.savedAmount, hide)} · 투자 {money(log.investAmount, hide)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      {receiptOpen ? (
        <ReceiptModal
          open={receiptOpen}
          dash={dash}
          hide={hide}
          onClose={() => setReceiptOpen(false)}
        />
      ) : null}
    </div>
  );
}

export function NetWorthChart({
  history,
  hide,
}: {
  history: NetWorthPoint[];
  hide: boolean;
}) {
  const width = 320;
  const height = 144;
  const padX = 12;
  const padY = 18;
  const bounds = netWorthBounds(history);
  const span = Math.max(1, bounds.max - bounds.min);
  const x = (i: number) =>
    history.length <= 1 ? width / 2 : padX + (i * (width - padX * 2)) / (history.length - 1);
  const y = (value: number) => padY + ((bounds.max - value) / span) * (height - padY * 2);
  const points = history.map((point, i) => `${x(i)},${y(point.netWorth)}`).join(" ");
  const zeroY = y(0);
  const latest = history[history.length - 1];
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <TrendingUp className="size-4 text-[#1F9D6A]" />
          순자산 꺾은선
        </p>
        <span className="text-[10.5px] font-normal text-[#8B95A1]">
          (저금통+저축) − (빚+카드값)
        </span>
      </div>
      <p className="mt-2 text-[24px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
        {money(latest?.netWorth ?? 0, hide)}
      </p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-2 h-[144px] w-full"
        role="img"
        aria-label="월별 순자산 꺾은선 그래프"
      >
        <defs>
          <linearGradient id="nw-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#2DB87E" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2DB87E" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          x2={width - padX}
          y1={zeroY}
          y2={zeroY}
          stroke="#E5E8EB"
          strokeWidth="1"
          strokeDasharray="3 4"
          className="dark:stroke-[#2A303C]"
        />
        {history.length > 1 ? (
          <>
            <polygon
              points={`${x(0)},${zeroY} ${points} ${x(history.length - 1)},${zeroY}`}
              fill="url(#nw-fill)"
            />
            <polyline
              points={points}
              fill="none"
              stroke="#2DB87E"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}
        {history.map((point, i) => (
          <g key={point.month}>
            <circle
              cx={x(i)}
              cy={y(point.netWorth)}
              r="3.8"
              fill="#2DB87E"
              stroke="#ffffff"
              strokeWidth="2"
              className="dark:stroke-[#171A21]"
            />
            <text
              x={x(i)}
              y={height - 2}
              textAnchor="middle"
              style={{ fill: "#8B95A1", fontSize: 9, fontWeight: 600 }}
            >
              {point.label}
            </text>
          </g>
        ))}
      </svg>
      {latest ? (
        <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
          {(
            [
              { label: "저금통", value: latest.jars },
              { label: "저축", value: latest.savings },
              { label: "남은 빚", value: latest.debt },
              { label: "카드값", value: latest.card },
            ] as const
          ).map((item) => (
            <div key={item.label} className="rounded-lg bg-white px-1 py-1.5 dark:bg-[#171A21]">
              <p className="text-[9.5px] font-normal text-[#8B95A1]">{item.label}</p>
              <p className="mt-0.5 text-[10.5px] font-medium tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(item.value, hide)}
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

export function ReceiptModal({
  open,
  dash,
  hide,
  onClose,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
}) {
  const rows: Array<{ label: string; value: string; tone?: string }> = [
    { label: "총 수입", value: `+${money(dash.monthIncome, hide)}`, tone: "tone-text-ok" },
    { label: "총 지출", value: money(dash.monthExpense, hide) },
    {
      label: "남은 생활비",
      value: dash.livingLeft >= 0 ? money(dash.livingLeft, hide) : `${money(Math.abs(dash.livingLeft), hide)} 초과`,
      tone: dash.livingLeft >= 0 ? "tone-text-ok" : "tone-text-over",
    },
    { label: "카드 결제 예정", value: money(dash.cardDueTotal, hide) },
    { label: "빚 갚은 돈", value: money(dash.debt.repaidThisMonth, hide), tone: "tone-text-ok" },
    { label: "저금통에 모은 돈", value: money(dash.monthJarAdded, hide), tone: "tone-text-ok" },
    { label: "참은 돈", value: `${money(dash.monthResist, hide)} (총 ${money(dash.resistTotal, hide)})`, tone: "text-[#E91E8C]" },
    { label: "무지출 데이", value: `${dash.noSpendDays}일` },
    {
      label: "가장 많이 쓴 곳",
      value:
        dash.topSpendAmount > 0
          ? `${dash.topSpendName} ${money(dash.topSpendAmount, hide)}`
          : "없음",
    },
  ];
  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="월말 결산 영수증">
      <ModalShell title={`${dash.monthLabel} 결산 영수증`} onClose={onClose}>
        <div className="rounded-[14px] border border-dashed border-[#D7DCE1] bg-white px-4 py-4 dark:border-[#3A414D] dark:bg-[#171A21]">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold tracking-tight">COTD 영수증</p>
            <Receipt className="size-4 text-[#1F9D6A]" />
          </div>
          <p className="mt-1 text-[11px] text-[#8B95A1]">{dash.monthLabel}</p>
          <ul className="mt-3 space-y-2 border-t border-dashed border-[#E5E8EB] pt-3 dark:border-[#2A303C]">
            {rows.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="text-[#6B7684]">{row.label}</span>
                <span className={cn("font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]", row.tone)}>
                  {row.value}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-dashed border-[#E5E8EB] pt-2.5 text-center text-[10.5px] font-normal text-[#8B95A1] dark:border-[#2A303C]">
            원필이와 함께한 한 달, 수고했어!
          </div>
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}
