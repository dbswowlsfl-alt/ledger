import type { Transaction } from "@/lib/ledger-types";

/**
 * 한국어 초성 자동완성 (순수 함수, 외부 패키지 0개)
 * - `ㅋㅍ` → 쿠팡, `ㅂㄴㅍㄹㅅ` → 바나프레소
 * - 영문/한글 앞글자·부분 매칭도 지원한다. (예: `스타` → 스타벅스, `gs` → GS25)
 */

const CHOSUNG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const CHOSUNG_SET = new Set([...CHOSUNG]);
const HANGUL_START = 0xac00; // 가
const HANGUL_END = 0xd7a3; // 힣
const HANGUL_BLOCK = 21 * 28; // 중성 × 종성

/** 한글 음절(가~힣)을 초성으로 바꾼다. 한글이 아닌 문자는 그대로 둔다. */
export function extractChosung(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= HANGUL_START && code <= HANGUL_END) {
      out += CHOSUNG[Math.floor((code - HANGUL_START) / HANGUL_BLOCK)] ?? "";
    } else {
      out += ch;
    }
  }
  return out;
}

function compactLower(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/\s+/g, "");
}

/** 쿼리가 자음(초성)만으로 이뤄졌는지 (예: ㅋㅍ, ㅂㄴㅍㄹㅅ) */
export function isChosungQuery(query: string): boolean {
  const compact = compactLower(query);
  if (!compact) return false;
  for (const ch of compact) {
    if (!CHOSUNG_SET.has(ch)) return false;
  }
  return true;
}

/**
 * 후보 문자열이 쿼리와 매칭되는지 판단한다.
 * - 빈 쿼리는 매칭하지 않는다(false).
 * - 초성 쿼리면 후보의 초성과 prefix 매칭한다. (ㅋㅍ → 쿠팡, ㅂㄴ → 바나프레소)
 * - 일반 쿼리면 후보의 공백 제거 소문자에 부분 매칭한다. (스타 → 스타벅스, gs → GS25)
 */
export function matchesKoreanPrefixOrChosung(
  candidate: string,
  query: string,
): boolean {
  const q = compactLower(query);
  if (!q) return false;
  const compactCandidate = compactLower(candidate);
  if (!compactCandidate) return false;
  if (isChosungQuery(q)) {
    const cho = compactLower(extractChosung(candidate));
    return cho.startsWith(q);
  }
  if (compactCandidate.includes(q)) return true;
  // 'ㅋㅍ' 처럼 일부 자음이 섞인 입력도 초성 prefix 로 받아 준다.
  return compactLower(extractChosung(candidate)).startsWith(q);
}

/** 자주 쓰는 기본 사용처 후보 (기존 거래 사용처 뒤에 중복 제거해 붙인다). */
export const DEFAULT_MERCHANT_SUGGESTIONS: readonly string[] = [
  "쿠팡",
  "바나프레소",
  "스타벅스",
  "메가커피",
  "컴포즈커피",
  "GS25",
  "CU",
  "세븐일레븐",
  "이마트24",
  "올리브영",
  "배달의민족",
  "쿠팡이츠",
  "다이소",
  "네이버페이",
];

function candidateKey(text: string): string {
  return compactLower(text);
}

/**
 * 사용처 자동완성 후보 목록.
 * 1) 사용자의 기존 거래 `memo`(사용처)를 빈도순(동률이면 최근 순)으로 먼저
 * 2) 자주 쓰는 기본 후보를 중복 제거해 뒤에 붙인다.
 */
export function buildMerchantCandidates(
  items: ReadonlyArray<Pick<Transaction, "memo">>,
  defaults: readonly string[] = DEFAULT_MERCHANT_SUGGESTIONS,
): string[] {
  const counts = new Map<string, { label: string; count: number; order: number }>();
  items.forEach((item, index) => {
    const label = (item.memo ?? "").trim();
    const key = candidateKey(label);
    if (!key) return;
    const found = counts.get(key);
    if (found) {
      found.count += 1;
    } else {
      counts.set(key, { label, count: 1, order: index });
    }
  });
  const ranked = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map((entry) => entry.label);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const word of [...ranked, ...defaults]) {
    const label = word.trim();
    const key = candidateKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/** 입력값에 매칭되는 자동완성 칩 후보. 이미 정확히 입력한 값은 제외한다. */
export function suggestMerchants(
  candidates: readonly string[],
  query: string,
  limit = 6,
): string[] {
  const q = compactLower(query);
  if (!q) return [];
  const out: string[] = [];
  for (const candidate of candidates) {
    if (candidateKey(candidate) === q) continue;
    if (!matchesKoreanPrefixOrChosung(candidate, query)) continue;
    out.push(candidate);
    if (out.length >= limit) break;
  }
  return out;
}

/** quick_presets 중복·제안 판정용 정규화 키: 대소문자/공백 무시. */
export function normalizePresetText(text: string): string {
  return compactLower(text);
}
