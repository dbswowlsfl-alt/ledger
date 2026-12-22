"use client";

import { useState } from "react";
import { AnimatedModal } from "@/components/animated-modal";
import { Input } from "@/components/ui/input";
import { type Dashboard, type Transaction } from "@/lib/ledger-types";

import { PostResult } from "./types";
import { money } from "./helpers";
import { ModalShell, BulkActionBar, PrepaidSourceSheet, CardPickSheet, TxList } from "./shared";

export function SearchSheet({
  open,
  dash,
  hide,
  onClose,
  onEdit,
  onBulk,
  onToast,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onEdit: (item: Transaction) => void;
  onBulk: (body: Record<string, unknown>) => Promise<PostResult | null>;
  onToast: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [prepaidOpen, setPrepaidOpen] = useState(false);
  const [cardPickOpen, setCardPickOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const q = query.trim().toLowerCase();
  const items = (dash.recentItems ?? dash.monthItems).filter((item) => {
    if (!q) return true;
    return (
      item.categoryName.toLowerCase().includes(q) ||
      item.memo.toLowerCase().includes(q) ||
      item.item.toLowerCase().includes(q) ||
      String(item.amount).includes(q) ||
      (item.cardName ?? "").toLowerCase().includes(q)
    );
  });
  const visible = items.slice(0, 30);
  const expenseTotal = items
    .filter((item) => item.type === "expense")
    .reduce((s, item) => s + item.amount, 0);
  const incomeTotal = items
    .filter((item) => item.type === "income")
    .reduce((s, item) => s + item.amount, 0);
  const excludedCount = items.filter((item) => item.excludedFromBudget).length;
  const selectedItems = visible.filter((item) => selectedIds.has(item.id));
  const allExcluded =
    selectedItems.length > 0 && selectedItems.every((item) => item.excludedFromBudget);

  function exitSelect() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setPrepaidOpen(false);
    setCardPickOpen(false);
  }

  function close() {
    exitSelect();
    onClose();
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk(
    body: Record<string, unknown>,
    successMessage: string,
  ): Promise<void> {
    if (bulkBusy || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const ids = [...selectedIds];
      const next = await onBulk({ action: "bulk_update_tx", ids, ...body });
      if (next) {
        exitSelect();
        onToast(successMessage);
      }
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <>
      <AnimatedModal open={open} onClose={close} ariaLabel="기록 검색">
      <ModalShell
        title="기록 검색"
        onClose={close}
        footer={
          selectMode ? (
            <BulkActionBar
              className="-mx-2 -my-2"
              count={selectedIds.size}
              excludeLabel={allExcluded ? "정산 제외 해제" : "정산 제외"}
              onPrepaid={() => setPrepaidOpen(true)}
              onExclude={() =>
                void runBulk(
                  { op: "exclude", payload: { excluded: !allExcluded } },
                  allExcluded
                    ? "정산 제외를 풀었어요"
                    : `${selectedIds.size}건 정산에서 제외했어요`,
                )
              }
              onCard={() => setCardPickOpen(true)}
              onCancel={exitSelect}
            />
          ) : undefined
        }
      >
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIds(new Set());
          }}
          placeholder="사용처, 품목, 카테고리, 금액"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            총 {items.length}건 · 합계 {money(expenseTotal, hide)}
            {incomeTotal > 0 ? ` · 수입 ${money(incomeTotal, hide)}` : ""}
            {excludedCount > 0 ? ` · 통계 제외 ${excludedCount}건` : ""}
          </p>
          {visible.length > 0 && !selectMode ? (
            <button
              type="button"
              className="shrink-0 rounded-full bg-[#F2F4F6] px-2.5 py-1 text-[11.5px] font-medium text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]"
              onClick={() => {
                setSelectedIds(new Set());
                setSelectMode(true);
              }}
            >
              선택
            </button>
          ) : null}
        </div>
        <TxList
          items={visible}
          hide={hide}
          onEdit={onEdit}
          emptyTitle={q ? "찾는 기록이 없어요" : "아직 기록이 없어요"}
          emptyHint={q ? "다른 검색어로 찾아보세요." : undefined}
          selectionActive={selectMode}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
        />
      </ModalShell>
    </AnimatedModal>
      {prepaidOpen ? (
        <PrepaidSourceSheet
          count={selectedIds.size}
          busy={bulkBusy}
          fixed
          onClose={() => setPrepaidOpen(false)}
          onSubmit={(source) =>
            void runBulk(
              { op: "prepaid", payload: { source } },
              `${selectedIds.size}건 선결제 처리했어요`,
            )
          }
        />
      ) : null}
      {cardPickOpen ? (
        <CardPickSheet
          count={selectedIds.size}
          cards={dash.cards ?? []}
          busy={bulkBusy}
          fixed
          onClose={() => setCardPickOpen(false)}
          onPick={(cardId) =>
            void runBulk(
              { op: "card", payload: { cardId } },
              cardId ? "카드를 바꿨어요" : "카드를 비웠어요",
            )
          }
        />
      ) : null}
    </>
  );
}
