"use client";

import { useMemo, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatWon, parseWonInput } from "@/lib/money";
import { parseCardSmsForLedger } from "@/lib/card-sms";
import { type Dashboard, type TxType } from "@/lib/ledger-types";
import { buildMerchantCandidates } from "@/lib/chosung";
import { formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PostResult } from "./types";
import { INSTALLMENT_OPTIONS, LAST_CARD_KEY, selectableExpenseCategories, txAmountLabel, categoryTone } from "./helpers";
import { Card, ModalShell, WonInput, QuickAmountButtons, MerchantAutocompleteField, ToggleSwitch, StepProgressDots } from "./shared";

export function SmsPasteModal({
  dash,
  defaultDate,
  onClose,
  onApply,
}: {
  dash: Dashboard;
  defaultDate: string;
  onClose: () => void;
  onApply: (parsed: {
    amount: number;
    date: string | null;
    memo: string;
    categoryId: string;
    cardId: string | null;
  }) => void;
}) {
  const [raw, setRaw] = useState("");
  const expenseCats = selectableExpenseCategories(dash.categories);
  const parsed = raw.trim()
    ? parseCardSmsForLedger(raw, {
        referenceDate: defaultDate,
        cards: dash.cards.map((card) => ({
          id: card.id,
          name: card.name,
          active: card.active,
        })),
        categoryNames: expenseCats.map((cat) => cat.name),
      })
    : null;
  const category = parsed?.categoryName
    ? (expenseCats.find((cat) => cat.name === parsed.categoryName) ?? null)
    : null;
  const matchedCard = parsed?.cardId
    ? (dash.cards.find((card) => card.id === parsed.cardId) ?? null)
    : null;
  const canApply = Boolean(parsed && parsed.amount && category);

  return (
    <AnimatedModal open onClose={onClose} ariaLabel="카드 문자 붙여넣기">
      <ModalShell title="카드 문자 붙여넣기" onClose={onClose}>
        <p className="text-[12px] leading-5 text-[#8B95A1]">
          카드사 승인 문자를 그대로 붙여넣으면 금액·날짜·사용처·카테고리·카드를 자동으로 채워요.
          문자 내용은 기기 밖으로 보내지 않습니다.
        </p>
        <textarea
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="[Web발신] 신한카드(1234) 승인 12,500원(일시불) 12/22 12:30 스타벅스"
          className="min-h-[96px] w-full resize-none rounded-2xl border border-[#E5E8EB] bg-white px-3.5 py-3 text-[13px] leading-5 font-medium text-[#191F28] outline-none placeholder:text-[#B0B8C1] focus-visible:border-[#2DB87E] focus-visible:ring-3 focus-visible:ring-[#2DB87E]/15 dark:border-[#2A303C] dark:bg-[#171A21] dark:text-[#F2F4F6]"
        />
        {parsed ? (
          <Card className="space-y-1.5">
            {parsed.kind === "cancel" ? (
              <p className="text-[12px] font-medium tone-text-warn">
                취소 문자로 보여요. 정산·환급이라면 편집에서 ‘통계/예산에서 제외’를 켜 두세요.
              </p>
            ) : null}
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">금액</span>
              <span className="font-semibold">
                {parsed.amount ? formatWon(parsed.amount) : "금액을 찾지 못했어요"}
              </span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">날짜</span>
              <span className="font-medium">
                {parsed.date
                  ? formatKoreanDateShort(parsed.date)
                  : `오늘 (${formatKoreanDateShort(defaultDate)})`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="shrink-0 text-[#8B95A1]">사용처</span>
              <span className="truncate font-medium">{parsed.merchant || "찾지 못했어요"}</span>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[#8B95A1]">카테고리</span>
              <span className="font-medium">{category?.name ?? "직접 선택"}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="shrink-0 text-[#8B95A1]">카드</span>
              <span className="truncate font-medium">
                {matchedCard?.name ??
                  (parsed.cardLabel
                    ? `${parsed.cardLabel} (설정에 없는 카드)`
                    : "매칭 없음")}
              </span>
            </div>
          </Card>
        ) : null}
        <Button
          type="button"
          disabled={!canApply}
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            if (!parsed || !parsed.amount || !category) return;
            onApply({
              amount: parsed.amount,
              date: parsed.date,
              memo: parsed.merchant,
              categoryId: category.id,
              cardId: matchedCard?.id ?? null,
            });
          }}
        >
          바로 기록 입력란에 채우기
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

export function StepQuickEntryModal({
  dash,
  date,
  initialKind,
  onSubmit,
  onSaved,
  onClose,
}: {
  dash: Dashboard;
  date: string;
  initialKind: TxType;
  onSubmit: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onSaved: (message: string, undoId?: string) => void;
  onClose: () => void;
}) {
  const kind = initialKind;
  const expenseCats = selectableExpenseCategories(dash.categories);
  const incomeCats = dash.categories.filter((c) => c.kind === "income");
  const activeCards = (dash.cards ?? []).filter((c) => c.active);
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState("");
  const [cardId, setCardId] = useState<string | null>(null);
  const [resellBuy, setResellBuy] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [memo, setMemo] = useState("");
  const [item, setItem] = useState("");
  const [saving, setSaving] = useState(false);
  const candidates = useMemo(
    () => buildMerchantCandidates(dash.recentItems ?? dash.monthItems ?? []),
    [dash.recentItems, dash.monthItems],
  );
  const parsedAmount = parseWonInput(amount) ?? 0;
  const cats = kind === "income" ? incomeCats : expenseCats;
  const totalSteps = kind === "income" ? 3 : 5;
  const hideAmounts = dash.settings.hideAmounts;
  const skipInstallment = kind === "expense" && (cardId === "" || resellBuy);

  function goBack() {
    if (step > 1) setStep((prev) => prev - 1);
  }

  function chooseMethod(nextCardId: string) {
    setCardId(nextCardId);
    setStep(3);
  }

  function chooseCategory(nextCategoryId: string) {
    setCategoryId(nextCategoryId);
    setStep((prev) => prev + 1);
  }

  async function save(months: number, skipDetails = false) {
    if (parsedAmount <= 0 || saving) return;
    if (kind === "expense" && !categoryId) return;
    const finalMemo = skipDetails ? "" : memo.trim();
    const finalItem = skipDetails ? "" : item.trim();
    const isResell = kind === "expense" && resellBuy;
    setSaving(true);
    try {
      const result = await onSubmit(
        isResell
          ? {
              action: "add_resell_buy",
              date,
              title: finalItem || finalMemo || "리셀 매입",
              costAmount: parsedAmount,
              categoryId,
              cardId: cardId ?? "",
            }
          : kind === "income"
            ? {
                action: "add_tx",
                date,
                type: "income",
                amount: parsedAmount,
                categoryId,
                cardId: "",
                memo: finalMemo,
                item: finalItem,
                isReward: false,
                excludedFromBudget: false,
                installmentMonths: 1,
              }
            : {
                action: "add_tx",
                date,
                type: "expense",
                amount: parsedAmount,
                categoryId,
                cardId: cardId ?? "",
                memo: finalMemo,
                item: finalItem,
                isReward: false,
                excludedFromBudget: false,
                installmentMonths: months,
              },
      );
      if (!result) return;
      if (kind === "expense" && !isResell && typeof window !== "undefined") {
        window.localStorage.setItem(LAST_CARD_KEY, cardId ?? "");
      }
      const categoryName =
        cats.find((c) => c.id === categoryId)?.name ??
        (kind === "income" ? "수입" : "지출");
      onSaved(
        isResell
          ? `리셀 매입 ${txAmountLabel(parsedAmount, hideAmounts)} 등록했어요`
          : `${categoryName} ${kind === "income" ? "+" : ""}${txAmountLabel(parsedAmount, hideAmounts)} 저장했어요`,
        result.createdId,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function advanceFromDetails(skip: boolean) {
    if (skip) {
      setMemo("");
      setItem("");
    }
    if (kind === "expense" && !skipInstallment) {
      setStep(5);
      return;
    }
    void save(1, skip);
  }

  const title = kind === "income" ? "수입 기록" : "지출 기록";
  const stepSubtitle =
    kind === "income"
      ? step === 1
        ? "금액"
        : step === 2
          ? "카테고리"
          : "출처 · 품목"
      : step === 1
        ? "금액"
        : step === 2
          ? "결제 수단"
          : step === 3
            ? "카테고리"
            : step === 4
              ? "사용처 · 품목"
              : "할부";

  const amountStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        {kind === "income" ? "얼마를 받았나요?" : "얼마를 썼나요?"}
      </p>
      <WonInput value={amount} onChange={setAmount} placeholder="금액" />
      <QuickAmountButtons amount={amount} onAdd={setAmount} />
    </div>
  );

  const categoryStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        {kind === "income" ? "어떤 수입인가요?" : "어떤 항목인가요?"}
      </p>
      <div className="grid min-w-0 grid-cols-3 gap-1.5">
        {cats.map((c) => {
          const tone = categoryTone(c.color);
          return (
            <button
              key={c.id}
              type="button"
              disabled={saving}
              onClick={() => chooseCategory(c.id)}
              className="flex h-12 min-w-0 items-center justify-center gap-1 rounded-2xl px-2 text-[12.5px] font-medium transition-transform active:scale-[0.97] disabled:opacity-60"
              style={{ background: tone.bg, color: tone.fg }}
            >
              <span className="min-w-0 truncate">{c.name}</span>
            </button>
          );
        })}
      </div>
      {cats.length === 0 ? (
        <p className="py-3 text-center text-[12px] text-[#8B95A1]">
          선택할 항목이 없어요. 설정에서 항목을 추가해 주세요.
        </p>
      ) : null}
    </div>
  );

  const methodStep = (
    <div className="space-y-2.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        어떻게 결제했나요?
      </p>
      {activeCards.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            카드 선택
          </p>
          <div className="grid min-w-0 grid-cols-2 gap-1.5">
            {activeCards.map((card) => (
              <button
                key={card.id}
                type="button"
                disabled={saving}
                onClick={() => chooseMethod(card.id)}
                className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[#F2F4F6] px-2.5 text-[13px] font-medium text-[#191F28] transition-colors hover:bg-[#E5E8EB] disabled:opacity-60 dark:bg-[#1C212B] dark:text-[#F2F4F6] dark:hover:bg-[#20252f]"
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: card.color }}
                />
                <span className="min-w-0 truncate">{card.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        disabled={saving}
        onClick={() => chooseMethod("")}
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#F2F4F6] text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[#E5E8EB] disabled:opacity-60 dark:bg-[#1C212B] dark:text-[#C5CDD6] dark:hover:bg-[#20252f]"
      >
        현금(카드 없음)
      </button>
      <div className="min-w-0 max-w-full rounded-2xl bg-[#F7F8FA] px-4 py-3 dark:bg-[#1C212B]">
        <ToggleSwitch
          label="리셀 매입"
          checked={resellBuy}
          onChange={setResellBuy}
        />
        <p className="mt-1.5 text-[11px] leading-4 text-[#8B95A1]">
          생활비·예산에서는 빼고 카드 사용·실적에는 넣어요.
        </p>
      </div>
    </div>
  );

  const detailsStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        {kind === "income" ? "어디서 들어왔나요?" : "어디서 결제했나요?"}
      </p>
      <MerchantAutocompleteField
        label={kind === "income" ? "출처 / 메모" : "사용처(결제처)"}
        value={memo}
        onChange={setMemo}
        candidates={candidates}
        placeholder={
          kind === "income" ? "예: 월급, 중고나라" : "예: 쿠팡, 바나프레소"
        }
      />
      <div className="min-w-0 max-w-full space-y-1.5">
        <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          품목 (선택)
        </span>
        <Input
          value={item}
          onChange={(e) => setItem(e.target.value.slice(0, 80))}
          placeholder="예: 닭가슴살"
          maxLength={80}
          aria-label="품목"
        />
      </div>
      {kind === "expense" && resellBuy ? (
        <p className="text-[11px] text-[#8B95A1]">
          품목은 리셀 매입 제목으로 저장돼요.
        </p>
      ) : null}
    </div>
  );

  const installmentStep = (
    <div className="space-y-1.5">
      <p className="text-[12px] font-normal text-[#8B95A1]">
        할부를 선택하면 바로 저장돼요.
      </p>
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        {INSTALLMENT_OPTIONS.map((opt) => (
          <button
            key={opt.months}
            type="button"
            disabled={saving}
            onClick={() => void save(opt.months)}
            className={cn(
              "h-12 min-w-0 rounded-2xl text-[13px] font-medium transition-colors disabled:opacity-60",
              opt.months === 1
                ? "bg-[#2DB87E] text-white hover:bg-[#24A06D]"
                : "bg-[#F2F4F6] text-[#191F28] hover:bg-[#E5E8EB] dark:bg-[#1C212B] dark:text-[#F2F4F6] dark:hover:bg-[#20252f]",
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {parsedAmount > 0 ? (
        <p className="text-right text-[11.5px] font-normal text-[#8B95A1] tabular-nums">
          금액 {txAmountLabel(parsedAmount, hideAmounts)}
        </p>
      ) : null}
    </div>
  );

  const content =
    step === 1
      ? amountStep
      : kind === "income"
        ? step === 2
          ? categoryStep
          : detailsStep
        : step === 2
          ? methodStep
          : step === 3
            ? categoryStep
            : step === 4
              ? detailsStep
              : installmentStep;

  const footer =
    step === 1 ? (
      <Button
        type="button"
        disabled={parsedAmount <= 0 || saving}
        className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
        onClick={() => setStep(2)}
      >
        다음
      </Button>
    ) : (step === 4 && kind === "expense") ||
      (step === 3 && kind === "income") ? (
      <div className="grid min-w-0 grid-cols-[auto_1fr] gap-1.5">
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          className="h-11 rounded-xl px-4"
          onClick={() => advanceFromDetails(true)}
        >
          건너뛰기
        </Button>
        <Button
          type="button"
          disabled={saving}
          className="h-11 rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => advanceFromDetails(false)}
        >
          확인
        </Button>
      </div>
    ) : undefined;

  return (
    <AnimatedModal open onClose={onClose} ariaLabel={title}>
      <ModalShell
        title={title}
        subtitle={`${step}/${totalSteps} · ${stepSubtitle}${
          date !== todayKeyKst() ? ` · ${formatKoreanDateShort(date)} 기록` : ""
        }`}
        onClose={onClose}
        footer={footer}
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <button
            type="button"
            disabled={step === 1 || saving}
            onClick={goBack}
            className={cn(
              "flex items-center gap-0.5 rounded-full px-2 py-1 text-[12px] font-medium text-[#4E5968] transition-colors hover:bg-[#F2F4F6] dark:text-[#C5CDD6] dark:hover:bg-[#1C212B]",
              step === 1 && "invisible",
            )}
          >
            <ChevronLeft className="size-3.5" />
            이전
          </button>
          <StepProgressDots step={step} total={totalSteps} />
          <span className="w-10 text-right text-[11px] font-normal text-[#8B95A1] tabular-nums">
            {step}/{totalSteps}
          </span>
        </div>
        <div
          key={`${kind}-${step}`}
          className="ledger-step-panel min-w-0 max-w-full space-y-3"
        >
          {content}
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}
