"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon, formatWonInput, parseWonInput } from "@/lib/money";
import { splitInstallment } from "@/lib/installment";
import { SALARY_CATEGORY_NAME, type Dashboard, type Transaction } from "@/lib/ledger-types";
import { buildMerchantCandidates } from "@/lib/chosung";
import { cn } from "@/lib/utils";

import { INSTALLMENT_OPTIONS, LAST_CARD_KEY, selectableExpenseCategories } from "../helpers";
import { ModalShell, WonInput, QuickAmountButtons, MerchantAutocompleteField, CategoryBadge, ToggleSwitch } from "../shared";

export function TxModal({
  open,
  dash,
  date,
  busy,
  initialCardId,
  initialIncomeName,
  editing,
  onClose,
  onSubmit,
  onDelete,
}: {
  open: boolean;
  dash: Dashboard;
  date: string;
  busy: boolean;
  initialCardId?: string | null;
  initialIncomeName?: string | null;
  editing?: Transaction | null;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
}) {
  const [type, setType] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [memo, setMemo] = useState("");
  const [item, setItem] = useState("");
  const [reward, setReward] = useState(false);
  const [excluded, setExcluded] = useState(false);
  const [resellBuy, setResellBuy] = useState(false);
  const [cardId, setCardId] = useState("");
  const [installmentMonths, setInstallmentMonths] = useState(1);
  const [txDate, setTxDate] = useState(date);
  const [moreOpen, setMoreOpen] = useState(false);
  const baseCats =
    type === "expense"
      ? selectableExpenseCategories(dash.categories)
      : dash.categories.filter((c) => c.kind === "income");
  // 기존에 쿠팡(숨김 항목)으로 저장된 거래를 수정할 때는 현재 항목이 보이도록 유지한다.
  const cats =
    editing &&
    editing.type === type &&
    !baseCats.some((c) => c.id === editing.categoryId)
      ? [
          ...dash.categories.filter((c) => c.id === editing.categoryId),
          ...baseCats,
        ]
      : baseCats;
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const parsedAmount = parseWonInput(amount) ?? 0;
  const candidates = useMemo(
    () => buildMerchantCandidates(dash.recentItems ?? dash.monthItems ?? []),
    [dash.recentItems, dash.monthItems],
  );

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setAmount(formatWonInput(String(editing.amount)));
      setMemo(editing.memo);
      setItem(editing.item ?? "");
      setReward(editing.isReward);
      setExcluded(editing.excludedFromBudget);
      setCategoryId(editing.categoryId);
      setCardId(editing.cardId ?? "");
      setInstallmentMonths(editing.installmentMonths);
      setTxDate(editing.date);
      setResellBuy(false);
      setMoreOpen(true);
      return;
    }
    const income = Boolean(initialIncomeName);
    setMoreOpen(income || Boolean(initialCardId));
    setType(income ? "income" : "expense");
    setAmount(
      income && initialIncomeName === SALARY_CATEGORY_NAME
        ? formatWonInput(String(dash.settings.salaryAmount || ""))
        : "",
    );
    setMemo("");
    setItem("");
    setReward(false);
    setExcluded(false);
    setResellBuy(false);
    setInstallmentMonths(1);
    setTxDate(date);
    const first = income
      ? dash.categories.find(
          (c) =>
            c.kind === "income" &&
            (!initialIncomeName || c.name === initialIncomeName),
        )
      : selectableExpenseCategories(dash.categories)[0];
    setCategoryId(
      first?.id ??
        dash.categories.find((c) => c.kind === (income ? "income" : "expense"))?.id ??
        "",
    );
    const cards = dash.cards ?? [];
    if (initialCardId && cards.some((c) => c.active && c.id === initialCardId)) {
      setCardId(initialCardId);
    } else {
      const last = window.localStorage.getItem(LAST_CARD_KEY) ?? "";
      const stillActive = cards.some((c) => c.active && c.id === last);
      setCardId(stillActive ? last : (cards.find((c) => c.active)?.id ?? ""));
    }
    // Reset only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCardId, initialIncomeName, editing]);

  function switchType(next: "expense" | "income") {
    if (next === type) return;
    setType(next);
    const first =
      next === "expense"
        ? selectableExpenseCategories(dash.categories)[0]
        : dash.categories.find((c) => c.kind === "income");
    setCategoryId(first?.id ?? "");
    if (next === "income") {
      setInstallmentMonths(1);
      setReward(false);
      setResellBuy(false);
    }
  }

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={editing ? "기록 수정" : "기록 추가"}>
      <ModalShell title={editing ? "기록 수정" : "기록 추가"} onClose={onClose}>
        <div className="grid min-w-0 max-w-full grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
          {(
            [
              { id: "expense" as const, label: "지출" },
              { id: "income" as const, label: "수입 (+)" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => switchType(item.id)}
              className={cn(
                "rounded-xl py-2 text-[13px] font-medium transition-colors",
                type === item.id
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
        {moreOpen ? (
          <Input
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            aria-label="날짜"
            className="min-w-0 max-w-full"
          />
        ) : null}
        <WonInput value={amount} onChange={setAmount} placeholder="금액" />
        <QuickAmountButtons amount={amount} onAdd={setAmount} />
        {type === "expense" && !editing ? (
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
        {!(type === "expense" && resellBuy && !editing) ? (
        <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                categoryId === c.id
                  ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                  : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
              )}
            >
              <CategoryBadge name={c.name} color={c.color} small />
              {c.name}
            </button>
          ))}
        </div>
        ) : null}
        <MerchantAutocompleteField
          label={type === "income" ? "출처 / 메모" : "사용처(결제처)"}
          value={memo}
          onChange={setMemo}
          candidates={candidates}
          placeholder={
            type === "income"
              ? "어디서 들어왔는지"
              : resellBuy && !editing
                ? "사용처 (선택)"
                : "예: 쿠팡, 바나프레소"
          }
        />
        <div className="min-w-0 max-w-full space-y-1.5">
          <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            {resellBuy && !editing ? "품목명" : "품목 (선택)"}
          </span>
          <Input
            value={item}
            onChange={(e) => setItem(e.target.value.slice(0, 80))}
            placeholder={
              resellBuy && !editing ? "예: 한정판 스니커즈" : "예: 닭가슴살"
            }
            maxLength={80}
            aria-label="품목"
          />
        </div>
        {moreOpen ? (
          <>
            {type === "expense" && activeCards.length > 0 ? (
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
            {type === "expense" && !resellBuy ? (
              <>
                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                    할부
                  </p>
                  <div className="flex flex-wrap gap-1.5">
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
            {type === "expense" && resellBuy && !editing ? (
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
                <span>
                  통계/예산에서 제외 (정산·환급 등)
                  <span className="block text-[11px] leading-4 text-[#8B95A1]">
                    목록에는 남지만 합계·예산·카드 소비 계산에서 빠져요.
                  </span>
                </span>
              </label>
            )}
          </>
        ) : (
          <button
            type="button"
            className="px-1 text-left text-[12px] font-medium text-[#8B95A1]"
            onClick={() => setMoreOpen(true)}
          >
            날짜, 카드, 할부, 정산 제외 더보기
          </button>
        )}
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-2xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            if (type === "expense") {
              window.localStorage.setItem(LAST_CARD_KEY, cardId);
            }
            const isResell = type === "expense" && resellBuy && !editing;
            void onSubmit(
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
                    date: txDate,
                    type,
                    amount: parsedAmount,
                    categoryId,
                    cardId: type === "expense" ? cardId : "",
                    memo,
                    item,
                    isReward: type === "expense" && reward,
                    excludedFromBudget: excluded,
                    installmentMonths: type === "expense" ? installmentMonths : 1,
                  },
            );
          }}
        >
          저장
        </Button>
        {editing && onDelete ? (
          <button
            type="button"
            className="w-full text-center text-[13px] font-medium text-[#F04452]"
            onClick={onDelete}
          >
            삭제
          </button>
        ) : null}
      </ModalShell>
    </AnimatedModal>
  );
}
