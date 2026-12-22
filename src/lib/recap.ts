import type { Transaction } from "@/lib/ledger-types";

export const MAX_CHEER_PHOTOS = 10;
export const MAX_CHEER_PHOTO_DATA_URL_LENGTH = 400_000;

export type RecapTone = "zero" | "light" | "moderate" | "high";

export type RecapCheer = {
  tone: RecapTone;
  message: string;
  zeroDay: boolean;
  /** 소비 절약도에 따른 핑크 바 길이(%) */
  barPercent: number;
};

/**
 * 응원멘트·절약도 기준 (오늘 총 지출, 원):
 * 0원 / 1~9,999원 / 10,000~49,999원 / 50,000원 이상
 */
export function cheerForSpend(amount: number): RecapCheer {
  const spent = Number.isFinite(amount) ? Math.max(0, Math.trunc(amount)) : 0;
  if (spent === 0) {
    return { tone: "zero", message: "완전 잘했어!", zeroDay: true, barPercent: 100 };
  }
  if (spent < 10_000) {
    return { tone: "light", message: "가볍게 잘 아꼈네~", zeroDay: false, barPercent: 82 };
  }
  if (spent < 50_000) {
    return { tone: "moderate", message: "적당히 소비했네~", zeroDay: false, barPercent: 58 };
  }
  return {
    tone: "high",
    message: "ㅠㅠ 이게최선이야?",
    zeroDay: false,
    barPercent: 24,
  };
}

export type RecapCategoryTotal = {
  categoryId: string;
  name: string;
  color: string;
  amount: number;
};

export type DaySummary = {
  total: number;
  excludedCount: number;
  excludedTotal: number;
  categories: RecapCategoryTotal[];
  topExpense: Transaction | null;
};

/** 오늘 하루 지출 요약. 통계/예산 제외 거래는 합계에서 빼고 따로 센다. */
export function summarizeDay(items: Transaction[]): DaySummary {
  const expenses = items.filter((item) => item.type === "expense");
  const counted = expenses.filter((item) => !item.excludedFromBudget);
  const excluded = expenses.filter((item) => item.excludedFromBudget);

  const byCategory = new Map<string, RecapCategoryTotal>();
  for (const item of counted) {
    const current = byCategory.get(item.categoryId);
    if (current) {
      current.amount += item.amount;
    } else {
      byCategory.set(item.categoryId, {
        categoryId: item.categoryId,
        name: item.categoryName,
        color: item.categoryColor,
        amount: item.amount,
      });
    }
  }
  const categories = [...byCategory.values()].sort((a, b) => b.amount - a.amount);

  let topExpense: Transaction | null = null;
  for (const item of counted) {
    if (!topExpense || item.amount > topExpense.amount) topExpense = item;
  }

  return {
    total: counted.reduce((sum, item) => sum + item.amount, 0),
    excludedCount: excluded.length,
    excludedTotal: excluded.reduce((sum, item) => sum + item.amount, 0),
    categories,
    topExpense,
  };
}
