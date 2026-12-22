"use client";

import { useEffect, useState } from "react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseManWonInput, toManWonInput } from "@/lib/money";
import { type Dashboard } from "@/lib/ledger-types";

import { money, formatRatio } from "../helpers";
import { Field, ModalShell, ManWonInput } from "../shared";

export function GoalSheet({
  open,
  goalId,
  dash,
  hide,
  onClose,
  onAction,
}: {
  open: boolean;
  goalId: string | "new" | null;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
}) {
  const goal = (dash.savingsGoals ?? []).find((item) => item.id === goalId) ?? null;
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    if (!open) return;
    const current = (dash.savingsGoals ?? []).find((item) => item.id === goalId) ?? null;
    setName(current?.name ?? "");
    setTarget(toManWonInput(current?.targetAmount || 0));
    setSaved(toManWonInput(current?.savedAmount || 0));
    // Reset when the sheet opens for a goal, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, goalId]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel={goal ? goal.name : "저축 목표"}>
      <ModalShell title={goal ? goal.name : "저축 목표 추가"} onClose={onClose}>
        {goal ? (
          <p className="text-[12px] text-[#8B95A1]">
            {money(goal.savedAmount, hide)} / {money(goal.targetAmount, hide)} ·{" "}
            {formatRatio(goal.ratio)}
          </p>
        ) : null}
        <Field label="목표 이름">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 여행 자금" />
        </Field>
        <Field label="목표 금액">
          <ManWonInput value={target} onChange={setTarget} />
        </Field>
        <Field label="지금까지 모은 금액">
          <ManWonInput value={saved} onChange={setSaved} />
        </Field>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            onAction(
              goal
                ? {
                    action: "update_savings_goal",
                    id: goal.id,
                    name,
                    targetAmount: parseManWonInput(target) ?? 0,
                    savedAmount: parseManWonInput(saved) ?? 0,
                  }
                : {
                    action: "add_savings_goal",
                    name,
                    targetAmount: parseManWonInput(target) ?? 0,
                    savedAmount: parseManWonInput(saved) ?? 0,
                  },
            );
            onClose();
          }}
        >
          저장
        </Button>
        {goal ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-xl text-[#F04452]"
            onClick={() => {
              onAction({ action: "delete_savings_goal", id: goal.id });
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
