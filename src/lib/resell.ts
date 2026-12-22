/**
 * Pure helpers for resell (되팔기) profit settlement.
 * No DB or React imports so the rules can be unit-tested directly.
 */

export type ResellStatus = "pending" | "sold";

export type ResellProfitTone = "profit" | "even" | "loss";

/** 실질 순수익 = 판매가 − 매입가. 손실이면 음수. */
export function resellNetProfit(costAmount: number, saleAmount: number): number {
  const cost = Number.isFinite(costAmount) ? Math.max(0, Math.trunc(costAmount)) : 0;
  const sale = Number.isFinite(saleAmount) ? Math.max(0, Math.trunc(saleAmount)) : 0;
  return sale - cost;
}

export function resellProfitTone(netProfit: number): ResellProfitTone {
  if (netProfit > 0) return "profit";
  if (netProfit < 0) return "loss";
  return "even";
}

/** "실질 순수익 +500,000원" / "실질 손실 -100,000원" / "본전 0원" */
export function resellProfitLabel(netProfit: number): string {
  const tone = resellProfitTone(netProfit);
  const abs = Math.abs(Math.trunc(netProfit)).toLocaleString("ko-KR");
  if (tone === "profit") return `실질 순수익 +${abs}원`;
  if (tone === "loss") return `실질 손실 -${abs}원`;
  return "본전 0원";
}

/** 자동 분배는 순수익이 양수일 때만 의미가 있다. */
export function shouldSplitResellProfit(netProfit: number): boolean {
  return netProfit > 0;
}
