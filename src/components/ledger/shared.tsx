"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatManWon, formatManWonInput, formatWonInput, parseWonInput } from "@/lib/money";
import { splitBenefitTags } from "@/lib/benefit-tags";
import { firstInstallmentAmount } from "@/lib/installment";
import { type CardSpend, type CategorySpend, type Dashboard, type Transaction } from "@/lib/ledger-types";
import { suggestMerchants } from "@/lib/chosung";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";

import { QUICK_AMOUNTS, PREPAID_SOURCE_CHIPS, money, compactMoney, formatRatio, MeterTone, toneFill, statusClass, barClass, txTitle, categoryBadge, BENEFIT_CHIP_TONES } from "./helpers";

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
        {label}
      </span>
      {children}
    </label>
  );
}

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-[22px] bg-[#F7F8FA] px-4 py-3.5 dark:bg-[#1C212B]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-0 w-full min-w-0 max-w-full flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-5 pb-3">
        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
            {title}
          </p>
          {subtitle ? (
            <p className="mt-0.5 text-[11.5px] font-normal text-[#8B95A1]">{subtitle}</p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="닫기"
          className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] dark:hover:bg-[#1C212B]"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 min-w-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-x-none px-5 pt-1 pb-5 [&>*]:min-w-0 [&>*]:max-w-full">
        {children}
      </div>
      {footer ? (
        <div className="shrink-0 border-t border-[#F2F4F6] px-5 py-3 dark:border-[#2A303C]">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

export function PrepaidSourcePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex min-w-0 max-w-full flex-wrap gap-1.5">
        {PREPAID_SOURCE_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onChange(value === chip ? "" : chip)}
            className={cn(
              "rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
              value === chip
                ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#191F28]"
                : "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
            )}
          >
            {chip}
          </button>
        ))}
      </div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, 40))}
        placeholder="어느 통장인지 / 어디서 생겼는지"
        maxLength={40}
      />
    </div>
  );
}

export function BulkActionBar({
  count,
  excludeLabel = "정산 제외",
  onPrepaid,
  onExclude,
  onCard,
  onCancel,
  className,
}: {
  count: number;
  excludeLabel?: string;
  onPrepaid: () => void;
  onExclude: () => void;
  onCard: () => void;
  onCancel: () => void;
  className?: string;
}) {
  const disabled = count === 0;
  const actionClass =
    "h-9 rounded-xl bg-white/10 px-2 text-[12px] font-medium text-white whitespace-nowrap transition-colors enabled:hover:bg-white/20 enabled:active:bg-white/25 disabled:opacity-35 dark:bg-black/[0.06] dark:text-[#191F28] dark:enabled:hover:bg-black/10";
  return (
    <div
      role="toolbar"
      aria-label="선택한 내역 일괄 처리"
      className={cn(
        "rounded-[22px] bg-[#191F28]/95 p-2.5 shadow-[0_14px_34px_rgba(25,31,40,0.28)] backdrop-blur-md dark:bg-[#F2F4F6]/95",
        className,
      )}
    >
      <div className="flex items-center justify-between px-1.5 pb-2">
        <span className="text-[12px] font-medium tabular-nums text-white dark:text-[#191F28]">
          {count}건 선택
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="text-[12px] font-normal text-white/60 dark:text-[#191F28]/60"
        >
          취소
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" disabled={disabled} className={actionClass} onClick={onPrepaid}>
          선결제
        </button>
        <button type="button" disabled={disabled} className={actionClass} onClick={onExclude}>
          {excludeLabel}
        </button>
        <button type="button" disabled={disabled} className={actionClass} onClick={onCard}>
          카드 변경
        </button>
      </div>
    </div>
  );
}

