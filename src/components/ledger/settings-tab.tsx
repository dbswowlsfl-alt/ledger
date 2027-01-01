"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ImagePlus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatManWon } from "@/lib/money";
import { fileToCheerPhotoDataUrl } from "@/lib/photo";
import { CHEER_QUOTE_MAX_LENGTH, CHEER_QUOTES_MAX_PER_TONE, DEFAULT_CHEER_QUOTES, MAX_CHEER_PHOTO_DATA_URL_LENGTH, MAX_CHEER_PHOTOS, RECAP_TONES, type RecapTone } from "@/lib/recap";
import { isLedgerDesktop, notifyDesktopMinimizeToTray } from "@/lib/popup";
import { isMinimizeToTrayEnabled, setMinimizeToTrayEnabled } from "@/lib/settings";
import { BUNDLED_WONPIL_PHOTOS } from "@/lib/wonpil-bundle";
import { type CheerQuotes, type Dashboard, type TxType } from "@/lib/ledger-types";
import { DEFAULT_MILESTONES, mergeMilestones } from "@/lib/milestone";
import { formatKoreanDate, monthKeyLabel, paydayForMonth } from "@/lib/time";
import { cn } from "@/lib/utils";

import { PostResult } from "./types";
import { WEEKDAYS, money, compactMoney, paydayHint, CHEER_TONE_META, cheerQuoteDraftsFrom, cleanCheerQuoteDraft, cheerQuoteLinesDifferFromDefault, cheerQuotesFromDrafts, selectableExpenseCategories, categoryTone } from "./helpers";
import { AccordionSection, BenefitTags, ToggleSwitch } from "./shared";
import { BudgetStartCheck } from "./budget-start-check";
import { BackupCard } from "./backup-card";

