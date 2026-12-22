"use client";

import { useMemo, useState } from "react";
import { ClipboardPaste, Plus, X } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon, formatWonInput, parseWonInput } from "@/lib/money";
import { splitInstallment } from "@/lib/installment";
import { type Dashboard, type Transaction, type TxType } from "@/lib/ledger-types";
import { buildMerchantCandidates, normalizePresetText } from "@/lib/chosung";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PostResult } from "./types";
import { INSTALLMENT_OPTIONS, LAST_CARD_KEY, selectableExpenseCategories, txTitle, txAmountLabel, frequentPresets, lastCardId } from "./helpers";
import { Card, ModalShell, WonInput, QuickAmountButtons, MerchantAutocompleteField, CategoryBadge, ToggleSwitch } from "./shared";

import { SmsPasteModal, StepQuickEntryModal } from "./step-entry";

export type QuickChip = {
  key: string;
  source: "preset" | "auto";
  id?: string;
  kind: TxType;
  amount: number;
  categoryId: string;
  categoryName: string;
  cardId: string | null;
  memo: string;
  item: string;
};

export function QuickAdd({
  dash,
  date,
  onSubmit,
  onSaved,
}: {
  dash: Dashboard;
  date: string;
  onSubmit: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onSaved: (message: string, undoId?: string) => void;
}) {
  const [stepKind, setStepKind] = useState<TxType | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const hideAmounts = dash.settings.hideAmounts;
  const activeCards = (dash.cards ?? []).filter((c) => c.active);

  const chips = useMemo<QuickChip[]>(() => {
    const out: QuickChip[] = [];
    const seen = new Set<string>();
    for (const preset of dash.quickPresets ?? []) {
      const cat = dash.categories.find(
        (c) => c.id === preset.categoryId && c.kind === preset.kind,
      );
      if (!cat) continue;
      const key = `${preset.kind}|${preset.amount}|${normalizePresetText(preset.memo)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key: `preset-${preset.id}`,
        source: "preset",
        id: preset.id,
        kind: preset.kind,
        amount: preset.amount,
        categoryId: preset.categoryId,
        categoryName: preset.categoryName || cat.name,
        cardId: preset.cardId,
        memo: preset.memo,
        item: preset.item,
      });
    }
    for (const tx of frequentPresets(dash.recentItems ?? dash.monthItems ?? [])) {
      const key = `${tx.type}|${tx.amount}|${normalizePresetText(tx.memo)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key: `auto-${tx.id}`,
        source: "auto",
        kind: tx.type,
        amount: tx.amount,
        categoryId: tx.categoryId,
        categoryName: tx.categoryName,
        cardId: tx.cardId,
        memo: tx.memo,
        item: tx.item,
      });
    }
    return out.slice(0, 12);
  }, [
    dash.quickPresets,
    dash.categories,
    dash.recentItems,
    dash.monthItems,
  ]);

  async function saveChip(chip: QuickChip) {
    if (saving) return;
    setSaving(true);
    try {
      let cardId = "";
      if (chip.kind === "expense") {
        const preferred = chip.source === "preset" ? (chip.cardId ?? "") : "";
        const activePreferred = activeCards.some((c) => c.id === preferred);
        cardId = activePreferred ? preferred : lastCardId(dash);
      }
      const result = await onSubmit({
        action: "add_tx",
        date,
        type: chip.kind,
        amount: chip.amount,
        categoryId: chip.categoryId,
        cardId,
        memo: chip.memo,
        item: chip.item,
        isReward: false,
        excludedFromBudget: false,
        installmentMonths: 1,
      });
      if (!result) return;
      if (chip.kind === "expense" && typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId);
      }
      onSaved(
        `${chip.categoryName} ${chip.kind === "income" ? "+" : ""}${txAmountLabel(chip.amount, hideAmounts)} 저장했어요`,
        result.createdId,
      );
    } finally {
      setSaving(false);
    }
  }

  async function deletePreset(id: string) {
    if (saving) return;
    setSaving(true);
    try {
      const next = await onSubmit({ action: "delete_quick_preset", id });
      if (next) onSaved("자주 쓰는 내역에서 삭제했어요");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card className="space-y-2.5 px-4 py-3">
        <div className="grid min-w-0 grid-cols-[1fr_1fr_auto] gap-1.5">
          <button
            type="button"
            className="flex h-12 min-w-0 items-center justify-center rounded-xl bg-[#2DB87E] text-[15px] font-semibold text-white shadow-[var(--ledger-shadow-btn)] transition-colors hover:bg-[#24A06D] active:bg-[#24A06D]"
            onClick={() => setStepKind("expense")}
          >
            지출
          </button>
          <button
            type="button"
            className="flex h-12 min-w-0 items-center justify-center rounded-xl bg-[#E5F6EE] text-[15px] font-semibold text-[#178556] transition-colors hover:bg-[#d7f0e4] active:bg-[#d7f0e4] dark:bg-[#163528] dark:text-[#8EE0B8] dark:hover:bg-[#1b4030]"
            onClick={() => setStepKind("income")}
          >
            수입
          </button>
          <button
            type="button"
            aria-label="상세 입력"
            title="상세 입력 (과거 날짜·카드·할부)"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#F2F4F6] text-[#4E5968] transition-colors hover:bg-[#E5E8EB] dark:bg-[#1C212B] dark:text-[#C5CDD6] dark:hover:bg-[#20252f]"
            onClick={() => setDetailOpen(true)}
          >
            <Plus className="size-5" />
          </button>
        </div>
        {chips.length > 0 ? (
          <div className="min-w-0 max-w-full">
            <p className="mb-1.5 text-[11.5px] font-normal text-[#8B95A1]">
              자주 쓰는 내역
            </p>
            <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
              {chips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex max-w-full items-center overflow-hidden rounded-full border border-[#E5E8EB] bg-white dark:border-[#2A303C] dark:bg-[#1C212B]"
                >
                  <button
                    type="button"
                    disabled={saving}
                    className="max-w-full truncate px-3 py-1.5 text-[12px] font-medium text-[#4E5968] transition-colors hover:bg-[#F7F8FA] disabled:opacity-60 dark:text-[#C5CDD6] dark:hover:bg-[#20252f]"
                    onClick={() => void saveChip(chip)}
                  >
                    {chip.kind === "income" ? "+" : ""}
                    {txTitle({
                      memo: chip.memo,
                      item: chip.item,
                      categoryName: chip.categoryName,
                    })}{" "}
                    · {txAmountLabel(chip.amount, hideAmounts)}
                  </button>
                  {chip.source === "preset" && chip.id ? (
                    <button
                      type="button"
                      disabled={saving}
                      aria-label="자주 쓰는 내역 삭제"
                      title="자주 쓰는 내역 삭제"
                      className="grid h-7 w-7 shrink-0 place-items-center text-[#B0B8C1] transition-colors hover:text-[#F04452] disabled:opacity-60"
                      onClick={() => void deletePreset(chip.id ?? "")}
                    >
                      <X className="size-3" />
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </Card>
      {stepKind ? (
        <StepQuickEntryModal
          key={stepKind}
          dash={dash}
          date={date}
          initialKind={stepKind}
          onSubmit={onSubmit}
          onSaved={onSaved}
          onClose={() => setStepKind(null)}
        />
      ) : null}
      {detailOpen ? (
        <QuickAddDetailModal
          dash={dash}
          date={date}
          onSubmit={onSubmit}
          onSaved={onSaved}
          onClose={() => setDetailOpen(false)}
        />
      ) : null}
    </>
  );
}

export function QuickAddDetailModal({
  dash,
  date,
  onSubmit,
  onSaved,
  onClose,
}: {
  dash: Dashboard;
  date: string;
  onSubmit: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onSaved: (message: string, undoId?: string) => void;
  onClose: () => void;
}) {
  const expenseCats = selectableExpenseCategories(dash.categories);
  const incomeCats = dash.categories.filter((c) => c.kind === "income");
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const [mode, setMode] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id ?? "");
  const [memo, setMemo] = useState("");
  const [item, setItem] = useState("");
  const [cardId, setCardId] = useState(() => lastCardId(dash));
  const [installmentMonths, setInstallmentMonths] = useState(1);
  const [reward, setReward] = useState(false);
  const [excluded, setExcluded] = useState(false);
  const [resellBuy, setResellBuy] = useState(false);
  const [txDate, setTxDate] = useState(date);
  const [smsOpen, setSmsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const presets = frequentPresets(dash.recentItems ?? dash.monthItems);
  const hideAmounts = dash.settings.hideAmounts;
  const cats = mode === "income" ? incomeCats : expenseCats;
  const parsedAmount = parseWonInput(amount) ?? 0;
  const candidates = useMemo(
    () => buildMerchantCandidates(dash.recentItems ?? dash.monthItems ?? []),
    [dash.recentItems, dash.monthItems],
  );

  function switchMode(next: "expense" | "income") {
    if (next === mode) return;
    setMode(next);
    const list = next === "income" ? incomeCats : expenseCats;
    setCategoryId(list[0]?.id ?? "");
    if (next === "income") {
      setInstallmentMonths(1);
      setReward(false);
      setResellBuy(false);
    }
  }

  async function save() {
    if (parsedAmount <= 0 || saving) return;
    if (!resellBuy && !categoryId) return;
    const categoryName =
      cats.find((c) => c.id === categoryId)?.name ?? (mode === "income" ? "수입" : "지출");
    const isResell = mode === "expense" && resellBuy;
    setSaving(true);
    try {
      const result = await onSubmit(
        isResell
          ? {
              action: "add_resell_buy",
              date: txDate,
              title: item.trim() || memo.trim() || "리셀 매입",
              costAmount: parsedAmount,
              categoryId,
              cardId,
            }
          : {
              action: "add_tx",
              date: txDate,
              type: mode,
              amount: parsedAmount,
              categoryId,
              cardId: mode === "income" ? "" : cardId,
              memo,
              item,
              isReward: mode === "expense" && reward,
              excludedFromBudget: excluded,
              installmentMonths: mode === "expense" ? installmentMonths : 1,
            },
      );
      if (!result) return;
      if (mode === "expense" && typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId);
      }
      if (isResell) {
        onSaved(
          `리셀 매입 ${hideAmounts ? "••••" : formatWon(parsedAmount)} 등록했어요`,
        );
      } else {
        onSaved(
          `${categoryName} ${mode === "income" ? "+" : ""}${hideAmounts ? "••••" : formatWon(parsedAmount)} 저장했어요`,
          result.createdId,
        );
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function savePreset(item: Transaction) {
    if (saving) return;
    setSaving(true);
    try {
      const result = await onSubmit({
        action: "add_tx",
        date,
        type: "expense",
        amount: item.amount,
        categoryId: item.categoryId,
        cardId: cardId || "",
        memo: item.memo,
        item: item.item,
        isReward: item.isReward,
        excludedFromBudget: false,
        installmentMonths: 1,
      });
      if (!result) return;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId);
      }
      onSaved(
        `${item.categoryName} ${hideAmounts ? "••••" : formatWon(item.amount)} 저장했어요`,
        result.createdId,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AnimatedModal open onClose={onClose} ariaLabel="상세 입력">
        <ModalShell
          title="상세 입력"
          onClose={onClose}
          footer={
            <Button
              type="button"
              disabled={saving}
              className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
              onClick={() => void save()}
            >
              저장
            </Button>
          }
        >
          <div className="flex min-w-0 max-w-full items-center justify-between gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
              {(
                [
                  { id: "expense" as const, label: "지출" },
                  { id: "income" as const, label: "수입 (+)" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchMode(item.id)}
                  className={cn(
                    "rounded-lg py-2 text-[12.5px] font-medium transition-colors",
                    mode === item.id
                      ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                      : item.id === "income"
                        ? "tone-text-ok"
                        : "text-[#8B95A1]",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#E5F6EE] px-2.5 text-[12px] font-medium text-[#1F9D6A] dark:text-[#1F9D6A]"
              onClick={() => setSmsOpen(true)}
            >
              <ClipboardPaste className="size-3.5" />
              문자
            </button>
          </div>

          {mode === "expense" && presets.length > 0 ? (
            <div className="min-w-0 max-w-full">
              <p className="mb-1.5 text-[11.5px] font-normal text-[#8B95A1]">자주 쓴 칩</p>
              <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
                {presets.map((preset) => (
                  <button
                    key={`${preset.categoryId}-${preset.amount}-${preset.memo}-${preset.item}`}
                    type="button"
                    disabled={saving}
                    className="max-w-full truncate rounded-full border border-[#E5E8EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#4E5968] disabled:opacity-60 dark:border-[#2A303C] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
                    onClick={() => void savePreset(preset)}
                  >
                    {preset.categoryName} {formatWon(preset.amount)}
                    {preset.memo || preset.item
                      ? ` · ${txTitle(preset)}`
                      : ""}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <WonInput value={amount} onChange={setAmount} placeholder="금액" />
          <QuickAmountButtons amount={amount} onAdd={setAmount} />

          {mode === "expense" ? (
            <div className="min-w-0 max-w-full rounded-2xl bg-[#F7F8FA] px-4 py-3 dark:bg-[#1C212B]">
              <ToggleSwitch
                label="리셀 매입"
                checked={resellBuy}
                onChange={setResellBuy}
              />
              <p className="mt-2 text-[11px] leading-4 text-[#8B95A1]">
                생활비·예산에서는 빼고 카드 사용·실적에는 넣어요. 판매하면 순수익만 정산해요.
              </p>
            </div>
          ) : null}

          {!(mode === "expense" && resellBuy) ? (
          <div className="grid min-w-0 max-w-full grid-cols-3 gap-1.5">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(c.id)}
                className={cn(
                  "flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-medium",
                  categoryId === c.id
                    ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                    : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                )}
              >
                <CategoryBadge name={c.name} color={c.color} small />
                <span className="min-w-0 truncate">{c.name}</span>
              </button>
            ))}
          </div>
          ) : null}

          <MerchantAutocompleteField
            label={mode === "income" ? "출처 / 메모" : "사용처(결제처)"}
            value={memo}
            onChange={setMemo}
            candidates={candidates}
            placeholder={
              mode === "income"
                ? "어디서 들어왔는지"
                : resellBuy
                  ? "사용처 (선택)"
                  : "예: 쿠팡, 바나프레소"
            }
          />
          <div className="min-w-0 max-w-full space-y-1.5">
            <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
              {resellBuy ? "품목명" : "품목 (선택)"}
            </span>
            <Input
              value={item}
              onChange={(e) => setItem(e.target.value.slice(0, 80))}
              placeholder={
                resellBuy ? "예: 한정판 스니커즈" : "예: 닭가슴살"
              }
              maxLength={80}
              aria-label="품목"
            />
          </div>

          <Input
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            aria-label="날짜"
            className="min-w-0 max-w-full"
          />

          {mode === "expense" && activeCards.length > 0 ? (
            <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCardId("")}
                className={cn(
                  "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                  cardId === ""
                    ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                    : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                )}
              >
                카드 없음
              </button>
              {activeCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setCardId(card.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                    cardId === card.id
                      ? "text-white"
                      : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                  )}
                  style={cardId === card.id ? { background: card.color } : undefined}
                >
                  {card.name}
                </button>
              ))}
            </div>
          ) : null}

          {mode === "expense" ? (
            <>
              <div>
                <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  할부
                </p>
                <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
                  {INSTALLMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.months}
                      type="button"
                      onClick={() => setInstallmentMonths(opt.months)}
                      className={cn(
                        "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                        installmentMonths === opt.months
                          ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                          : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {installmentMonths > 1 && parsedAmount > 0 ? (
                  <p className="mt-1.5 text-[11.5px] font-normal text-[#8B95A1] tabular-nums">
                    월 {formatWon(splitInstallment(parsedAmount, installmentMonths)[0] ?? 0)} · 총{" "}
                    {installmentMonths}회
                  </p>
                ) : null}
              </div>
              <label className="flex items-center gap-2 px-1 text-[13px]">
                <input
                  type="checkbox"
                  checked={reward}
                  onChange={(e) => setReward(e.target.checked)}
                />
                보상 소비
              </label>
            </>
          ) : null}

          {mode === "expense" && resellBuy ? (
            <p className="px-1 text-[11.5px] text-[#8B95A1]">
              리셀 매입은 생활비·예산에서 자동 제외되고, 판매 정산 때 순수익만 부업 수입으로 잡혀요.
            </p>
          ) : (
            <label className="flex items-start gap-2 px-1 text-[13px]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={excluded}
                onChange={(e) => setExcluded(e.target.checked)}
              />
              <span>통계/예산에서 제외 (정산·환급 등)</span>
            </label>
          )}
        </ModalShell>
      </AnimatedModal>
      {smsOpen ? (
        <SmsPasteModal
          dash={dash}
          defaultDate={txDate}
          onClose={() => setSmsOpen(false)}
          onApply={(parsed) => {
            setMode("expense");
            setAmount(formatWonInput(String(parsed.amount)));
            setCategoryId(parsed.categoryId);
            if (parsed.memo) setMemo(parsed.memo);
            if (parsed.cardId) setCardId(parsed.cardId);
            if (parsed.date) setTxDate(parsed.date);
            setSmsOpen(false);
            onSaved(
              parsed.date && parsed.date !== date
                ? `문자에서 채웠어요 · 날짜 ${formatKoreanDateShort(parsed.date)}`
                : "문자에서 채웠어요",
            );
          }}
        />
      ) : null}
    </>
  );
}