export function PrepaidSourceSheet({
  count,
  busy,
  fixed,
  onClose,
  onSubmit,
}: {
  count: number;
  busy: boolean;
  fixed?: boolean;
  onClose: () => void;
  onSubmit: (source: string) => void;
}) {
  const [source, setSource] = useState("");
  return (
    <AnimatedModal open onClose={onClose} ariaLabel="선결제 처리" fixed={fixed}>
      <ModalShell title={count > 0 ? `선결제 · ${count}건` : "선결제"} onClose={onClose}>
        <PrepaidSourcePicker value={source} onChange={setSource} />
        <Button
          type="button"
          disabled={busy}
          className="h-11 w-full rounded-2xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => onSubmit(source.trim())}
        >
          선결제 처리
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}

export function CardPickSheet({
  count,
  cards,
  busy,
  fixed,
  onClose,
  onPick,
}: {
  count: number;
  cards: Dashboard["cards"];
  busy: boolean;
  fixed?: boolean;
  onClose: () => void;
  onPick: (cardId: string) => void;
}) {
  const active = cards.filter((card) => card.active);
  return (
    <AnimatedModal open onClose={onClose} ariaLabel="카드 변경" fixed={fixed}>
      <ModalShell title={count > 0 ? `카드 변경 · ${count}건` : "카드 변경"} onClose={onClose}>
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onPick("")}
            className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F8FA] px-4 py-3 text-left text-[14px] font-medium text-[#4E5968] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1C212B] dark:text-[#C5CDD6]"
          >
            <span className="size-2.5 shrink-0 rounded-full bg-[#B0B8C1]" />
            카드 없음
          </button>
          {active.map((card) => (
            <button
              key={card.id}
              type="button"
              disabled={busy}
              onClick={() => onPick(card.id)}
              className="flex w-full items-center gap-2.5 rounded-2xl bg-[#F7F8FA] px-4 py-3 text-left text-[14px] font-medium text-[#191F28] transition-colors enabled:hover:bg-[#F2F4F6] disabled:opacity-50 dark:bg-[#1C212B] dark:text-[#F2F4F6]"
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: card.color }}
              />
              <span className="truncate">{card.name}</span>
            </button>
          ))}
        </div>
      </ModalShell>
    </AnimatedModal>
  );
}

export function AccordionSection({
  title,
  summary,
  action,
  defaultOpen = false,
  children,
}: {
  title: string;
  summary?: React.ReactNode;
  action?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="px-0 py-0">
      <div className="flex items-center gap-1 pr-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 px-4 py-3.5 text-left"
        >
          <span className="shrink-0 text-[14px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
            {title}
          </span>
          {summary ? (
            <span className="min-w-0 flex-1 truncate text-right text-[12px] font-normal text-[#8B95A1]">
              {summary}
            </span>
          ) : (
            <span className="flex-1" />
          )}
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              open ? "rotate-180" : "",
            )}
          />
        </button>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div
        aria-hidden={!open}
        className={cn(
          "grid min-w-0 transition-[grid-template-rows,opacity] duration-200 ease-out",
          open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 min-w-0 overflow-hidden">
          <div className="min-w-0 px-4 pb-3.5">{children}</div>
        </div>
      </div>
    </Card>
  );
}

export function WonInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 max-w-full items-center gap-2", className)}>
      <Input
        value={value}
        onChange={(e) => onChange(formatWonInput(e.target.value))}
        placeholder={placeholder}
        inputMode="numeric"
        className="min-w-0 flex-1"
      />
      <span className="shrink-0 text-[13px] font-medium text-[#8B95A1] dark:text-[#8B95A1]">
        원
      </span>
    </div>
  );
}

export function ManWonInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Input
        value={value}
        onChange={(e) => onChange(formatManWonInput(e.target.value))}
        placeholder={placeholder}
        inputMode="decimal"
        className="min-w-0 flex-1"
      />
      <span className="shrink-0 text-[13px] font-medium text-[#8B95A1] dark:text-[#8B95A1]">
        만원
      </span>
    </div>
  );
}

export function QuickAmountButtons({
  amount,
  onAdd,
}: {
  amount: string;
  onAdd: (next: string) => void;
}) {
  return (
    <div className="grid min-w-0 max-w-full grid-cols-4 gap-1.5">
      {QUICK_AMOUNTS.map((delta) => (
        <button
          key={delta}
          type="button"
          className="h-10 min-w-0 rounded-xl bg-[#F2F4F6] text-[13px] font-medium text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
          onClick={() => {
            const current = parseWonInput(amount) ?? 0;
            onAdd(formatWonInput(String(current + delta)));
          }}
        >
          +{delta / 10000}만
        </button>
      ))}
      <button
        type="button"
        aria-label="금액 비우기"
        title="금액 비우기"
        className="flex h-10 min-w-0 items-center justify-center rounded-xl bg-[#F2F4F6] text-[16px] font-medium text-[#8B95A1] dark:bg-[#1C212B]"
        onClick={() => onAdd("")}
      >
        ×
      </button>
    </div>
  );
}