export function SettingsTab({
  dash,
  hide,
  dark,
  onDark,
  onSave,
  onOpenCard,
  onAddCard,
  onOpenCategory,
  onAddCategory,
  onOpenBills,
  onAddPhoto,
  onDeletePhoto,
  onPhotoError,
  onSaveMilestoneLabels,
  onToast,
  onOpenMoney,
  onRestored,
  onLogout,
}: {
  dash: Dashboard;
  hide: boolean;
  dark: boolean;
  onDark: (next: boolean) => void;
  onSave: (body: Record<string, unknown>) => void;
  onOpenCard: (id: string) => void;
  onAddCard: () => void;
  onOpenCategory: (id: string) => void;
  onAddCategory: (kind: TxType) => void;
  onOpenBills: () => void;
  onAddPhoto: (dataUrl: string) => Promise<PostResult | null>;
  onDeletePhoto: (id: string) => Promise<PostResult | null>;
  onPhotoError: (message: string) => void;
  onSaveMilestoneLabels: (labels: Record<string, string>) => void;
  onToast: (message: string) => void;
  onOpenMoney: () => void;
  onRestored: () => void;
  onLogout: () => void;
}) {
  const [minimizeToTray, setMinimizeToTray] = useState(isMinimizeToTrayEnabled);
  const [uploading, setUploading] = useState(false);
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cards = dash.cards ?? [];
  const photos = dash.cheerPhotos ?? [];
  const expenseCategories = selectableExpenseCategories(dash.categories);
  const incomeCategories = dash.categories.filter((category) => category.kind === "income");
  const [paydayDraft, setPaydayDraft] = useState(String(dash.settings.payday));
  const [quoteEditorOpen, setQuoteEditorOpen] = useState(false);
  const [quoteDrafts, setQuoteDrafts] = useState<Record<RecapTone, string[]>>(() =>
    cheerQuoteDraftsFrom(dash.settings.cheerQuotes),
  );
  const [milestoneLabels, setMilestoneLabels] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const item of mergeMilestones(dash.settings.milestoneLabels)) {
      init[String(item.amount)] = item.label;
    }
    return init;
  });
  const milestoneLabelsKey = JSON.stringify(dash.settings.milestoneLabels);

  const quoteDraftsKey = JSON.stringify(dash.settings.cheerQuotes ?? {});

  useEffect(() => {
    const init: Record<string, string> = {};
    for (const item of mergeMilestones(JSON.parse(milestoneLabelsKey) as Record<string, string>)) {
      init[String(item.amount)] = item.label;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMilestoneLabels(init);
  }, [milestoneLabelsKey]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPaydayDraft(String(dash.settings.payday));
  }, [dash.settings.payday]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuoteDrafts(cheerQuoteDraftsFrom(JSON.parse(quoteDraftsKey) as CheerQuotes));
  }, [quoteDraftsKey]);

  const paydayValue = Number(paydayDraft);
  const paydayValid =
    Number.isInteger(paydayValue) && paydayValue >= 1 && paydayValue <= 31;
  const [paydayYear, paydayMonth] = dash.today.split("-").map(Number);
  const paydayPreview = paydayForMonth(
    paydayYear!,
    paydayMonth! - 1,
    paydayValid ? paydayValue : dash.settings.payday,
  );
  const customQuoteTones = RECAP_TONES.filter(
    (tone) => (dash.settings.cheerQuotes?.[tone]?.length ?? 0) > 0,
  ).length;

  function updateQuoteLine(tone: RecapTone, index: number, value: string) {
    setQuoteDrafts((prev) => ({
      ...prev,
      [tone]: prev[tone].map((line, i) =>
        i === index ? value.slice(0, CHEER_QUOTE_MAX_LENGTH) : line,
      ),
    }));
  }

  function removeQuoteLine(tone: RecapTone, index: number) {
    setQuoteDrafts((prev) => ({
      ...prev,
      [tone]: prev[tone].filter((_, i) => i !== index),
    }));
  }

  function addQuoteLine(tone: RecapTone) {
    setQuoteDrafts((prev) => {
      if (prev[tone].length >= CHEER_QUOTES_MAX_PER_TONE) return prev;
      return { ...prev, [tone]: [...prev[tone], ""] };
    });
  }

  function saveCheerQuotes() {
    onSave({ cheerQuotes: cheerQuotesFromDrafts(quoteDrafts) });
    onToast("응원 문구를 저장했어요");
  }

  function resetCheerTone(tone: RecapTone) {
    setQuoteDrafts((prev) => ({ ...prev, [tone]: [...DEFAULT_CHEER_QUOTES[tone]] }));
    const saved = dash.settings.cheerQuotes ?? {};
    if (saved[tone] && saved[tone]!.length > 0) {
      const next: CheerQuotes = { ...saved };
      delete next[tone];
      onSave({ cheerQuotes: next });
    }
    onToast(`${CHEER_TONE_META[tone].label} 문구를 기본값으로 되돌렸어요`);
  }

  function resetAllCheerTones() {
    setQuoteDrafts(cheerQuoteDraftsFrom({}));
    onSave({ cheerQuotes: {} });
    onToast("응원 문구를 모두 기본값으로 되돌렸어요");
  }

  async function handlePhotoFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (files.length === 0 || uploading) return;
    const remaining = Math.max(0, MAX_CHEER_PHOTOS - photos.length);
    if (remaining === 0) {
      onPhotoError(`응원 사진은 ${MAX_CHEER_PHOTOS}장까지 보관할 수 있습니다.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const targets = files.slice(0, remaining);
    const skipped = files.length - targets.length;
    setUploading(true);
    setPhotoProgress({ done: 1, total: targets.length });
    let added = 0;
    let failed = 0;
    try {
      for (let i = 0; i < targets.length; i += 1) {
        setPhotoProgress({ done: i + 1, total: targets.length });
        try {
          const dataUrl = await fileToCheerPhotoDataUrl(targets[i]!);
          if (dataUrl.length > MAX_CHEER_PHOTO_DATA_URL_LENGTH) {
            throw new Error("사진 용량이 너무 큽니다.");
          }
          const next = await onAddPhoto(dataUrl);
          if (next) added += 1;
          else failed += 1;
        } catch {
          failed += 1;
        }
      }
    } finally {
      setUploading(false);
      setPhotoProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
    if (added > 0 && failed === 0 && skipped === 0) {
      onToast(
        added > 1 ? `응원 사진 ${added}장을 추가했어요` : "응원 사진을 추가했어요",
      );
      return;
    }
    const parts: string[] = [];
    if (added > 0) parts.push(`${added}장 추가`);
    if (failed > 0) parts.push(`${failed}장은 추가하지 못했어요`);
    if (skipped > 0) parts.push(`최대 ${MAX_CHEER_PHOTOS}장이라 ${skipped}장은 건너뛰었어요`);
    if (parts.length > 0) onPhotoError(parts.join(" · "));
  }

  async function handlePhotoDelete(id: string) {
    if (deletingPhotoId) return;
    setDeletingPhotoId(id);
    await onDeletePhoto(id);
    setDeletingPhotoId(null);
  }

  function focusSetting(id: string) {
    window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el instanceof HTMLElement) {
        el.focus();
        el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }, 30);
  }

  return (
    <div className="space-y-3">
      <AccordionSection
        title="카드 · 구독"
        summary={cards.length > 0 ? `카드 ${cards.length}장` : "카드를 추가해 보세요"}
        defaultOpen
      >
        <div className="space-y-2.5">
          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                카드 관리
              </p>
              <button
                type="button"
                className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
                onClick={onAddCard}
              >
                + 카드 추가
              </button>
            </div>
            {cards.length === 0 ? (
              <button
                type="button"
                className="w-full rounded-2xl bg-[#F7F8FA] px-3.5 py-3 text-left text-[12px] text-[#8B95A1] dark:bg-[#1C212B]"
                onClick={onAddCard}
              >
                아직 카드가 없어요. 첫 카드를 추가해 보세요.
                <span className="ml-1 font-medium text-[#1F9D6A]">추가 →</span>
              </button>
            ) : (
              <div className="space-y-1.5">
                {cards.map((card) => {
                  const spend = dash.cardSpend.find((item) => item.cardId === card.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => onOpenCard(card.id)}
                      className="flex w-full items-start justify-between gap-2 rounded-2xl bg-[#F7F8FA] px-3.5 py-2.5 text-left dark:bg-[#1C212B]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[13px] font-medium text-[#191F28] dark:text-[#F2F4F6]">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ background: card.color }}
                          />
                          <span className="truncate">{card.name}</span>
                          {!card.active ? (
                            <span className="rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-medium text-[#8B95A1] dark:bg-[#171A21]">
                              중지
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1 block text-[11.5px] leading-4 text-[#8B95A1]">
                          한도 {card.monthLimit > 0 ? compactMoney(card.monthLimit, hide) : "없음"}
                          {card.performanceTarget > 0
                            ? ` · 실적 ${compactMoney(card.performanceTarget, hide)}`
                            : ""}
                          {card.billingDay > 0 ? ` · ${card.billingDay}일 결제` : ""}
                          {spend ? ` · 실제 사용 ${money(spend.spent, hide)}` : ""}
                          {spend && spend.paybackDeduction > 0
                            ? ` · 페이백 차감 −${money(spend.paybackDeduction, hide)}`
                            : ""}
                        </span>
                        <BenefitTags benefit={card.benefit} className="mt-1.5" />
                      </span>
                      <span className="shrink-0 text-[12px] font-medium text-[#1F9D6A]">편집</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-left dark:bg-[#171A21]"
            onClick={onOpenBills}
          >
            <span className="text-[12px] text-[#8B95A1]">고정비와 구독 관리·추가</span>
            <span className="shrink-0 text-[12px] font-medium text-[#1F9D6A]">관리</span>
          </button>
        </div>
      </AccordionSection>

      <AccordionSection
        title="카테고리 관리"
        summary={`지출 ${expenseCategories.length} · 수입 ${incomeCategories.length}`}
        defaultOpen
      >
        <div className="space-y-3 rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
          {([
            { kind: "expense" as const, label: "지출", items: expenseCategories },
            { kind: "income" as const, label: "수입", items: incomeCategories },
          ]).map((group) => (
            <div key={group.kind}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  {group.label}
                </p>
                <button
                  type="button"
                  className="shrink-0 text-[12px] font-medium text-[#1F9D6A]"
                  onClick={() => onAddCategory(group.kind)}
                >
                  + 추가
                </button>
              </div>
              {group.items.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {group.items.map((category) => {
                    const tone = categoryTone(category.color);
                    return (
                      <button
                        key={category.id}
                        type="button"
                        aria-label={`${category.name} 카테고리 편집`}
                        className="min-h-9 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-transform active:scale-[0.97]"
                        style={{ background: tone.bg, color: tone.fg }}
                        onClick={() => onOpenCategory(category.id)}
                      >
                        {category.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[12px] text-[#8B95A1]">
                  아직 {group.label} 카테고리가 없어요.
                </p>
              )}
            </div>
          ))}
        </div>
      </AccordionSection>

      <AccordionSection
        title="예산 · 월급"
        summary={`월급날 ${dash.settings.payday}일 · ${monthKeyLabel(dash.settings.budgetStartMonth)}부터`}
      >
        <div className="space-y-2.5">
          <BudgetStartCheck
            dash={dash}
            onFocusMonth={() => focusSetting("settings-budget-start-input")}
            onFocusPayday={() => focusSetting("settings-payday-input")}
            onOpenSalary={onOpenMoney}
            onOpenCard={onOpenCard}
            onAddCard={onAddCard}
          />
          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="settings-payday-input"
                className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]"
              >
                월급날
              </label>
              <span className="shrink-0 text-[11.5px] font-normal text-[#1F9D6A]">
                {paydayHint(
                  { payday: paydayValid ? paydayValue : dash.settings.payday },
                  paydayPreview.actualDate,
                  paydayPreview.adjusted,
                )}
              </span>
            </div>
            <div className="mt-2 flex min-w-0 items-center gap-2">
              <Input
                id="settings-payday-input"
                value={paydayDraft}
                inputMode="numeric"
                maxLength={2}
                aria-label="월급날 (1~31일)"
                onChange={(e) =>
                  setPaydayDraft(e.target.value.replace(/\D/g, "").slice(0, 2))
                }
                className="h-9 w-16 min-w-0 text-center tabular-nums"
              />
              <span className="text-[12px] font-medium text-[#6B7684] dark:text-[#C5CDD6]">일</span>
              <Button
                type="button"
                disabled={!paydayValid || paydayValue === dash.settings.payday}
                className="ml-auto h-9 rounded-xl bg-[#2DB87E] px-3 text-[12px] text-white hover:bg-[#24A06D] disabled:opacity-50"
                onClick={() => {
                  if (paydayValid) onSave({ payday: paydayValue });
                }}
              >
                저장
              </Button>
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-[#8B95A1]">
              주말·공휴일이면 직전 평일에 들어와요. 이번 달 입금일 →{" "}
              {formatKoreanDate(paydayPreview.actualDate)}
            </p>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <p className="mb-2 text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
              예산·월급 배분 시작 월
            </p>
            <div className="flex min-w-0 items-center gap-2">
              <Input
                id="settings-budget-start-input"
                type="month"
                aria-label="예산·월급 배분 시작 월"
                value={dash.settings.budgetStartMonth}
                min="2000-01"
                max="2100-12"
                onChange={(e) => {
                  const value = e.target.value;
                  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
                    onSave({ budgetStartMonth: value });
                  }
                }}
                className="min-w-0 max-w-full flex-1"
              />
            </div>
            <p className="mt-2 text-[11.5px] font-normal text-[#4E5968] dark:text-[#C5CDD6]">
              {dash.budgetActive
                ? `${monthKeyLabel(dash.settings.budgetStartMonth)}부터 적용 중`
                : `${monthKeyLabel(dash.settings.budgetStartMonth)} 1일부터 적용`}
            </p>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <p className="mb-2 text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
              주 시작 요일
            </p>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    onSave({ weekStartDay: idx });
                  }}
                  className={cn(
                    "min-w-0 rounded-xl py-2 text-[12px] font-medium",
                    dash.settings.weekStartDay === idx
                      ? "bg-[#2DB87E] text-white"
                      : "bg-[#F7F8FA] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C5CDD6]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  참음 도감 문구
                </p>
                <p className="mt-1 text-[11.5px] text-[#8B95A1]">
                  3만~100만 단계 이름을 직접 바꿔요
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 text-[12px] font-medium text-[#8B95A1]"
                onClick={() => {
                  const init: Record<string, string> = {};
                  for (const item of DEFAULT_MILESTONES) {
                    init[String(item.amount)] = item.label;
                  }
                  setMilestoneLabels(init);
                }}
              >
                기본값
              </button>
            </div>
            <div className="mt-2.5 space-y-1.5">
              {DEFAULT_MILESTONES.map((item) => (
                <div key={item.amount} className="flex min-w-0 items-center gap-2">
                  <span className="w-[52px] shrink-0 text-[11.5px] font-medium tabular-nums text-[#6B7684]">
                    {formatManWon(item.amount)}
                  </span>
                  <Input
                    value={milestoneLabels[String(item.amount)] ?? ""}
                    onChange={(e) =>
                      setMilestoneLabels((prev) => ({
                        ...prev,
                        [String(item.amount)]: e.target.value.slice(0, 30),
                      }))
                    }
                    placeholder={item.label}
                    className="h-9 min-w-0 flex-1 rounded-lg text-[12.5px]"
                  />
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              className="mt-2.5 h-10 w-full rounded-xl"
              onClick={() => onSaveMilestoneLabels(milestoneLabels)}
            >
              도감 문구 저장
            </Button>
          </div>
        </div>
      </AccordionSection>

      <AccordionSection
        title="앱 · 백업"
        summary={`응원 사진 ${photos.length + BUNDLED_WONPIL_PHOTOS.length}장 · ${dark ? "다크" : "라이트"}`}
      >
        <div className="space-y-2.5">
          <div className="space-y-3 rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <ToggleSwitch
              label="금액 숨기기"
              checked={dash.settings.hideAmounts}
              onChange={(next) => onSave({ hideAmounts: next })}
            />
            <ToggleSwitch label="다크 모드" checked={dark} onChange={onDark} />
            {isLedgerDesktop() ? (
              <ToggleSwitch
                label="닫으면 트레이로"
                checked={minimizeToTray}
                onChange={(next) => {
                  setMinimizeToTray(next);
                  setMinimizeToTrayEnabled(next);
                  notifyDesktopMinimizeToTray(next);
                }}
              />
            ) : null}
          </div>

          <BackupCard
            onRestored={onRestored}
            onToast={onToast}
            onError={onPhotoError}
          />

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                응원 사진
              </p>
              <span className="text-[11.5px] font-normal text-[#8B95A1]">
                내 사진 {photos.length}/{MAX_CHEER_PHOTOS}
              </span>
            </div>
            <div className={photos.length > 0 ? "grid grid-cols-3 gap-2" : ""}>
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="relative aspect-square overflow-hidden rounded-2xl bg-[#F7F8FA] dark:bg-[#1C212B]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.dataUrl}
                    alt="응원 사진"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="사진 삭제"
                    disabled={deletingPhotoId === photo.id}
                    className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm disabled:opacity-40"
                    onClick={() => void handlePhotoDelete(photo.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
              {photos.length < MAX_CHEER_PHOTOS ? (
                <label
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#D8DEE5] bg-[#F7F8FA] text-[11.5px] font-medium text-[#8B95A1] dark:border-[#2A303C] dark:bg-[#1C212B]",
                    photos.length > 0 ? "aspect-square" : "w-full py-6",
                    uploading && "pointer-events-none opacity-60",
                  )}
                >
                  <ImagePlus className="size-5" />
                  {uploading
                    ? photoProgress
                      ? `추가 중 (${photoProgress.done}/${photoProgress.total})`
                      : "추가 중"
                    : "사진 추가"}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => void handlePhotoFiles(e.target.files)}
                  />
                </label>
              ) : null}
            </div>
            <p className="mt-2 text-[11px] leading-4 text-[#8B95A1]">
              여러 장을 한 번에 고를 수 있어요 (최대 {MAX_CHEER_PHOTOS}장)
            </p>
            <div className="mt-3 border-t border-[#F2F4F6] pt-3 dark:border-[#2A303C]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
                  기본 제공 사진
                </p>
                <span className="text-[11px] font-normal text-[#8B95A1]">
                  {BUNDLED_WONPIL_PHOTOS.length}장
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {BUNDLED_WONPIL_PHOTOS.map((photo) => (
                  <div
                    key={photo.id}
                    className="relative aspect-square overflow-hidden rounded-2xl bg-[#F7F8FA] dark:bg-[#1C212B]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.src}
                      alt="기본 응원 사진"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute top-1.5 left-1.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] font-medium leading-none text-white backdrop-blur-sm">
                      기본
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
            <button
              type="button"
              aria-expanded={quoteEditorOpen}
              className="flex w-full items-center justify-between gap-2 text-left"
              onClick={() => setQuoteEditorOpen((v) => !v)}
            >
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                  응원 문구
                </span>
                <span className="mt-0.5 block text-[11.5px] font-normal text-[#8B95A1]">
                  {customQuoteTones > 0
                    ? `직접 설정 ${customQuoteTones}/${RECAP_TONES.length}구간 · 나머지는 기본 문구`
                    : "기본 문구가 구간별로 랜덤으로 나와요"}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-[#1F9D6A]">
                {quoteEditorOpen ? "접기" : "편집"}
                <ChevronDown
                  className={cn(
                    "size-4 text-[#B0B8C1] transition-transform duration-200",
                    quoteEditorOpen ? "rotate-180" : "",
                  )}
                />
              </span>
            </button>
            {quoteEditorOpen ? (
              <div className="mt-3 space-y-3 border-t border-[#F2F4F6] pt-3 dark:border-[#2A303C]">
                {RECAP_TONES.map((tone) => {
                  const meta = CHEER_TONE_META[tone];
                  const lines = quoteDrafts[tone];
                  const isDefault =
                    !cheerQuoteLinesDifferFromDefault(tone, lines.map(cleanCheerQuoteDraft).filter(Boolean));
                  return (
                    <div key={tone} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 text-[12px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                          {meta.label}{" "}
                          <span className="font-normal text-[#8B95A1]">· {meta.range}</span>
                        </p>
                        <button
                          type="button"
                          className="shrink-0 text-[11px] font-medium text-[#8B95A1]"
                          onClick={() => resetCheerTone(tone)}
                        >
                          기본값
                        </button>
                      </div>
                      {lines.map((line, index) => (
                        <div key={`${tone}-${index}`} className="flex min-w-0 items-center gap-1.5">
                          <Input
                            value={line}
                            maxLength={CHEER_QUOTE_MAX_LENGTH}
                            aria-label={`${meta.label} 응원 문구 ${index + 1}`}
                            onChange={(e) => updateQuoteLine(tone, index, e.target.value)}
                            className="h-9 min-w-0 flex-1 rounded-lg text-[12px]"
                          />
                          <button
                            type="button"
                            aria-label={`${meta.label} 문구 삭제`}
                            className="grid size-8 shrink-0 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#FFF1F1] hover:text-[#F04452]"
                            onClick={() => removeQuoteLine(tone, index)}
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        disabled={lines.length >= CHEER_QUOTES_MAX_PER_TONE}
                        className="text-[11.5px] font-medium text-[#1F9D6A] disabled:opacity-40"
                        onClick={() => addQuoteLine(tone)}
                      >
                        + 문구 추가{isDefault ? "" : " (수정 중)"}
                      </button>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-2 border-t border-[#F2F4F6] pt-2.5 dark:border-[#2A303C]">
                  <button
                    type="button"
                    className="shrink-0 text-[11.5px] font-medium text-[#8B95A1]"
                    onClick={resetAllCheerTones}
                  >
                    전체 기본값
                  </button>
                  <Button
                    type="button"
                    className="h-9 rounded-xl bg-[#2DB87E] px-3.5 text-[12px] text-white hover:bg-[#24A06D]"
                    onClick={saveCheerQuotes}
                  >
                    문구 저장
                  </Button>
                </div>
                <p className="text-[11px] leading-4 text-[#8B95A1]">
                  빈 줄은 저장되지 않아요. 한 구간을 다 지우면 그 구간은 기본 문구로 돌아갑니다.
                </p>
              </div>
            ) : null}
          </div>

          <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={onLogout}>
            로그아웃
          </Button>
        </div>
      </AccordionSection>
    </div>
  );
}
