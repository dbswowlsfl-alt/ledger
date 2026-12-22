"use client";

import { useEffect, useState } from "react";
import { AnimatedModal } from "@/components/animated-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseManWonInput, toManWonInput } from "@/lib/money";
import { type Dashboard } from "@/lib/ledger-types";

import { money } from "../helpers";
import { Field, ModalShell, ManWonInput } from "../shared";

export function MoneySheet({
  open,
  dash,
  hide,
  onClose,
  onSave,
  onRecordSalary,
}: {
  open: boolean;
  dash: Dashboard;
  hide: boolean;
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => void;
  onRecordSalary: () => void;
}) {
  const [salary, setSalary] = useState("");
  const [savings, setSavings] = useState("");
  const [existing, setExisting] = useState("");
  const [existingNote, setExistingNote] = useState("");
  const [investName, setInvestName] = useState("");
  const [invest, setInvest] = useState("");
  const [emergency, setEmergency] = useState("");
  const [payday, setPayday] = useState("");
  const [foodMonth, setFoodMonth] = useState("");
  const [emergencyMonths, setEmergencyMonths] = useState("");
  const [emergencySaved, setEmergencySaved] = useState("");

  useEffect(() => {
    if (!open) return;
    setSalary(toManWonInput(dash.settings.salaryAmount || 0));
    setSavings(toManWonInput(dash.settings.savingsAmount || 0));
    setExisting(toManWonInput(dash.settings.existingSavingsAmount || 0));
    setExistingNote(dash.settings.existingSavingsNote);
    setInvestName(dash.settings.investName);
    setInvest(toManWonInput(dash.settings.investAmount || 0));
    setEmergency(toManWonInput(dash.settings.emergencyAmount || 0));
    setPayday(String(dash.settings.payday));
    setFoodMonth(toManWonInput(dash.settings.foodMonthLimit || 0));
    setEmergencyMonths(String(dash.settings.emergencyMonths));
    setEmergencySaved(toManWonInput(dash.settings.emergencySaved || 0));
    // Reset when the sheet opens, not on every dashboard refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatedModal open={open} onClose={onClose} ariaLabel="월급 배분">
      <ModalShell title="월급 배분" onClose={onClose}>
        <p className="text-[12px] text-[#8B95A1]">
          생활비 {money(dash.livingBudget, hide)} · 이번 달 남음 {money(dash.livingLeft, hide)}
        </p>
        <p className="text-[12px] text-[#8B95A1]">
          {dash.salaryReceived
            ? `이번 달 월급 ${money(dash.monthSalaryIncome, hide)} 들어옴`
            : `이번 달 월급은 아직 기록되지 않았습니다`}
          {` · 부수익 ${money(dash.monthSideIncome, hide)}`}
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => {
            onClose();
            onRecordSalary();
          }}
        >
          이번 달 월급 기록
        </Button>
        <Field label="월급">
          <ManWonInput value={salary} onChange={setSalary} />
        </Field>
        <Field label="매달 저축">
          <ManWonInput value={savings} onChange={setSavings} />
        </Field>
        <Field label="이미 빠지는 저축">
          <ManWonInput value={existing} onChange={setExisting} />
        </Field>
        <Field label="이미 빠지는 저축 이름">
          <Input value={existingNote} onChange={(e) => setExistingNote(e.target.value)} placeholder="예: 청년 적금" />
        </Field>
        <Field label="매달 투자 이름">
          <Input value={investName} onChange={(e) => setInvestName(e.target.value)} />
        </Field>
        <Field label="매달 투자 금액">
          <ManWonInput value={invest} onChange={setInvest} />
        </Field>
        <Field label="매달 비상금">
          <ManWonInput value={emergency} onChange={setEmergency} />
        </Field>
        <Field label="월급날">
          <Input value={payday} onChange={(e) => setPayday(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" />
        </Field>
        <Field label="식비 한 달 한도">
          <ManWonInput value={foodMonth} onChange={setFoodMonth} placeholder="비우면 주간 식비 한도 × 4" />
        </Field>
        <Field label="비상금 목표 개월">
          <Input
            value={emergencyMonths}
            onChange={(e) => setEmergencyMonths(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric"
          />
        </Field>
        <Field label="지금 모아 둔 비상금">
          <ManWonInput value={emergencySaved} onChange={setEmergencySaved} />
        </Field>
        <Button
          type="button"
          className="h-11 w-full rounded-xl bg-[#2DB87E] text-white hover:bg-[#24A06D]"
          onClick={() => {
            onSave({
              salaryAmount: parseManWonInput(salary) ?? 0,
              savingsAmount: parseManWonInput(savings) ?? 0,
              existingSavingsAmount: parseManWonInput(existing) ?? 0,
              existingSavingsNote: existingNote,
              investName,
              investAmount: parseManWonInput(invest) ?? 0,
              emergencyAmount: parseManWonInput(emergency) ?? 0,
              payday: Number(payday) || 10,
              foodMonthLimit: parseManWonInput(foodMonth) ?? 0,
              emergencyMonths: Number(emergencyMonths) || 3,
              emergencySaved: parseManWonInput(emergencySaved) ?? 0,
            });
            onClose();
          }}
        >
          저장
        </Button>
      </ModalShell>
    </AnimatedModal>
  );
}