export function MerchantAutocompleteField({
  label,
  value,
  onChange,
  candidates,
  placeholder,
}: {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  candidates: readonly string[];
  placeholder?: string;
}) {
  const suggestions = useMemo(
    () => suggestMerchants(candidates, value, 6),
    [candidates, value],
  );
  return (
    <div className="min-w-0 max-w-full space-y-1.5">
      {label ? (
        <span className="block text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          {label}
        </span>
      ) : null}
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, 80))}
        placeholder={placeholder}
        maxLength={80}
        aria-label={label ?? placeholder ?? "사용처"}
      />
      {suggestions.length > 0 ? (
        <div
          className="flex min-w-0 max-w-full flex-wrap gap-1.5"
          role="listbox"
          aria-label="사용처 자동완성"
        >
          {suggestions.map((word) => (
            <button
              key={word}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => onChange(word)}
              className="max-w-full truncate rounded-full bg-[#E5F6EE] px-2.5 py-1.5 text-[12px] font-medium text-[#178556] transition-colors hover:bg-[#d7f0e4] dark:bg-[#163528] dark:text-[#8EE0B8] dark:hover:bg-[#1b4030]"
            >
              {word}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function CategoryBadge({
  name,
  color,
  small,
}: {
  name: string;
  color?: string | null;
  small?: boolean;
}) {
  const badge = categoryBadge(name, color);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center font-semibold",
        small ? "size-6 rounded-lg text-[11px]" : "size-8 rounded-xl text-[13px]",
      )}
      style={{ background: badge.bg, color: badge.fg }}
    >
      {badge.mark}
    </span>
  );
}

export function BenefitTags({
  benefit,
  className,
}: {
  benefit: string | null | undefined;
  className?: string;
}) {
  const tags = splitBenefitTags(benefit);
  if (tags.length === 0) return null;
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((tag, index) => (
        <span
          key={`${index}-${tag}`}
          className={cn(
            "inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-[11px] leading-[1.3] font-medium",
            BENEFIT_CHIP_TONES[index % BENEFIT_CHIP_TONES.length],
          )}
        >
          {tag}
        </span>
      ))}
    </span>
  );
}

