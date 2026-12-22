export function formatWon(amount: number): string {
  const n = Math.trunc(amount);
  const sign = n < 0 ? "-" : "";
  return `${sign}${Math.abs(n).toLocaleString("ko-KR")}원`;
}

export function formatWonPlain(amount: number): string {
  return Math.trunc(amount).toLocaleString("ko-KR");
}

/** Amount without the 원 suffix, so the unit can be styled separately. */
export function formatWonNumber(amount: number): string {
  const n = Math.trunc(amount);
  const sign = n < 0 ? "-" : "";
  return `${sign}${Math.abs(n).toLocaleString("ko-KR")}`;
}

export function parseWonInput(raw: string): number | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

export function formatWonInput(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "").slice(0, 10);
  if (!digits) return "";
  return Number(digits).toLocaleString("ko-KR");
}

/** Display a whole 만원 multiple as 만원, otherwise fall back to 원. */
export function formatManWon(amount: number): string {
  const n = Math.trunc(amount);
  if (n !== 0 && n % 10000 === 0) {
    return `${(n / 10000).toLocaleString("ko-KR")}만원`;
  }
  return formatWon(n);
}

/** Convert a won amount to a lossless 만원 input value (up to 4 decimal places). */
export function toManWonInput(won: number): string {
  if (!Number.isFinite(won) || won <= 0) return "";
  return String(Math.round(won) / 10000);
}

/** Sanitize a 만원 input string while typing (digits plus up to 4 decimals). */
export function formatManWonInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const [head, ...tail] = cleaned.split(".");
  const intPart = head.replace(/^0+(?=\d)/, "").slice(0, 9);
  if (tail.length === 0) return intPart;
  const decPart = tail.join("").slice(0, 4);
  return `${intPart || "0"}.${decPart}`;
}

/** Parse a 만원 input string into a whole won amount. */
export function parseManWonInput(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (!cleaned || cleaned === ".") return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 10000);
}
