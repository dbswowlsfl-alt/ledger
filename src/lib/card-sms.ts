/**
 * Pure client-side parser for Korean card approval SMS messages.
 * No network calls: everything is derived from the pasted text.
 *
 * Example:
 *   "[Web발신] 신한카드(1234) 승인 12,500원(일시불) 12/22 12:30 스타벅스"
 */

export type SmsTxKind = "approve" | "cancel" | "unknown";

export type ParsedCardSms = {
  raw: string;
  amount: number | null;
  date: string | null;
  time: string | null;
  merchant: string;
  cardLabel: string | null;
  last4: string | null;
  kind: SmsTxKind;
  installment: string | null;
  categoryHint: string | null;
};

export type SmsCardCandidate = {
  id: string;
  name: string;
  active?: boolean;
};

const ISSUER_PATTERN =
  /(KB국민|국민|신한|삼성|현대|롯데|하나|우리|NH농협|농협|BC|씨티|카카오뱅크|카카오|토스뱅크|토스|케이뱅크|기업|IBK|수협|광주|전북|제주|신협|우체국|아멕스|AMEX)(?:\s*카드|\s*체크카드|\s*체크)?/i;

const CATEGORY_KEYWORDS: Array<{ name: string; words: string[] }> = [
  {
    name: "쿠팡",
    words: ["쿠팡", "coupang", "로켓배송", "로켓프레시", "로켓"],
  },
  {
    name: "카페",
    words: [
      "스타벅스",
      "투썸",
      "이디야",
      "메가커피",
      "메가엠지씨",
      "컴포즈",
      "빽다방",
      "폴바셋",
      "할리스",
      "탐앤탐스",
      "매머드",
      "커피",
      "카페",
      "베이커리",
      "파리바게뜨",
      "뚜레쥬르",
      "던킨",
      "크리스피",
      "스무디",
    ],
  },
  {
    name: "교통",
    words: [
      "택시",
      "카카오t",
      "카카오 T",
      "우버",
      "버스",
      "지하철",
      "티머니",
      "코레일",
      "ktx",
      "srt",
      "주유",
      "gs칼텍스",
      "s-oil",
      "sk에너지",
      "현대오일뱅크",
      "하이패스",
      "공항철도",
    ],
  },
  {
    name: "쇼핑",
    words: [
      "무신사",
      "올리브영",
      "다이소",
      "백화점",
      "아울렛",
      "마켓컬리",
      "29cm",
      "지그재그",
      "에이블리",
      "유니클로",
      "자라",
      "h&m",
      "이케아",
      "네이버쇼핑",
      "네이버페이",
      "토스쇼핑",
    ],
  },
  {
    name: "식비",
    words: [
      "맥도날드",
      "롯데리아",
      "버거킹",
      "김밥",
      "분식",
      "치킨",
      "피자",
      "국밥",
      "백반",
      "초밥",
      "고기",
      "삼겹",
      "배달의민족",
      "배민",
      "요기요",
      "쿠팡이츠",
      "편의점",
      "cu",
      "gs25",
      "세븐일레븐",
      "이마트24",
      "마트",
      "하나로",
      "식당",
      "반점",
      "떡볶이",
      "도시락",
      "샐러드",
      "서브웨이",
      "스시",
    ],
  },
  {
    name: "생활",
    words: [
      "통신",
      "skt",
      "kt",
      "lgu+",
      "lg u+",
      "관리비",
      "보험",
      "약국",
      "세탁",
      "병원",
      "미용",
      "헤어",
    ],
  },
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + days, 12));
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`;
}

function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  return (
    m! >= 1 && m! <= 12 && d! >= 1 && d! <= daysInMonth(y!, m!)
  );
}

function resolveMonthDay(
  month: number,
  day: number,
  referenceDate: string,
): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const refYear = Number(referenceDate.slice(0, 4));
  let candidate = `${refYear}-${pad2(month)}-${pad2(day)}`;
  if (!isValidDateKey(candidate)) {
    // e.g. 02/29 in a non-leap year: try the previous year before giving up.
    const prev = `${refYear - 1}-${pad2(month)}-${pad2(day)}`;
    if (!isValidDateKey(prev)) return null;
    candidate = prev;
  }
  // A month/day far ahead of the reference date is almost certainly last year's.
  if (candidate > addDays(referenceDate, 7)) {
    const prev = `${refYear - 1}-${pad2(month)}-${pad2(day)}`;
    if (isValidDateKey(prev)) return prev;
  }
  return candidate;
}

function extractDate(raw: string, referenceDate: string): string | null {
  const iso = raw.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (iso) {
    const candidate = `${iso[1]}-${pad2(Number(iso[2]))}-${pad2(Number(iso[3]))}`;
    if (isValidDateKey(candidate)) return candidate;
  }
  const slash = raw.match(/(?:^|[^\d])(\d{1,2})[./](\d{1,2})(?=[^\d]|$)/);
  if (slash) {
    const resolved = resolveMonthDay(Number(slash[1]), Number(slash[2]), referenceDate);
    if (resolved) return resolved;
  }
  const korean = raw.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (korean) {
    const resolved = resolveMonthDay(Number(korean[1]), Number(korean[2]), referenceDate);
    if (resolved) return resolved;
  }
  return null;
}

function extractTime(raw: string): string | null {
  const match = raw.match(/(?:^|[^\d])(\d{1,2}):(\d{2})(?=[^\d]|$)/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${pad2(hour)}:${pad2(minute)}`;
}

