/**
 * Pure helpers for the monthly net-worth line chart (순자산 꺾은선 그래프).
 * Net worth = (저금통 + 저축) − (남은 빚 + 미결제 카드값).
 * No DB or React imports so the rules can be unit-tested directly.
 */

export type NetWorthInput = {
  jars: number;
  savings: number;
  debt: number;
  card: number;
};

export type NetWorthPoint = NetWorthInput & {
  month: string;
  label: string;
  netWorth: number;
};

function safe(value: number): number {
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

export function netWorthOf(input: NetWorthInput): number {
  return (
    Math.max(0, safe(input.jars)) +
    Math.max(0, safe(input.savings)) -
    Math.max(0, safe(input.debt)) -
    Math.max(0, safe(input.card))
  );
}

export function buildNetWorthSeries(
  rows: Array<NetWorthInput & { month: string; label: string }>,
): NetWorthPoint[] {
  return rows.map((row) => ({ ...row, netWorth: netWorthOf(row) }));
}

/** Chart y-axis bounds including 0 so the zero line is always visible. */
export function netWorthBounds(series: Array<{ netWorth: number }>): {
  min: number;
  max: number;
} {
  if (series.length === 0) return { min: 0, max: 0 };
  let min = 0;
  let max = 0;
  for (const point of series) {
    if (point.netWorth < min) min = point.netWorth;
    if (point.netWorth > max) max = point.netWorth;
  }
  if (min === max) max = min + 1;
  return { min, max };
}
