"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Check, CircleCheck, Coins, HandCoins } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatManWon, formatWon, parseManWonInput, parseWonInput, toManWonInput } from "@/lib/money";
import { type BudgetPlan, type Dashboard, type DebtSummary, type ResistSummary, type SavingsJar } from "@/lib/ledger-types";
import { extraRepaymentMonthsSaved } from "@/lib/debt";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PostResult } from "./types";
import { JAR_COLORS, money, compactMoney, formatRatio, paydayHint } from "./helpers";
import { Field, Card, ModalShell, WonInput, ManWonInput, QuickAmountButtons, ProgressBar } from "./shared";

export function DebtGaugeCard({
  debt,
  hide,
  onEdit,
  onRepay,
}: {
  debt: DebtSummary;
  hide: boolean;
  onEdit: () => void;
  onRepay: () => void;
}) {
  const configured = debt.initialAmount > 0;
  const done = configured && debt.remainingAmount <= 0;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <HandCoins className="size-4 text-[#1F9D6A]" />
          빚 갚기
        </p>
        <button
          type="button"
          className="-my-2.5 inline-flex min-h-[44px] shrink-0 items-center px-1 text-[12px] font-medium text-[#1F9D6A]"
          onClick={onEdit}
        >
          {configured ? "빚 설정" : "빚 설정하기"}
        </button>
      </div>
      {!configured ? (
        <button
          type="button"
          className="w-full rounded-xl bg-[#F7F8FA] px-3.5 py-3.5 text-left text-[12.5px] font-medium text-[#6B7684] dark:bg-[#1C212B]"
          onClick={onEdit}
        >
          아직 설정한 빚이 없어요.{" "}
          <span className="font-medium text-[#1F9D6A]">빚 설정하기 →</span>
        </button>
      ) : (
        <>
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11.5px] font-normal text-[#8B95A1]">남은 빚</p>
              <p className="mt-0.5 text-[26px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(debt.remainingAmount, hide)}
              </p>
            </div>
            <p className="shrink-0 text-[15px] font-semibold tabular-nums text-[#1F9D6A]">
              {done ? "완납!" : formatRatio(debt.progress)}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <ProgressBar value={debt.repaidAmount} max={debt.initialAmount} />
            <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#8B95A1]">
              <span className="tabular-nums">
                갚은 돈 {money(debt.repaidAmount, hide)} / {money(debt.initialAmount, hide)}
              </span>
              <span className="shrink-0 font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                {debt.payoffLabel ||
                  (debt.monthlyTarget > 0
                    ? `${debt.monthsLeft}개월 남음`
                    : "월 목표를 정하면 완납일이 보여요")}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[#6B7684]">
            <span>월 목표 {money(debt.monthlyTarget, hide)}</span>
            {debt.payday ? <span>· {debt.payday}일 상환</span> : null}
            <span>· 이번 달 {money(debt.repaidThisMonth, hide)} 갚음</span>
          </div>
          <div className="flex gap-1.5 text-[10.5px] font-medium">
            {([25, 50, 75, 100] as const).map((pct) => (
              <span
                key={pct}
                className={cn(
                  "rounded-full px-2 py-0.5",
                  debt.milestone >= pct
                    ? "tone-soft-ok"
                    : "bg-[#F2F4F6] text-[#A7B0BA] dark:bg-[#1C212B] dark:text-[#5B6673]",
                )}
              >
                {pct === 100 ? "완납" : `${pct}%`}
              </span>
            ))}
          </div>
          <Button
            type="button"
            disabled={debt.remainingAmount <= 0}
            className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
            onClick={onRepay}
          >
            {debt.remainingAmount <= 0 ? "완납했어요!" : "빚 갚기"}
          </Button>
          {debt.repayments.length > 0 ? (
            <details>
              <summary className="cursor-pointer list-none text-[11.5px] font-medium text-[#8B95A1]">
                상환 기록 {debt.repayments.length}건
              </summary>
              <ul className="mt-1.5 space-y-1">
                {debt.repayments.slice(0, 8).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-[11.5px]"
                  >
                    <span className="min-w-0 truncate text-[#6B7684]">
                      {formatKoreanDateShort(item.date)} ·{" "}
                      {item.memo ||
                        (item.sourceKind === "resist"
                          ? "참음 적립"
                          : item.sourceKind === "side_split"
                            ? "부업 분배"
                            : "수동 상환")}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {money(item.amount, hide)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </Card>
  );
}

export function DebtSheet({
  open,
  debt,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  debt: DebtSummary;
  busy: boolean;
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [initial, setInitial] = useState("");
  const [remaining, setRemaining] = useState("");
  const [target, setTarget] = useState("");
  const [payday, setPayday] = useState("");

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInitial(toManWonInput(debt.initialAmount || 0));
    setRemaining(toManWonInput(debt.remainingAmount || 0));
    setTarget(toManWonInput(debt.monthlyTarget || 0));
    setPayday(debt.payday ? String(debt.payday) : "");
    // Reset only when the sheet opens, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="빚 설정">
      <ModalShell title="빚 설정" onClose={onClose}>
        <Field label="처음 빚">
          <ManWonInput value={initial} onChange={setInitial} />
        </Field>
        <Field label="남은 빚">
          <ManWonInput value={remaining} onChange={setRemaining} />
        </Field>
        <Field label="월 목표 상환액">
          <ManWonInput value={target} onChange={setTarget} />
        </Field>
        <Field label="빚 상환일 (선택)">
          <Input
            value={payday}
            onChange={(e) =>
              setPayday(e.target.value.replace(/\D/g, "").slice(0, 2))
            }
            placeholder="예: 10"
            inputMode="numeric"
          />
        </Field>
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={async () => {
            const ok = await onSave({
              action: "save_debt",
              initialAmount: parseManWonInput(initial) ?? 0,
              remainingAmount: parseManWonInput(remaining) ?? 0,
              monthlyTarget: parseManWonInput(target) ?? 0,
              payday: payday ? Number(payday) : null,
            });
            if (ok) onClose();
          }}
        >
          저장
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

export function RepayModal({
  open,
  debt,
  hide,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  debt: DebtSummary;
  hide: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (amount: number, memo: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAmount("");
    setMemo("");
  }, [open]);
  const parsed = parseWonInput(amount) ?? 0;
  const savedMonths = parsed > 0
    ? extraRepaymentMonthsSaved(debt.remainingAmount, parsed, debt.monthlyTarget)
    : 0;
  const remainingAfter = Math.max(0, debt.remainingAmount - parsed);
  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="빚 갚기">
      <ModalShell title="빚 갚기" onClose={onClose}>
        <p className="text-[12px] text-[#8B95A1]">
          남은 빚 {money(debt.remainingAmount, hide)} · 월 목표 {money(debt.monthlyTarget, hide)}
        </p>
        <WonInput value={amount} onChange={setAmount} placeholder="갚은 금액" />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        <Input
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="메모 (선택)"
        />
        {parsed > 0 ? (
          <Card className="space-y-1">
            <p className="text-[12px] text-[#8B95A1]">
              갚고 나면 <b className="font-semibold text-[#191F28] dark:text-[#F2F4F6]">{money(remainingAfter, hide)}</b>
            </p>
            {remainingAfter <= 0 ? (
              <p className="text-[13px] font-semibold tone-text-ok">완납! 빚에서 자유로워요</p>
            ) : savedMonths > 0 ? (
              <p className="text-[13px] font-semibold text-[#1F9D6A]">
                완납일 {savedMonths}개월 당겨졌어요!
              </p>
            ) : (
              <p className="text-[12px] font-normal text-[#6B7684]">한 번 더 디뎠어요</p>
            )}
          </Card>
        ) : null}
        <Button
          type="button"
          disabled={busy || parsed <= 0}
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => void onSubmit(parsed, memo)}
        >
          빚 갚기 기록
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

export function JarCards({
  jars,
  hide,
  onOpen,
  onAdd,
}: {
  jars: SavingsJar[];
  hide: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <Card>
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[14px] font-semibold">목적별 저금통</p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
          onClick={onAdd}
        >
          + 추가
        </button>
      </div>
      {jars.length === 0 ? (
        <p className="mt-2 text-[12.5px] text-[#8B95A1]">
          아직 저금통이 없어요. + 추가로 목적을 만들어 보세요.
        </p>
      ) : (
      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {jars.map((jar) => (
          <button
            key={jar.id}
            type="button"
            onClick={() => onOpen(jar.id)}
            className="flex h-full flex-col justify-between rounded-xl bg-white px-3 py-2.5 text-left transition-colors hover:bg-[#F2F4F6] dark:bg-[#171A21] dark:hover:bg-[#20252f]"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: jar.color }}
              />
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                {jar.name}
              </span>
            </div>
            <p className="mt-1.5 text-[19px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
              {money(jar.balance, hide)}
            </p>
            <p className="mt-1 text-[10.5px] text-[#8B95A1]">
              {jar.targetAmount > 0
                ? `목표 ${compactMoney(jar.targetAmount, hide)} · ${formatRatio(jar.ratio)}`
                : "목표 자유"}
            </p>
            <div className="mt-1.5 h-2.5">
              {jar.targetAmount > 0 ? (
                <ProgressBar value={jar.balance} max={jar.targetAmount} />
              ) : null}
            </div>
            <p className="mt-1.5 text-[10.5px] font-normal text-[#8B95A1]">
              눌러서 적립·인출
            </p>
          </button>
        ))}
      </div>
      )}
    </Card>
  );
}

export function JarSheet({
  open,
  jar,
  hide,
  busy,
  onClose,
  onAction,
}: {
  open: boolean;
  jar: SavingsJar | null;
  hide: boolean;
  busy: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => Promise<PostResult | null>;
}) {
  const isNew = !jar;
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(JAR_COLORS[1]);
  const [target, setTarget] = useState("");
  const [entryKind, setEntryKind] = useState<"deposit" | "withdraw">("deposit");
  const [entryAmount, setEntryAmount] = useState("");
  const [entryMemo, setEntryMemo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(jar?.name ?? "");
    setColor(jar?.color ?? JAR_COLORS[1]);
    setTarget(toManWonInput(jar?.targetAmount || 0));
    setEntryKind("deposit");
    setEntryAmount("");
    setEntryMemo("");
    // Reset when the sheet opens for a jar, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, jar?.id]);

  const parsedEntry = parseWonInput(entryAmount) ?? 0;

  async function addEntry() {
    if (!jar || parsedEntry <= 0 || saving) return;
    setSaving(true);
    try {
      const next = await onAction({
        action: "add_jar_entry",
        jarId: jar.id,
        kind: entryKind,
        amount: parsedEntry,
        memo: entryMemo,
      });
      if (next) {
        setEntryAmount("");
        setEntryMemo("");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={jar ? jar.name : "저금통 추가"}>
      <ModalShell title={jar ? jar.name : "저금통 추가"} onClose={onClose}>
        {jar ? (
          <>
            <div className="rounded-xl bg-[#F7F8FA] px-4 py-3.5 dark:bg-[#1C212B]">
              <p className="text-[11.5px] font-normal text-[#8B95A1]">지금 잔액</p>
              <p className="mt-1 text-[26px] leading-none font-semibold tracking-tight tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                {money(jar.balance, hide)}
              </p>
              {jar.targetAmount > 0 ? (
                <div className="mt-2.5">
                  <ProgressBar value={jar.balance} max={jar.targetAmount} />
                  <p className="mt-1 text-[11px] text-[#8B95A1]">
                    목표 {money(jar.targetAmount, hide)} · {formatRatio(jar.ratio)}
                  </p>
                </div>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
              {(
                [
                  { id: "deposit" as const, label: "적립" },
                  { id: "withdraw" as const, label: "인출" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEntryKind(item.id)}
                  className={cn(
                    "rounded-lg py-2 text-[12.5px] font-medium transition-colors",
                    entryKind === item.id
                      ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                      : "text-[#6B7684]",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <WonInput value={entryAmount} onChange={setEntryAmount} placeholder="금액" />
            <Input
              value={entryMemo}
              onChange={(e) => setEntryMemo(e.target.value)}
              placeholder="메모 (선택)"
            />
            <Button
              type="button"
              disabled={busy || saving || parsedEntry <= 0}
              className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
              onClick={() => void addEntry()}
            >
              {entryKind === "deposit" ? "적립하기" : "인출하기"}
            </Button>
            {jar.entries.length > 0 ? (
              <ul className="space-y-1.5 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
                {jar.entries.slice(0, 10).map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="min-w-0 truncate text-[#6B7684]">
                      {formatKoreanDateShort(entry.date)} ·{" "}
                      {entry.memo ||
                        (entry.kind === "withdraw"
                          ? "인출"
                          : entry.kind === "resist"
                            ? "참음 적립"
                            : entry.kind === "side_split"
                              ? "부업 분배"
                              : "적립")}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 font-semibold tabular-nums",
                        entry.kind === "withdraw"
                          ? "tone-text-over"
                          : "tone-text-ok",
                      )}
                    >
                      {entry.kind === "withdraw" ? "−" : "+"}
                      {money(entry.amount, hide)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
        <div className="border-t border-dashed border-[#E5E8EB] pt-3 dark:border-[#2A303C]">
          <p className="mb-2 text-[12.5px] font-medium">
            {isNew ? "새 저금통" : "저금통 정보"}
          </p>
          <Field label="이름">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 30))}
              placeholder="예: 비상금 저금통"
            />
          </Field>
          <div className="mt-2">
            <p className="mb-1.5 text-[12px] font-normal text-[#4E5968] dark:text-[#C5CDD6]">
              색
            </p>
            <div className="flex gap-1.5">
              {JAR_COLORS.map((tone) => (
                <button
                  key={tone}
                  type="button"
                  aria-label="색 선택"
                  onClick={() => setColor(tone)}
                  className={cn(
                    "size-7 rounded-full border-2 transition-transform",
                    color === tone
                      ? "scale-110 border-[#191F28] dark:border-[#F2F4F6]"
                      : "border-transparent",
                  )}
                  style={{ background: tone }}
                />
              ))}
            </div>
          </div>
          <div className="mt-2">
            <Field label="목표 금액 (선택)">
              <ManWonInput value={target} onChange={setTarget} />
            </Field>
          </div>
          <Button
            type="button"
            disabled={busy}
            className="mt-3 h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
            onClick={async () => {
              const next = await onAction(
                jar
                  ? {
                      action: "update_jar",
                      id: jar.id,
                      name,
                      color,
                      targetAmount: parseManWonInput(target) ?? 0,
                    }
                  : {
                      action: "add_jar",
                      name,
                      color,
                      targetAmount: parseManWonInput(target) ?? 0,
                    },
              );
              if (next) onClose();
            }}
          >
            {isNew ? "저금통 만들기" : "정보 저장"}
          </Button>
          {jar ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 h-10 w-full rounded-xl text-[#F04452]"
              onClick={async () => {
                const next = await onAction({ action: "delete_jar", id: jar.id });
                if (next) onClose();
              }}
            >
              저금통 삭제
            </Button>
          ) : null}
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

export function ResistDexCard({
  summary,
  hide,
  onResist,
  onOpenSettings,
}: {
  summary: ResistSummary;
  hide: boolean;
  onResist: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <BadgeCheck className="size-4 text-[#E91E8C]" />
          내가 지켜낸 돈 도감
        </p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
          onClick={onOpenSettings}
        >
          문구 수정
        </button>
      </div>
      <p className="mt-2 text-[17px] leading-snug font-semibold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
        {summary.headline}
      </p>
      <p className="mt-1 text-[11.5px] text-[#8B95A1]">
        지금까지 총 {money(summary.total, hide)} 참음 · 이번 달{" "}
        {money(summary.thisMonth, hide)}
      </p>
      {summary.nextAmount != null ? (
        <div className="mt-2.5">
          <div className="mb-1 flex justify-between gap-2 text-[11.5px] text-[#8B95A1]">
            <span className="truncate">다음 단계 · {summary.nextLabel}</span>
            <span className="shrink-0 font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              {money(summary.remainingToNext, hide)} 남음
            </span>
          </div>
          <ProgressBar value={summary.progressToNext * 100} max={100} />
        </div>
      ) : (
        <p className="mt-2 text-[12px] font-medium tone-text-ok">도감 완주!</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        {summary.items.map((item) => (
          <div
            key={item.amount}
            className={cn(
              "flex items-center justify-between gap-1 rounded-xl border px-2.5 py-1.5",
              item.achieved
                ? "border-[#2DB87E]/40 bg-[#E5F6EE] dark:border-[#3DBE86]/40 dark:bg-[#163528]"
                : "border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#171A21]",
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-normal text-[#8B95A1]">
                {formatManWon(item.amount)}
              </span>
              <span
                className={cn(
                  "block truncate text-[11.5px] font-medium",
                  item.achieved
                    ? "text-[#1F9D6A] dark:text-[#1F9D6A]"
                    : "text-[#6B7684] dark:text-[#8B95A1]",
                )}
              >
                {item.label}
              </span>
            </span>
            {item.achieved ? (
              <Check className="size-3.5 shrink-0 text-[#1F9D6A]" strokeWidth={3} />
            ) : null}
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        className="mt-3 h-10 w-full rounded-xl"
        onClick={onResist}
      >
        참음 기록하기
      </Button>
    </Card>
  );
}

export function BudgetZeroCard({
  plan,
  busy,
  onSave,
}: {
  plan: BudgetPlan;
  busy: boolean;
  onSave: (allocations: Record<string, number>) => Promise<boolean>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const bucket of plan.buckets) {
      init[bucket.id] = toManWonInput(bucket.amount || 0);
    }
    return init;
  });
  const assigned = plan.buckets.reduce(
    (sum, bucket) => sum + (parseManWonInput(values[bucket.id] ?? "") ?? 0),
    0,
  );
  const unassigned = plan.expectedIncome - assigned;
  const perfect = unassigned === 0;

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <Coins className="size-4 text-[#1F9D6A]" />
          0원 예산 배분
        </p>
        <span className="text-[11.5px] font-normal text-[#8B95A1]">
          이번 달 예상 수입 {formatWon(plan.expectedIncome)}
        </span>
      </div>
      <p className="mt-1 text-[11.5px] text-[#8B95A1]">
        예상 총수입 {formatWon(plan.expectedIncome)}을 바구니에 나눠 담아 보세요
      </p>
      <div className="mt-3 space-y-2">
        {plan.buckets.map((bucket) => (
          <div key={bucket.id} className="flex items-center gap-2">
            <span className="w-[92px] shrink-0 truncate text-[12.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              {bucket.label}
            </span>
            <ManWonInput
              className="flex-1"
              value={values[bucket.id] ?? ""}
              onChange={(next) =>
                setValues((prev) => ({ ...prev, [bucket.id]: next }))
              }
              placeholder="0"
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-dashed border-[#E5E8EB] pt-2.5 dark:border-[#2A303C]">
        <span className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          남은 미배분 금액
        </span>
        <span
          className={cn(
            "flex items-center gap-1 text-[13px] font-semibold tabular-nums",
            perfect ? "tone-text-ok" : unassigned > 0 ? "tone-text-warn" : "tone-text-over",
          )}
        >
          {perfect ? <CircleCheck className="size-4" /> : null}
          {unassigned === 0
            ? "0원 · 완벽 배분!"
            : unassigned > 0
              ? `${formatWon(unassigned)} 남음`
              : `${formatWon(Math.abs(unassigned))} 초과`}
        </span>
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-[#8B95A1]">
        <span>배분한 돈 {formatWon(assigned)}</span>
        <span>예상 수입 {formatWon(plan.expectedIncome)}</span>
      </div>
      <Button
        type="button"
        disabled={busy}
        className="mt-3 h-10 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
        onClick={() => {
          const allocations: Record<string, number> = {};
          for (const bucket of plan.buckets) {
            allocations[bucket.id] = parseManWonInput(values[bucket.id] ?? "") ?? 0;
          }
          void onSave(allocations);
        }}
      >
        배분 저장
      </Button>
    </Card>
  );
}

export function CashflowGlance({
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
          월급 · {paydayHint(dash.settings, dash.paydayDate, dash.paydayAdjusted)}
          {dash.daysUntilPayday === 0
            ? " · 오늘"
            : dash.salaryReceived
              ? ""
              : ` · ${dash.daysUntilPayday}일 뒤`}
        </span>
        <span className="text-[14px] font-semibold">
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
        <span className="text-[14px] font-semibold text-[#1F9D6A]">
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
        <span className="text-[14px] font-semibold">{money(dash.cardDueTotal, hide)}</span>
      </button>
    </div>
  );
  if (embedded) return rows;
  return (
    <Card>
      <p className="mb-2 text-[14px] font-semibold">이번 달 들어옴과 나갈 돈</p>
      {rows}
    </Card>
  );
}

export function MonthFlow({
  dash,
  hide,
  onOpenCalendar,
}: {
  dash: Dashboard;
  hide: boolean;
  onOpenCalendar: () => void;
}) {
  const delta = dash.monthExpense - dash.prevMonthSamePeriodExpense;
  const hasMonthExpense = dash.monthItems.some(
    (item) => item.type === "expense" && !item.excludedFromBudget,
  );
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
      tone: delta > 0 ? "tone-text-over" : "tone-text-ok",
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
      <p className="mb-2 text-[14px] font-semibold">이번 달 흐름</p>
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                {row.label}
              </p>
              <p className="text-[12px] text-[#8B95A1]">{row.hint}</p>
            </div>
            <p className={cn("shrink-0 text-[15px] font-semibold", row.tone)}>{row.value}</p>
          </div>
        ))}
        <button
          type="button"
          className="flex w-full items-start justify-between gap-3 text-left"
          onClick={onOpenCalendar}
        >
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
              무지출 데이
            </p>
            <p className="text-[12px] text-[#8B95A1]">
              {hasMonthExpense ? "달력에서 보기" : "지출을 기록하면 집계됩니다"}
            </p>
          </div>
          <p
            className={cn(
              "shrink-0 text-[15px] font-semibold",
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