function extractAmount(raw: string): number | null {
  const near = raw.match(/(?:승인|결제|취소|매입)\s*(?:금액\s*)?([\d,]{1,15})\s*원/);
  const any = near ?? raw.match(/([\d,]{1,15})\s*원/);
  if (!any) return null;
  const digits = any[1]!.replace(/[^\d]/g, "");
  if (!digits) return null;
  const amount = Number(digits);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.trunc(amount);
}

function extractCardLabel(raw: string): string | null {
  const match = raw.match(ISSUER_PATTERN);
  if (!match) return null;
  return match[0].replace(/\s+/g, " ").trim();
}

function extractLast4(raw: string): string | null {
  const paren = raw.match(/[(\[]\s*(\d{4})\s*[)\]]/);
  if (paren) return paren[1]!;
  const end = raw.match(/(?:끝|말|후)\s*(\d{4})/);
  if (end) return end[1]!;
  return null;
}

function extractInstallment(raw: string): string | null {
  const match = raw.match(/\(([^)]*(?:일시불|할부)[^)]*)\)/);
  if (match) return match[1]!.trim();
  const free = raw.match(/(일시불|할부\s*\d*\s*(?:개월|회)?)/);
  return free ? free[1]!.trim() : null;
}

function extractMerchant(
  raw: string,
  cardLabel: string | null,
  last4: string | null,
  amount: number | null,
): string {
  let rest = raw;
  // Leading service tags: [Web발신], [국외발신], etc.
  rest = rest.replace(/^\s*(?:\[[^\]]*\]\s*)+/g, " ");
  rest = rest.replace(/\[[^\]]*\]/g, " ");
  if (cardLabel) {
    const escaped = cardLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
    rest = rest.replace(
      new RegExp(`${escaped}(?:\\s*\\(\\d{4}\\))?(?:[A-Za-z0-9.&+-]{1,12})?`, "i"),
      " ",
    );
  } else {
    const issuer = rest.match(ISSUER_PATTERN);
    if (issuer) {
      rest = rest.replace(issuer[0], " ");
    }
  }
  if (last4) {
    rest = rest.replace(new RegExp(`[([\\s]?(?:_)?${last4}[)\\]]?`, "g"), " ");
  }
  rest = rest.replace(/(?:승인|취소|결제|매입|금액)/g, " ");
  rest = rest.replace(/\d[\d,]*\s*원/g, " ");
  if (amount != null) {
    const formatted = amount.toLocaleString("ko-KR");
    rest = rest.split(formatted).join(" ");
  }
  rest = rest.replace(/\([^)]*(?:일시불|할부)[^)]*\)/g, " ");
  rest = rest.replace(/\([^)]*\)/g, " ");
  rest = rest.replace(/\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}/g, " ");
  rest = rest.replace(/\d{1,2}[./]\d{1,2}/g, " ");
  rest = rest.replace(/\d{1,2}\s*월\s*\d{1,2}\s*일/g, " ");
  rest = rest.replace(/\d{1,2}:\d{2}(?::\d{2})?/g, " ");
  rest = rest.replace(/일시불|할부\s*\d*\s*(?:개월|회)?/g, " ");
  rest = rest.replace(/[|/·]/g, " ");
  rest = rest.replace(/\s+/g, " ").trim();
  return rest.replace(/^[\-:,\s]+|[\-:,\s]+$/g, "").slice(0, 80);
}

