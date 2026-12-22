/**
 * Pure helpers for the "참음 도감" (resisted-money milestone collection).
 * No DB or React imports so the rules can be unit-tested directly.
 */

export type MilestoneDefinition = {
  amount: number;
  label: string;
};

export const DEFAULT_MILESTONES: MilestoneDefinition[] = [
  { amount: 30000, label: "치킨 한 마리" },
  { amount: 50000, label: "카오위 한 마리" },
  { amount: 100000, label: "신사임당 두 장" },
  { amount: 150000, label: "콘서트 티켓 한 장" },
  { amount: 200000, label: "국내 호캉스" },
  { amount: 300000, label: "한 달 식비" },
  { amount: 400000, label: "치킨 스무 마리" },
  { amount: 500000, label: "신사임당 열 장" },
  { amount: 600000, label: "카오위 열두 마리" },
  { amount: 700000, label: "콘서트 네 장" },
  { amount: 800000, label: "닌텐도 두 대" },
  { amount: 900000, label: "노트북 한 대" },
  { amount: 1000000, label: "신사임당 스무 장" },
];

export const MILESTONE_LABEL_MAX_LENGTH = 30;

export type MilestoneLabelOverrides = Record<string, string> | null | undefined;

/** Validate + normalize user-supplied label overrides from the settings form. */
export function sanitizeMilestoneLabels(
  raw: unknown,
): Record<string, string> {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const allowed = new Set(DEFAULT_MILESTONES.map((m) => String(m.amount)));
  const defaults = new Map(DEFAULT_MILESTONES.map((m) => [String(m.amount), m.label]));
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowed.has(key)) {
      throw new Error("도감 항목을 확인해 주세요.");
    }
    if (typeof value !== "string") {
      throw new Error("도감 문구를 확인해 주세요.");
    }
    const label = value.trim();
    if (label.length > MILESTONE_LABEL_MAX_LENGTH) {
      throw new Error(`도감 문구는 ${MILESTONE_LABEL_MAX_LENGTH}자까지 입력할 수 있습니다.`);
    }
    if (label && label !== defaults.get(key)) {
      out[key] = label;
    }
  }
  return out;
}

/** Merge user label overrides with the default 3만~100만 dictionary. */
export function mergeMilestones(
  overrides?: MilestoneLabelOverrides,
): MilestoneDefinition[] {
  return DEFAULT_MILESTONES.map((item) => {
    const custom = overrides?.[String(item.amount)];
    const label =
      typeof custom === "string" && custom.trim().length > 0
        ? custom.trim().slice(0, MILESTONE_LABEL_MAX_LENGTH)
        : item.label;
    return { amount: item.amount, label };
  });
}

export type MilestoneCollectionItem = MilestoneDefinition & {
  achieved: boolean;
};

export type MilestoneSummary = {
  total: number;
  currentAmount: number | null;
  currentLabel: string;
  nextAmount: number | null;
  nextLabel: string | null;
  remainingToNext: number;
  /** 0..1 progress from the current achieved milestone toward the next one. */
  progressToNext: number;
  /** "총 {현재 달성 항목}만큼 참았어요!" */
  headline: string;
  items: MilestoneCollectionItem[];
};

export function milestoneSummary(
  totalResisted: number,
  milestones: MilestoneDefinition[] = DEFAULT_MILESTONES,
): MilestoneSummary {
  const total = Number.isFinite(totalResisted)
    ? Math.max(0, Math.trunc(totalResisted))
    : 0;
  const sorted = [...milestones].sort((a, b) => a.amount - b.amount);
  let current: MilestoneDefinition | null = null;
  let next: MilestoneDefinition | null = null;
  for (const item of sorted) {
    if (total >= item.amount) current = item;
    else if (!next) next = item;
  }
  const currentAmount = current ? current.amount : 0;
  const progressToNext = next
    ? Math.min(
        1,
        Math.max(0, (total - currentAmount) / Math.max(1, next.amount - currentAmount)),
      )
    : 1;
  const currentLabel = current ? current.label : "";
  return {
    total,
    currentAmount: current ? current.amount : null,
    currentLabel,
    nextAmount: next ? next.amount : null,
    nextLabel: next ? next.label : null,
    remainingToNext: next ? Math.max(0, next.amount - total) : 0,
    progressToNext,
    headline: current
      ? `총 ${current.label}만큼 참았어요!`
      : "아직 참은 돈이 없어요",
    items: sorted.map((item) => ({
      ...item,
      achieved: total >= item.amount,
    })),
  };
}
