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