export function guessCategoryFromText(
  text: string,
  availableNames?: string[],
): string | null {
  const lower = text.toLowerCase();
  for (const group of CATEGORY_KEYWORDS) {
    if (
      availableNames &&
      availableNames.length > 0 &&
      !availableNames.includes(group.name)
    ) {
      continue;
    }
    if (group.words.some((word) => lower.includes(word.toLowerCase()))) {
      return group.name;
    }
  }
  return null;
}

/**
 * @param raw Pasted SMS text.
 * @param referenceDate Today (or the viewed day) as YYYY-MM-DD, used to resolve MM/DD.
 */
export function parseCardSms(raw: string, referenceDate: string): ParsedCardSms {
  const text = raw.replace(/\u00a0/g, " ").replace(/\r/g, "\n").trim();
  const amount = extractAmount(text);
  const date = extractDate(text, referenceDate);
  const time = extractTime(text);
  const cardLabel = extractCardLabel(text);
  const last4 = extractLast4(text);
  const installment = extractInstallment(text);
  const kind: SmsTxKind = /취소/.test(text)
    ? "cancel"
    : /(승인|결제|매입)/.test(text)
      ? "approve"
      : "unknown";
  const merchant = extractMerchant(text, cardLabel, last4, amount);
  const categoryHint = guessCategoryFromText(`${merchant} ${text}`);
  return {
    raw: text,
    amount,
    date,
    time,
    merchant,
    cardLabel,
    last4,
    kind,
    installment,
    categoryHint,
  };
}

function normalizeCardName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/카드|체크/g, "");
}

function issuerToken(label: string | null): string {
  if (!label) return "";
  const issued = label.match(ISSUER_PATTERN);
  return normalizeCardName(issued ? issued[0] : label);
}

/** Pick the user's card that best matches the parsed SMS, if any. */
export function matchCardFromSms(
  raw: string,
  parsed: ParsedCardSms,
  cards: SmsCardCandidate[],
): SmsCardCandidate | null {
  const active = cards.filter((card) => card.active !== false);
  const pool = active.length > 0 ? active : cards;
  if (pool.length === 0) return null;
  const text = raw.toLowerCase().replace(/\s+/g, "");
  const issuer = issuerToken(parsed.cardLabel);

  // 1) Last 4 digits stored in a card name (e.g. "신한 1234") win over the issuer-only match.
  if (parsed.last4) {
    const byDigits = pool.find((card) => card.name.includes(parsed.last4!));
    if (byDigits) return byDigits;
  }

  // 2) Full card name appears in the text.
  const exact = pool.find((card) => {
    const normalized = normalizeCardName(card.name);
    return normalized.length >= 2 && text.includes(normalized);
  });
  if (exact) return exact;

  // 3) Issuer keyword match (e.g. card "신한" vs SMS "신한카드(1234)").
  if (issuer) {
    const byIssuer = pool.find((card) => {
      const normalized = normalizeCardName(card.name);
      return normalized.includes(issuer) || issuer.includes(normalized);
    });
    if (byIssuer) return byIssuer;
  }

  // 4) Card name token contained in the SMS text.
  const byToken = pool.find((card) => {
    const normalized = normalizeCardName(card.name);
    return normalized.length >= 2 && issuer.length >= 2 && normalized.includes(issuer);
  });
  if (byToken) return byToken;

  return null;
}

/** Parse and resolve category/card against the user's current cards and categories. */
export function parseCardSmsForLedger(
  raw: string,
  options: {
    referenceDate: string;
    cards: SmsCardCandidate[];
    categoryNames: string[];
  },
): ParsedCardSms & { cardId: string | null; cardName: string | null; categoryName: string | null } {
  const parsed = parseCardSms(raw, options.referenceDate);
  const matched = matchCardFromSms(raw, parsed, options.cards);
  const guessed = guessCategoryFromText(
    `${parsed.merchant} ${raw}`,
    options.categoryNames,
  );
  const categoryName =
    guessed ??
    (options.categoryNames.includes("생활")
      ? "생활"
      : (options.categoryNames[0] ?? null));
  return {
    ...parsed,
    cardId: matched?.id ?? null,
    cardName: matched?.name ?? null,
    categoryName,
  };
}
