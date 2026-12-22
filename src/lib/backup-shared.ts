/** 백업 파일 형식 상수 — 서버(lib/backup.ts)와 화면(backup-card.tsx)이 함께 쓴다. */

export const BACKUP_APP = "cotd";
export const BACKUP_SCHEMA_VERSION = 1;
export const BACKUP_KEY = "cotd-backup-";

/** 백업 JSON 최상위 키와 화면에 보여 줄 한글 이름 */
export const BACKUP_COUNT_LABELS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "settings", label: "설정" },
  { key: "categories", label: "카테고리" },
  { key: "cards", label: "카드" },
  { key: "jars", label: "저금통" },
  { key: "transactions", label: "거래" },
  { key: "quickPresets", label: "자주 쓰는 내역" },
  { key: "cardPaybacks", label: "카드 페이백" },
  { key: "resellItems", label: "리셀" },
  { key: "jarLogs", label: "저금통 입출금" },
  { key: "resists", label: "참음 기록" },
  { key: "subscriptions", label: "구독" },
  { key: "fixedCosts", label: "고정비" },
  { key: "paydayChecks", label: "월급날 체크" },
  { key: "savingsLogs", label: "저축 기록" },
  { key: "savingsGoals", label: "저축 목표" },
  { key: "dailyRecaps", label: "하루 마감" },
  { key: "cheerPhotos", label: "응원 사진" },
  { key: "debtRepayments", label: "빚 상환" },
  { key: "budgetAllocations", label: "0원 예산 배분" },
];

/** 백업 파일에 담긴 실제 개수만 센다 (가짜 숫자 없음). */
export function countBackupRows(snapshot: Record<string, unknown>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { key } of BACKUP_COUNT_LABELS) {
    if (key === "settings") {
      counts[key] =
        typeof snapshot.settings === "object" && snapshot.settings !== null ? 1 : 0;
    } else {
      const list = snapshot[key];
      counts[key] = Array.isArray(list) ? list.length : 0;
    }
  }
  return counts;
}
