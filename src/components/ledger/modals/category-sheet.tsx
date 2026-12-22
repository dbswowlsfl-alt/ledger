"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseManWonInput, toManWonInput } from "@/lib/money";
import { type Dashboard, type FoodBucket } from "@/lib/ledger-types";
import { cn } from "@/lib/utils";

import { BUCKET_OPTIONS, CATEGORY_COLOR_PALETTE, categoryTone, nearestPaletteColor } from "../helpers";
import { Field, ModalShell, ManWonInput } from "../shared";

export function CategorySheet({
  open,
  categoryId,
  dash,
  onClose,
  onAction,
}: {
  open: boolean;
  categoryId: string | "new" | "new-income" | null;
  dash: Dashboard;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
}) {
  const isNew = categoryId === "new" || categoryId === "new-income";
  const category = !isNew && categoryId
    ? (dash.categories.find((item) => item.id === categoryId) ?? null)
    : null;
  const isIncome = category ? category.kind === "income" : categoryId === "new-income";
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(CATEGORY_COLOR_PALETTE[0].color);
  const [limit, setLimit] = useState("");
  const [bucket, setBucket] = useState<FoodBucket | "">("");

  useEffect(() => {
    if (!open) return;
    const current =
      categoryId && categoryId !== "new" && categoryId !== "new-income"
        ? (dash.categories.find((item) => item.id === categoryId) ?? null)
        : null;
    const nextIsIncome =
      current?.kind === "income" || categoryId === "new-income";
    setName(current?.name ?? "");
    setColor(
      current?.color ??
        (nextIsIncome ? CATEGORY_COLOR_PALETTE[4].color : CATEGORY_COLOR_PALETTE[0].color),
    );
    setLimit(toManWonInput(current?.weeklyLimit || 0));
    setBucket(current?.foodBucket ?? "");
    // Reset when the sheet opens for a category, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, categoryId]);

  const selectedPalette = nearestPaletteColor(color);
  const previewTone = categoryTone(color);

  return (
    <AnimatedModal
      open={open}
      onClose={onClose}
      ariaLabel={category ? `${category.name} 편집` : "항목 추가"}
    >
      <ModalShell
        title={category ? category.name : "항목 추가"}
        subtitle={isIncome ? "수입 카테고리" : "지출 카테고리"}
        onClose={onClose}
      >
        <Field label="이름">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isIncome ? "예: 상여금" : "예: 간식"}
            maxLength={20}
            aria-label="항목 이름"
          />
        </Field>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">색상</p>
            <span
              className="max-w-[55%] truncate rounded-full px-3 py-1 text-[12px] font-medium"
              style={{ background: previewTone.bg, color: previewTone.fg }}
            >
              {name.trim() || (isIncome ? "수입 항목" : "지출 항목")}
            </span>
          </div>
          <div
            className="grid grid-cols-5 gap-2"
            role="group"
            aria-label="카테고리 색상 선택"
          >
            {CATEGORY_COLOR_PALETTE.map((option) => {
              const selected =
                selectedPalette.toLowerCase() === option.color.toLowerCase();
              const tone = categoryTone(option.color);
              return (
                <button
                  key={option.color}
                  type="button"
                  aria-label={`${option.label} 색상`}
                  aria-pressed={selected}
                  title={option.label}
                  className={cn(
                    "grid h-10 place-items-center rounded-2xl transition-transform active:scale-95",
                    selected
                      ? "ring-2 ring-[#191F28] ring-offset-2 dark:ring-[#F2F4F6] dark:ring-offset-[#171A21]"
                      : "ring-1 ring-black/[0.06] dark:ring-white/[0.08]",
                  )}
                  style={{ background: tone.bg, color: tone.fg }}
                  onClick={() => setColor(option.color)}
                >
                  {selected ? <Check className="size-4" strokeWidth={3} /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {!isIncome ? (
          <>
            <Field label="주간 한도">
              <ManWonInput value={limit} onChange={setLimit} />
            </Field>
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">식비 구분</p>
              <div className="grid grid-cols-3 gap-1">
                {BUCKET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id || "none"}
                    type="button"
                    onClick={() => setBucket(opt.id)}
                    className={cn(
                      "rounded-xl py-2 text-[12px] font-medium",
                      bucket === opt.id
                        ? "bg-[#2DB87E] text-white"
                        : "bg-[#F4F5F7] text-[#4E5968] dark:bg-[#1C212B]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : null}

        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            const common = { name, color };
            onAction(
              category
                ? {
                    action: "update_category",
                    id: category.id,
                    ...common,
                    ...(category.kind === "expense"
                      ? {
                          weeklyLimit: parseManWonInput(limit) ?? 0,
                          foodBucket: bucket || null,
                        }
                      : {}),
                  }
                : {
                    action: "add_category",
                    kind: isIncome ? "income" : "expense",
                    ...common,
                    ...(isIncome
                      ? {}
                      : {
                          weeklyLimit: parseManWonInput(limit) ?? 0,
                          foodBucket: bucket || null,
                        }),
                  },
            );
            onClose();
          }}
        >
          저장
        </Button>
        {category ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-xl text-[#F04452]"
            onClick={() => {
              onAction({ action: "delete_category", id: category.id });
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
