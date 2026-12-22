"use client";

import { useState } from "react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseWonInput } from "@/lib/money";
import { type Dashboard } from "@/lib/ledger-types";

import { money } from "../helpers";
import { Field, ModalShell, WonInput } from "../shared";

export function BillsSheet({
  open,
  dash,
  hide,
  onClose,
  onAction,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>) => void;
}) {
  const [fixedName, setFixedName] = useState("");
  const [fixedAmount, setFixedAmount] = useState("");
  const [fixedDay, setFixedDay] = useState("1");
  const [subName, setSubName] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [subDay, setSubDay] = useState("1");

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="고정비와 구독">
      <ModalShell title="고정비와 구독" onClose={onClose}>
        <p className="text-[13px] font-semibold">고정비</p>
        {dash.fixedCosts.map((item) => (
          <div key={item.id} className="flex items-center justify-between text-[13px]">
            <span>
              {item.name} · {money(item.amount, hide)}
            </span>
            <button
              type="button"
              className="text-[12px] text-[#F04452]"
              onClick={() => onAction({ action: "delete_fixed_cost", id: item.id })}
            >
              삭제
            </button>
          </div>
        ))}
        <Field label="고정비 이름">
          <Input value={fixedName} onChange={(e) => setFixedName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="금액">
            <WonInput value={fixedAmount} onChange={setFixedAmount} />
          </Field>
          <Field label="결제일">
            <Input
              value={fixedDay}
              onChange={(e) => setFixedDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              inputMode="numeric"
            />
          </Field>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => {
            onAction({
              action: "add_fixed_cost",
              name: fixedName,
              amount: parseWonInput(fixedAmount) ?? 0,
              billingDay: Number(fixedDay) || 1,
            });
            setFixedName("");
            setFixedAmount("");
          }}
        >
          고정비 추가
        </Button>
        <p className="pt-2 text-[13px] font-semibold">구독</p>
        {dash.subscriptions.map((item) => (
          <div key={item.id} className="flex items-center justify-between text-[13px]">
            <span>
              {item.name} · {money(item.amount, hide)}
            </span>
            <button
              type="button"
              className="text-[12px] text-[#F04452]"
              onClick={() => onAction({ action: "delete_subscription", id: item.id })}
            >
              삭제
            </button>
          </div>
        ))}
        <Field label="구독 이름">
          <Input value={subName} onChange={(e) => setSubName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="금액">
            <WonInput value={subAmount} onChange={setSubAmount} />
          </Field>
          <Field label="결제일">
            <Input
              value={subDay}
              onChange={(e) => setSubDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              inputMode="numeric"
            />
          </Field>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => {
            onAction({
              action: "add_subscription",
              name: subName,
              amount: parseWonInput(subAmount) ?? 0,
              billingDay: Number(subDay) || 1,
              cycle: "monthly",
            });
            setSubName("");
            setSubAmount("");
          }}
        >
          구독 추가
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}