export function LimitRow({ item, hide }: { item: CategorySpend; hide: boolean }) {
  const width = Math.min(100, Math.round(item.ratio * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="flex items-center gap-2 font-medium text-[#191F28] dark:text-[#F2F4F6]">
          <CategoryBadge name={item.name} color={item.color} />
          {item.name}
        </span>
        <span className={cn("font-medium", statusClass(item.status))}>
          {item.weeklyLimit > 0
            ? `${money(Math.max(0, item.remaining), hide)} 남음`
            : money(item.spent, hide)}
        </span>
      </div>
      {item.weeklyLimit > 0 ? (
        <div className="flex items-center justify-between text-[12px] text-[#8B95A1]">
          <span>
            {money(item.spent, hide)} / {money(item.weeklyLimit, hide)}
          </span>
          <span className={cn("font-medium", statusClass(item.status))}>
            {formatRatio(item.ratio)}
          </span>
        </div>
      ) : null}
      <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#2A303C]">
        <div
          className={cn("h-full rounded-full", barClass(item.status))}
          style={{ width: `${item.weeklyLimit > 0 ? width : 0}%` }}
        />
      </div>
      {item.status === "warn" ? (
        <p className="text-[11px] tone-text-warn">주간 한도의 80%를 넘었습니다.</p>
      ) : null}
      {item.status === "over" ? (
        <p className="text-[11px] tone-text-over">이번 주 한도를 넘었습니다.</p>
      ) : null}
    </div>
  );
}

export function TxList({
  items,
  hide,
  onEdit,
  emptyTitle,
  emptyHint,
  showDate = true,
  selectionActive = false,
  selectedIds,
  onToggleSelect,
}: {
  items: Transaction[];
  hide: boolean;
  onEdit?: (item: Transaction) => void;
  emptyTitle?: string;
  emptyHint?: string;
  showDate?: boolean;
  selectionActive?: boolean;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1 py-5 text-center">
        <p className="text-[13px] font-normal text-[#8B95A1]">
          {emptyTitle ?? "아직 기록이 없어요."}
        </p>
        {emptyHint ? <p className="text-[12px] text-[#B0B8C1]">{emptyHint}</p> : null}
      </div>
    );
  }
  const selecting = selectionActive && Boolean(onToggleSelect);
  return (
    <div className="overflow-hidden rounded-[18px] bg-white ring-1 ring-black/[0.05] dark:bg-[#1C212B] dark:ring-white/[0.06]">
      <ul className="divide-y divide-[#F2F4F6] dark:divide-[#2A303C]">
        {items.map((item) => {
          const badge = categoryBadge(item.categoryName, item.categoryColor);
          const title = txTitle(item);
          const selected = selectedIds?.has(item.id) ?? false;
          const subParts = [
            item.memo || item.item ? item.categoryName : null,
            item.cardName,
            showDate ? formatKoreanDateShort(item.date) : null,
          ].filter(Boolean);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={selecting ? selected : undefined}
                className={cn(
                  "flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors enabled:active:bg-[#F7F8FA] disabled:cursor-default dark:enabled:active:bg-[#20252f]",
                  selecting && selected ? "bg-[#F3FBF7] dark:bg-[#163528]/50" : "",
                )}
                onClick={() => (selecting ? onToggleSelect?.(item.id) : onEdit?.(item))}
                disabled={!selecting && !onEdit}
              >
                {selecting ? (
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border transition-colors",
                      selected
                        ? "border-[#2DB87E] bg-[#2DB87E] text-white"
                        : "border-[#D7DCE1] bg-white text-transparent dark:border-[#3A414D] dark:bg-[#171A21]",
                    )}
                  >
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                ) : (
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold"
                    style={{ background: badge.bg, color: badge.fg }}
                  >
                    {badge.mark}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-medium tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
                      {title}
                    </span>
                    {item.resellBuy ? (
                      <span className="shrink-0 rounded-full bg-[#E7F5EE] px-1.5 py-0.5 text-[10px] font-medium text-[#1B7F5B] dark:bg-[#163528] dark:text-[#8EE0B8]">
                        리셀 매입
                      </span>
                    ) : item.isReward ? (
                      <span className="shrink-0 rounded-full bg-[#FFF4E5] px-1.5 py-0.5 text-[10px] font-medium text-[#C9842A]">
                        보상
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#8B95A1]">
                    {subParts.length > 0 ? (
                      <span className="truncate">{subParts.join(" · ")}</span>
                    ) : null}
                    {item.type === "expense" && item.prepaid ? (
                      <span className="shrink-0 rounded-full bg-[#E9F2FC] px-1.5 py-0.5 text-[10px] font-medium text-[#2C6BA8] dark:bg-[#16283D] dark:text-[#98C5F3]">
                        {item.prepaidSource
                          ? `선결제 · ${item.prepaidSource}`
                          : "선결제"}
                      </span>
                    ) : null}
                    {item.type === "expense" && item.installmentMonths > 1 ? (
                      <span className="shrink-0 rounded-full bg-[#F2ECFB] px-1.5 py-0.5 text-[10px] font-medium text-[#6C4CA8] dark:bg-[#2A213D] dark:text-[#C9B2F3]">
                        {item.installmentMonths}개월 할부
                        {hide
                          ? ""
                          : ` · 월 ${formatManWon(firstInstallmentAmount(item.amount, item.installmentMonths))}`}
                      </span>
                    ) : null}
                    {item.excludedFromBudget && !item.resellBuy ? (
                      <span className="shrink-0 rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-medium text-[#8B95A1] dark:bg-[#171A21]">
                        제외
                      </span>
                    ) : null}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[15px] font-semibold tracking-tight tabular-nums",
                    item.excludedFromBudget
                      ? "text-[#8B95A1]"
                      : item.type === "income"
                        ? "tone-text-ok"
                        : "text-[#191F28] dark:text-[#F2F4F6]",
                  )}
                >
                  {item.type === "income" ? "+" : "-"}
                  {money(item.amount, hide)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ProgressBar({
  value,
  max,
  tone = "green",
}: {
  value: number;
  max: number;
  tone?: MeterTone;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-[#E5E8EB] dark:bg-[#2A303C]">
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.round(ratio * 100)}%`, background: toneFill(tone) }}
      />
    </div>
  );
}

export function CategoryDonut({
  slices,
  hide,
}: {
  slices: Array<{ name: string; amount: number; color: string }>;
  hide: boolean;
}) {
  const total = slices.reduce((s, item) => s + item.amount, 0);
  const size = 132;
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <Card>
      <p className="mb-3 text-[14px] font-semibold">어디에 썼나</p>
      {total <= 0 ? (
        <p className="text-[13px] text-[#8B95A1]">이번 달 지출이 아직 없습니다.</p>
      ) : (
        <div className="flex items-center gap-4">
          <div className="relative size-[132px] shrink-0">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                className="text-[#E5E8EB] dark:text-[#2A303C]"
                stroke="currentColor"
                strokeWidth={stroke}
              />
              {slices.map((slice) => {
                const ratio = slice.amount / total;
                const dash = c * ratio;
                const circle = (
                  <circle
                    key={slice.name}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={stroke}
                    strokeDasharray={`${dash} ${c - dash}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += dash;
                return circle;
              })}
            </svg>
            <div className="absolute inset-0 grid place-items-center">
              <span className="text-[13px] font-semibold">{money(total, hide)}</span>
            </div>
          </div>
          <ul className="min-w-0 flex-1 space-y-1.5">
            {slices.map((slice) => (
              <li key={slice.name} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <CategoryBadge name={slice.name} color={slice.color} small />
                  <span className="truncate font-medium">{slice.name}</span>
                </span>
                <span className="shrink-0 font-semibold">
                  {formatRatio(slice.amount / total)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function CheckRow({
  label,
  hint,
  done,
  onToggle,
}: {
  label: string;
  hint?: string;
  done: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 rounded-xl bg-white px-3 py-2.5 text-left dark:bg-[#171A21]"
    >
      <span>
        <span className="block text-[13px] font-medium">{label}</span>
        {hint ? <span className="block text-[11px] text-[#8B95A1]">{hint}</span> : null}
      </span>
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[11px] font-medium",
          done ? "bg-[#E5F6EE] text-[#1F9D6A]" : "bg-[#F4F5F7] text-[#8B95A1]",
        )}
      >
        {done ? "완료" : "확인"}
      </span>
    </button>
  );
}

export function ToggleSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-3 rounded-xl text-left text-[14px] font-medium outline-none"
    >
      <span className="min-w-0 flex-1 text-left">{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#2DB87E]/40 group-focus-visible:ring-offset-2 dark:group-focus-visible:ring-[#3DBE86]/40 dark:group-focus-visible:ring-offset-[#171A21]",
          checked ? "bg-[#2DB87E] dark:bg-[#3DBE86]" : "bg-[#D7DCE1] dark:bg-[#3A414D]",
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full bg-white shadow-sm transition-transform duration-200",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

export function CardSpendList({
  dash,
  hide,
}: {
  dash: Dashboard;
  hide: boolean;
}) {
  if ((dash.cardSpend ?? []).length === 0) {
    return (
      <p className="text-[13px] text-[#8B95A1]">아직 등록한 카드가 없어요.</p>
    );
  }
  return (
    <div className="space-y-3">
      {(dash.cardSpend ?? []).map((card) => (
        <CardSpendRow key={card.cardId} card={card} hide={hide} />
      ))}
      {dash.unassignedCardSpend > 0 ? (
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-[#8B95A1]">카드 없음</span>
          <span className="font-medium">{money(dash.unassignedCardSpend, hide)}</span>
        </div>
      ) : null}
    </div>
  );
}

export function CardSpendRow({ card, hide }: { card: CardSpend; hide: boolean }) {
  const limitTone =
    card.status === "over" ? "over" : card.status === "warn" ? "warn" : "green";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-[14px] font-semibold">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: card.color }} />
          <span className="truncate">{card.name}</span>
        </span>
        <span className="shrink-0 text-[14px] font-semibold">{money(card.spent, hide)}</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <div className="min-w-0 rounded-xl bg-[#F7F8FA] px-2 py-1.5 dark:bg-[#1C212B]">
          <p className="truncate text-[10px] font-normal text-[#8B95A1]">실제 사용</p>
          <p className="truncate text-[12px] font-semibold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
            {money(card.spent, hide)}
          </p>
        </div>
        <div className="min-w-0 rounded-xl bg-[#F7F8FA] px-2 py-1.5 dark:bg-[#1C212B]">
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
        <div className="min-w-0 rounded-xl bg-[#F7F8FA] px-2 py-1.5 dark:bg-[#1C212B]">
          <p className="truncate text-[10px] font-normal text-[#8B95A1]">결제일 납부액</p>
          <p className="truncate text-[12px] font-semibold tabular-nums text-[#1F9D6A]">
            {money(card.nextMonthExpected, hide)}
          </p>
        </div>
      </div>
      {card.paybackDeduction > 0 ? (
        <p className="text-right text-[11px] font-medium tabular-nums text-[#1F9D6A]">
          모두의카드 페이백 차감 −{money(card.paybackDeduction, hide)}
        </p>
      ) : null}
      {card.monthLimit > 0 ? (
        <>
          <div className="flex items-center justify-between text-[12px] text-[#8B95A1]">
            <span>
              {money(card.spent, hide)} / {compactMoney(card.monthLimit, hide)}
            </span>
            <span className={cn("font-medium", statusClass(card.status))}>
              {formatRatio(card.ratio)}
              {" · "}
              {card.remaining >= 0
                ? `${compactMoney(card.remaining, hide)} 남음`
                : `${compactMoney(Math.abs(card.remaining), hide)} 초과`}
            </span>
          </div>
          <ProgressBar value={card.spent} max={card.monthLimit} tone={limitTone} />
        </>
      ) : (
        <p className="text-[12px] text-[#8B95A1]">한도 없음</p>
      )}
      {card.performanceTarget > 0 ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span
              className={cn(
                "font-medium",
                card.performanceMet ? "tone-text-ok" : "tone-text-warn",
              )}
            >
              {card.performanceMet
                ? "실적 충족"
                : `실적 ${compactMoney(card.performanceRemaining, hide)} 남음 · 하루 ${compactMoney(card.performanceDailyNeed, hide)}`}
            </span>
            <span className="text-[#8B95A1]">{formatRatio(card.performanceRatio)}</span>
          </div>
          <ProgressBar
            value={card.spent}
            max={card.performanceTarget}
            tone={card.performanceMet ? "green" : "warn"}
          />
        </div>
      ) : (
        <p className="text-[12px] text-[#8B95A1]">실적 없음</p>
      )}
      {card.billingDay > 0 ? (
        <p className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
          {card.billingDay}일 결제 {money(card.dueAmount, hide)}
          {card.daysUntilDue === 0 ? " · 오늘" : ` · ${card.daysUntilDue}일 뒤`}
          {card.prepaidDeduction > 0
            ? ` · 선결제 ${money(card.prepaidDeduction, hide)} 차감`
            : ""}
          {card.paybackDeduction > 0
            ? ` · 페이백 ${money(card.paybackDeduction, hide)} 차감`
            : ""}
        </p>
      ) : null}
      <BenefitTags benefit={card.benefit} className="mt-0.5" />
    </div>
  );
}

export function StepProgressDots({ step, total }: { step: number; total: number }) {
  return (
    <span
      className="flex items-center gap-1.5"
      aria-label={`${step} / ${total} 단계`}
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn(
            "size-1.5 rounded-full transition-colors",
            index < step
              ? "bg-[#2DB87E] dark:bg-[#3DBE86]"
              : "bg-[#E5E8EB] dark:bg-[#2A303C]",
          )}
        />
      ))}
    </span>
  );
}
