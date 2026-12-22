import type { CheerQuotes, CheerQuoteTone, Transaction } from "@/lib/ledger-types";

export const MAX_CHEER_PHOTOS = 20;
export const MAX_CHEER_PHOTO_DATA_URL_LENGTH = 400_000;
/** 응원 문구 한 줄 최대 길이 */
export const CHEER_QUOTE_MAX_LENGTH = 80;
/** 구간(무지출/소액/적당/과소비)별 직접 추가 문구 최대 개수 */
export const CHEER_QUOTES_MAX_PER_TONE = 20;

export type RecapTone = CheerQuoteTone;
export type { CheerQuotes };
export const RECAP_TONES: readonly RecapTone[] = ["zero", "light", "moderate", "high"];

/**
 * 원필 말투에서 영감을 받은 기본 응원 문구 풀 (구간별 5줄).
 * 유료 버블 원문을 긁어 온 것이 아니라, 공개적으로 알려진 말투
 * ("정말로 말야", "~?", 다정하고 장난스러운 어투)를 참고해 새로 쓴 문구다.
 * 구간: zero 0원 / light 1~9,999원 / moderate 10,000~49,999원 / high 50,000원 이상
 */
export const DEFAULT_CHEER_QUOTES: Readonly<Record<RecapTone, readonly string[]>> = {
  zero: [
    "완전 잘했어!",
    "정말로 말야, 오늘 하루 너무 잘 참았다!",
    "오늘의 나, 최고지~?",
    "지갑이 고맙다고 웃고 있을 거야!",
    "정말로 말야, 오늘은 지갑이 하나도 안 아팠겠다~",
  ],
  light: [
    "가볍게 잘 아꼈네~",
    "이 정도면 정말 훌륭한 하루야~",
    "소소하게 잘 챙겼다, 오늘도 고생 많았어!",
    "조금만 쓴 오늘, 기특해~?",
    "정말로 말야, 이 정도면 아주 차분한 하루였어~",
  ],
  moderate: [
    "적당히 소비했네~",
    "오늘 쓸 건 잘 썼다! 내일도 천천히 가 보자",
    "이 정도면 괜찮아, 너무 걱정하지 마~",
    "오늘 하루도 잘 버텨 줬네, 정말로 말야",
    "괜찮아~ 쓰고 싶은 건 쓰기도 했잖아, 내일은 조금만 더 천천히",
  ],
  high: [
    "ㅠㅠ 이게최선이야?",
    "오늘은 좀 많이 썼네~ 내일은 같이 조금만 쉬어 갈까?",
    "괜찮아! 알아차린 것만으로도 반은 성공이야~",
    "다음엔 사기 전에 한 번만 더 숨 고르자~?",
    "정말로 말야, 오늘은 지갑이 많이 얇아졌네… 내일은 우리 조금만 아껴 보자~",
  ],
};

export type RecapCheer = {
  tone: RecapTone;
  message: string;
  zeroDay: boolean;
  /** 소비 절약도에 따른 핑크 바 길이(%) */
  barPercent: number;
};

export type CheerPickOptions = {
  /** 사용자가 직접 저장한 구간별 문구. 비어 있으면 기본 문구 풀을 쓴다. */
  quotes?: CheerQuotes | null;
  /** 넘기면 이 함수로 무작위 선택. 넘기지 않으면 결정적(첫 문구)으로 고른다. */
  random?: () => number;
  /** 직전에 보여 준 문구. 가능하면 같은 문구를 연달아 고르지 않는다. */
  previous?: string | null;
  /** 시드 기반 순환 선택 (결정적). 셔플할 때마다 1씩 올리면 같은 문구 없이 다음 문구로 넘어간다. */
  seed?: number;
};

const TONE_BAR_PERCENT: Record<RecapTone, number> = {
  zero: 100,
  light: 82,
  moderate: 58,
  high: 24,
};

export function tierForSpend(amount: number): RecapTone {
  const spent = Number.isFinite(amount) ? Math.max(0, Math.trunc(amount)) : 0;
  if (spent === 0) return "zero";
  if (spent < 10_000) return "light";
  if (spent < 50_000) return "moderate";
  return "high";
}

function cleanQuote(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, CHEER_QUOTE_MAX_LENGTH);
}

/** API/DB에서 올 수 있는 값(문자열 JSON 포함)을 안전하게 구간별 문구 맵으로 정리한다. */
export function sanitizeCheerQuotes(raw: unknown): CheerQuotes {
  let value: unknown = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: CheerQuotes = {};
  for (const tone of RECAP_TONES) {
    const list = (value as Record<string, unknown>)[tone];
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const entry of list) {
      const text = cleanQuote(entry);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      cleaned.push(text);
      if (cleaned.length >= CHEER_QUOTES_MAX_PER_TONE) break;
    }
    if (cleaned.length > 0) out[tone] = cleaned;
  }
  return out;
}

/** 구간의 실제 사용 문구 풀: 직접 저장한 문구가 있으면 그것, 없으면 기본 풀. */
export function cheerPoolForTone(
  tone: RecapTone,
  quotes?: CheerQuotes | null,
): string[] {
  const custom = quotes?.[tone];
  if (Array.isArray(custom)) {
    const cleaned = custom.map(cleanQuote).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  return [...DEFAULT_CHEER_QUOTES[tone]];
}

export function pickCheerQuote(
  tone: RecapTone,
  options?: CheerPickOptions,
): string {
  const pool = cheerPoolForTone(tone, options?.quotes);
  if (pool.length === 0) return "";
  const seed = options?.seed;
  if (typeof seed === "number" && Number.isFinite(seed)) {
    const n = pool.length;
    const index = ((Math.trunc(seed) % n) + n) % n;
    return pool[index]!;
  }
  const random = options?.random;
  if (!random) {
    // 결정적 기본값 (SSR/하이드레이션 안전): 보통 첫 문구, 직전과 같을 때만 다음 문구.
    if (options?.previous && pool[0] === options.previous && pool.length > 1) {
      return pool[1]!;
    }
    return pool[0]!;
  }
  let candidates = pool;
  if (options?.previous && pool.length > 1) {
    const withoutPrevious = pool.filter((quote) => quote !== options.previous);
    if (withoutPrevious.length > 0) candidates = withoutPrevious;
  }
  const raw = random();
  const r = Number.isFinite(raw) ? Math.min(0.999_999, Math.max(0, raw)) : 0;
  return candidates[Math.floor(r * candidates.length)] ?? candidates[0]!;
}

/**
 * 응원멘트·절약도 기준 (오늘 총 지출, 원):
 * 0원 / 1~9,999원 / 10,000~49,999원 / 50,000원 이상
 */
export function cheerForSpend(
  amount: number,
  options?: CheerPickOptions,
): RecapCheer {
  const spent = Number.isFinite(amount) ? Math.max(0, Math.trunc(amount)) : 0;
  const tone = tierForSpend(spent);
  return {
    tone,
    message: pickCheerQuote(tone, options),
    zeroDay: tone === "zero",
    barPercent: TONE_BAR_PERCENT[tone],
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
