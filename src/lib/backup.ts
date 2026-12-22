import {
  BACKUP_APP,
  BACKUP_SCHEMA_VERSION,
} from "@/lib/backup-shared";
import { sql, withTransaction, type TxQuery } from "@/lib/db";
import { isDateKey, todayKeyKst } from "@/lib/time";

/**
 * COTD 전체 백업 · 복원 (PR #17)
 *
 * - 스키마 v1: `app: "cotd"`, `schemaVersion: 1`
 * - accounts(로그인 비밀정보)·auth_rate_limits·schema_migrations 같은 시스템 표는 내보내지 않는다.
 * - 사용자 데이터 표(user_settings + migrations/001..015 의 사용자 소유 표 전부)를 한 파일에 담는다.
 * - 복원은 하나의 DB 트랜잭션으로 실행되어, 한 줄이라도 실패하면 기존 데이터가 그대로 남는다.
 */


type JsonObj = Record<string, unknown>;

type TableSpec = {
  /** 백업 JSON 최상위 키 */
  key: string;
  /** 실제 DB 테이블 이름 */
  table: string;
  /** user_id 를 제외한 컬럼 목록 */
  columns: string[];
  /** merge 시 충돌 판정 키 (user_id 포함 가능) */
  conflict: string[];
  /** merge 시 갱신할 컬럼 (기본: conflict 키를 뺀 columns) */
  updateColumns?: string[];
};

/** 복원 시 외래키를 만족하는 삽입 순서 */
export const BACKUP_TABLES: TableSpec[] = [
  {
    key: "categories",
    table: "categories",
    columns: [
      "id",
      "name",
      "color",
      "kind",
      "sort_order",
      "created_at",
      "weekly_limit",
      "food_group",
      "food_bucket",
    ],
    conflict: ["id"],
  },
  {
    key: "cards",
    table: "cards",
    columns: [
      "id",
      "name",
      "color",
      "month_limit",
      "performance_target",
      "benefit",
      "sort_order",
      "active",
      "created_at",
      "billing_day",
      "statement_amount",
      "include_expected_bill",
    ],
    conflict: ["id"],
  },
  {
    key: "jars",
    table: "savings_jars",
    columns: [
      "id",
      "name",
      "color",
      "balance",
      "target_amount",
      "sort_order",
      "created_at",
    ],
    conflict: ["id"],
  },
  {
    key: "transactions",
    table: "transactions",
    columns: [
      "id",
      "date",
      "type",
      "amount",
      "category_id",
      "memo",
      "created_at",
      "is_reward",
      "card_id",
      "excluded_from_budget",
      "prepaid",
      "prepaid_source",
      "prepaid_at",
      "installment_months",
      "item",
    ],
    conflict: ["id"],
  },
  {
    key: "quickPresets",
    table: "quick_presets",
    columns: [
      "id",
      "kind",
      "amount",
      "category_id",
      "card_id",
      "memo",
      "item",
      "created_at",
    ],
    conflict: ["id"],
  },
  {
    key: "cardPaybacks",
    table: "card_paybacks",
    columns: ["id", "card_id", "amount", "month_key", "date", "memo", "created_at"],
    conflict: ["id"],
  },
  {
    key: "resellItems",
    table: "resell_items",
    columns: [
      "id",
      "title",
      "cost_amount",
      "card_id",
      "cost_tx_id",
      "bought_at",
      "sale_amount",
      "sold_at",
      "status",
      "net_profit",
      "sale_tx_id",
      "created_at",
    ],
    conflict: ["id"],
  },
  {
    key: "jarLogs",
    table: "jar_entries",
    columns: [
      "id",
      "jar_id",
      "kind",
      "amount",
      "memo",
      "date",
      "source_kind",
      "source_id",
      "created_at",
    ],
    conflict: ["id"],
  },
  {
    key: "resists",
    table: "resist_logs",
    columns: [
      "id",
      "date",
      "amount",
      "memo",
      "created_at",
      "allocation_kind",
      "allocation_jar_id",
      "allocation_amount",
    ],
    conflict: ["id"],
  },
  {
    key: "subscriptions",
    table: "subscriptions",
    columns: [
      "id",
      "name",
      "amount",
      "cycle",
      "billing_day",
      "cancel_candidate",
      "active",
      "created_at",
    ],
    conflict: ["id"],
  },
  {
    key: "fixedCosts",
    table: "fixed_costs",
    columns: ["id", "name", "amount", "billing_day", "active", "created_at"],
    conflict: ["id"],
  },
  {
    key: "paydayChecks",
    table: "payday_checks",
    columns: [
      "period_key",
      "savings_done",
      "emergency_done",
      "invest_done",
      "subs_reviewed",
      "updated_at",
    ],
    conflict: ["user_id", "period_key"],
  },
  {
    key: "savingsLogs",
    table: "savings_logs",
    columns: [
      "id",
      "period_key",
      "saved_amount",
      "invest_amount",
      "emergency_amount",
      "memo",
      "created_at",
    ],
    conflict: ["user_id", "period_key"],
    updateColumns: [
      "saved_amount",
      "invest_amount",
      "emergency_amount",
      "memo",
      "created_at",
    ],
  },
  {
    key: "savingsGoals",
    table: "savings_goals",
    columns: [
      "id",
      "name",
      "target_amount",
      "saved_amount",
      "sort_order",
      "created_at",
    ],
    conflict: ["id"],
  },
  {
    key: "dailyRecaps",
    table: "daily_recaps",
    columns: ["date", "closed_at"],
    conflict: ["user_id", "date"],
    updateColumns: ["closed_at"],
  },
  {
    key: "cheerPhotos",
    table: "cheer_photos",
    columns: ["id", "data_url", "sort_order", "created_at"],
    conflict: ["id"],
  },
  {
    key: "debtRepayments",
    table: "debt_repayments",
    columns: [
      "id",
      "amount",
      "date",
      "memo",
      "source_kind",
      "source_id",
      "created_at",
    ],
    conflict: ["id"],
  },
  {
    key: "budgetAllocations",
    table: "budget_allocations",
    columns: ["id", "period_key", "bucket", "amount", "updated_at"],
    conflict: ["user_id", "period_key", "bucket"],
    updateColumns: ["amount", "updated_at"],
  },
];

/** user_settings 에서 백업·복원하는 컬럼 (user_id, updated_at 제외) */
export const SETTINGS_COLUMNS = [
  "month_start_day",
  "week_start_day",
  "payday",
  "salary_amount",
  "savings_amount",
  "emergency_amount",
  "hide_amounts",
  "invest_amount",
  "invest_name",
  "food_month_limit",
  "savings_goal_name",
  "savings_goal_amount",
  "savings_goal_saved",
  "emergency_months",
  "emergency_saved",
  "existing_savings_amount",
  "existing_savings_note",
  "budget_start_month",
  "debt_initial_amount",
  "debt_remaining_amount",
  "debt_monthly_target",
  "debt_payday",
  "milestone_labels",
  "side_split_debt",
  "side_split_jar1",
  "side_split_jar2",
  "jars_seeded",
  "cheer_quotes",
];

const JSONB_COLUMNS = new Set(["milestone_labels", "cheer_quotes"]);
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class BackupImportError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BackupImportError";
    this.status = status;
  }
}

export type BackupSnapshot = {
  app: typeof BACKUP_APP;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  exportedDateKst: string;
  settings: JsonObj;
  [key: string]: unknown;
};

export type BackupImportResult = {
  ok: true;
  mode: BackupImportMode;
  counts: Record<string, number>;
};

export type BackupImportMode = "replace" | "merge";

function stripUserId(row: Record<string, unknown>): JsonObj {
  const out: JsonObj = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "user_id") continue;
    out[key] = value;
  }
  return out;
}

/** 읽기 전용: 사용자의 모든 가계부 데이터를 한 스냅샷으로 모은다. */
export async function buildBackupSnapshot(
  userId: string,
): Promise<BackupSnapshot> {
  const [settingsRows, ...tableRows] = await Promise.all([
    sql<Record<string, unknown>>(
      `select * from user_settings where user_id = $1::uuid limit 1`,
      [userId],
    ),
    ...BACKUP_TABLES.map((spec) =>
      sql<Record<string, unknown>>(
        `select * from ${spec.table} where user_id = $1::uuid`,
        [userId],
      ),
    ),
  ]);

  const snapshot: BackupSnapshot = {
    app: BACKUP_APP,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    exportedDateKst: todayKeyKst(),
    settings: settingsRows[0] ? stripUserId(settingsRows[0]) : {},
  };
  BACKUP_TABLES.forEach((spec, index) => {
    const rows = tableRows[index] ?? [];
    snapshot[spec.key] = rows.map(stripUserId);
  });
  return snapshot;
}

function isPlainObject(value: unknown): value is JsonObj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): boolean {
  return typeof value === "string" && UUID_RE.test(value);
}

function validateSnapshot(raw: unknown): {
  settings: JsonObj;
  rowsByKey: Map<string, JsonObj[]>;
} {
  if (!isPlainObject(raw)) {
    throw new BackupImportError("백업 파일 형식이 올바르지 않아요.");
  }
  if (raw.app !== BACKUP_APP) {
    throw new BackupImportError("COTD 백업 파일이 아니에요.");
  }
  if (raw.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new BackupImportError(
      `지원하지 않는 백업 버전이에요. (schemaVersion ${String(raw.schemaVersion ?? "없음")})`,
    );
  }
  if (typeof raw.exportedAt !== "string" || !raw.exportedAt.trim()) {
    throw new BackupImportError("백업 파일에 exportedAt 이 없어요.");
  }
  if (!isPlainObject(raw.settings)) {
    throw new BackupImportError("백업 파일에 settings 가 없어요.");
  }
  const settings = raw.settings;
  for (const column of SETTINGS_COLUMNS) {
    if (!(column in settings)) {
      throw new BackupImportError(
        `백업 파일의 settings 에 ${column} 값이 없어요.`,
      );
    }
  }

  const rowsByKey = new Map<string, JsonObj[]>();
  for (const spec of BACKUP_TABLES) {
    const list = raw[spec.key];
    if (!Array.isArray(list)) {
      throw new BackupImportError(
        `백업 파일에 ${spec.key} 목록이 없어요.`,
      );
    }
    const rows: JsonObj[] = [];
    list.forEach((item, index) => {
      if (!isPlainObject(item)) {
        throw new BackupImportError(
          `${spec.key} ${index + 1}번째 항목 형식이 올바르지 않아요.`,
        );
      }
      for (const column of spec.columns) {
        if (!(column in item)) {
          throw new BackupImportError(
            `${spec.key} ${index + 1}번째 항목에 ${column} 값이 없어요.`,
          );
        }
      }
      if ("id" in item && !isUuid(item.id)) {
        throw new BackupImportError(
          `${spec.key} ${index + 1}번째 항목의 id 형식이 올바르지 않아요.`,
        );
      }
      if (spec.key === "transactions" && !isDateKey(String(item.date ?? ""))) {
        throw new BackupImportError(
          `transactions ${index + 1}번째 항목의 날짜가 올바르지 않아요.`,
        );
      }
      rows.push(item);
    });
    rowsByKey.set(spec.key, rows);
  }
  return { settings, rowsByKey };
}

function toParam(column: string, value: unknown): unknown {
  if (JSONB_COLUMNS.has(column)) {
    return JSON.stringify(value ?? {});
  }
  return value === undefined ? null : value;
}

function updateColumnsFor(spec: TableSpec): string[] {
  if (spec.updateColumns) return spec.updateColumns;
  return spec.columns.filter((column) => !spec.conflict.includes(column));
}

async function insertRow(
  tx: TxQuery,
  spec: TableSpec,
  row: JsonObj,
  userId: string,
  mode: BackupImportMode,
): Promise<void> {
  const columns = spec.columns;
  const allColumns = ["user_id", ...columns];
  const placeholders = allColumns.map((_, index) => `$${index + 1}`);
  const params: unknown[] = [
    userId,
    ...columns.map((column) => toParam(column, row[column])),
  ];

  let text = `insert into ${spec.table} (${allColumns.join(", ")}) values (${placeholders.join(", ")})`;

  if (mode === "merge") {
    const updateCols = updateColumnsFor(spec);
    const target = spec.conflict
      .map((column) => (column === "user_id" ? "user_id" : column))
      .join(", ");
    if (updateCols.length > 0) {
      const sets = updateCols
        .map((column) => `${column} = excluded.${column}`)
        .join(", ");
      text += ` on conflict (${target}) do update set ${sets}`;
    } else {
      text += ` on conflict (${target}) do nothing`;
    }
  }

  await tx(text, params);
}

/** 복원 실행. 모든 변경은 하나의 트랜잭션에서 일어난다. */
export async function importBackupSnapshot(
  userId: string,
  mode: BackupImportMode,
  rawBackup: unknown,
): Promise<BackupImportResult> {
  if (mode !== "replace" && mode !== "merge") {
    throw new BackupImportError(
      "복원 방식은 replace 또는 merge 중 하나를 골라 주세요.",
    );
  }

  const { settings, rowsByKey } = validateSnapshot(rawBackup);

  try {
    return await withTransaction(async (tx) => {
      // 다른 계정의 같은 UUID 행을 덮어쓰지 못하게 먼저 확인한다 (id 는 전역 PK).
      for (const spec of BACKUP_TABLES) {
        const rows = rowsByKey.get(spec.key) ?? [];
        if (!spec.columns.includes("id") || rows.length === 0) continue;
        const ids = rows.map((row) => String(row.id));
        const clash = await tx<{ id: string }>(
          `select id::text from ${spec.table}
            where user_id <> $1::uuid and id = any($2::uuid[])
            limit 1`,
          [userId, ids],
        );
        if (clash[0]) {
          throw new BackupImportError(
            "다른 계정의 기록과 겹치는 항목이 있어 복원할 수 없어요.",
            409,
          );
        }
      }

      if (mode === "replace") {
        // 자식 → 부모 순서로 현재 사용자 데이터를 모두 비운 뒤 백업을 그대로 넣는다.
        const deleteOrder = [
          "resell_items",
          "card_paybacks",
          "quick_presets",
          "jar_entries",
          "resist_logs",
          "transactions",
          "debt_repayments",
          "daily_recaps",
          "cheer_photos",
          "payday_checks",
          "savings_logs",
          "savings_goals",
          "budget_allocations",
          "subscriptions",
          "fixed_costs",
          "cards",
          "categories",
          "savings_jars",
        ];
        for (const table of deleteOrder) {
          await tx(`delete from ${table} where user_id = $1::uuid`, [userId]);
        }
      }

      // 1) categories — merge 시 같은 (kind, 이름) 이 이미 있으면 그 id 로 합친다.
      const categoryMap = new Map<string, string>();
      const categorySpec = BACKUP_TABLES.find((spec) => spec.key === "categories")!;
      for (const row of rowsByKey.get("categories") ?? []) {
        const oldId = String(row.id);
        if (mode === "merge") {
          const existing = await tx<{ id: string }>(
            `select id::text from categories
              where user_id = $1::uuid and kind = $2 and lower(name) = lower($3)
              limit 1`,
            [userId, String(row.kind), String(row.name)],
          );
          if (existing[0] && existing[0].id !== oldId) {
            categoryMap.set(oldId, existing[0].id);
            await tx(
              `update categories
                  set name = $3, color = $4, kind = $5, sort_order = $6,
                      created_at = $7, weekly_limit = $8, food_group = $9,
                      food_bucket = $10
                where id = $1::uuid and user_id = $2::uuid`,
              [
                existing[0].id,
                userId,
                row.name,
                row.color,
                row.kind,
                row.sort_order,
                row.created_at,
                row.weekly_limit,
                row.food_group,
                row.food_bucket,
              ],
            );
            continue;
          }
        }
        await insertRow(tx, categorySpec, row, userId, mode);
        categoryMap.set(oldId, oldId);
      }

      // 2) cards — merge 시 같은 이름(소문자) 이 이미 있으면 그 id 로 합친다.
      const cardMap = new Map<string, string>();
      const cardSpec = BACKUP_TABLES.find((spec) => spec.key === "cards")!;
      for (const row of rowsByKey.get("cards") ?? []) {
        const oldId = String(row.id);
        if (mode === "merge") {
          const existing = await tx<{ id: string }>(
            `select id::text from cards
              where user_id = $1::uuid and lower(name) = lower($2)
              limit 1`,
            [userId, String(row.name)],
          );
          if (existing[0] && existing[0].id !== oldId) {
            cardMap.set(oldId, existing[0].id);
            await tx(
              `update cards
                  set name = $3, color = $4, month_limit = $5,
                      performance_target = $6, benefit = $7, sort_order = $8,
                      active = $9, created_at = $10, billing_day = $11,
                      statement_amount = $12, include_expected_bill = $13
                where id = $1::uuid and user_id = $2::uuid`,
              [
                existing[0].id,
                userId,
                row.name,
                row.color,
                row.month_limit,
                row.performance_target,
                row.benefit,
                row.sort_order,
                row.active,
                row.created_at,
                row.billing_day,
                row.statement_amount,
                row.include_expected_bill,
              ],
            );
            continue;
          }
        }
        await insertRow(tx, cardSpec, row, userId, mode);
        cardMap.set(oldId, oldId);
      }

      // 3) 나머지 표 — FK 참조 id 를 위에서 만든 매핑으로 바꿔 끼운다.
      for (const spec of BACKUP_TABLES) {
        if (spec.key === "categories" || spec.key === "cards") continue;
        for (const row of rowsByKey.get(spec.key) ?? []) {
          const mapped: JsonObj = { ...row };
          if (spec.key === "transactions") {
            mapped.category_id =
              categoryMap.get(String(row.category_id)) ?? row.category_id;
            mapped.card_id =
              row.card_id == null
                ? null
                : (cardMap.get(String(row.card_id)) ?? row.card_id);
          } else if (spec.key === "quickPresets") {
            mapped.category_id =
              categoryMap.get(String(row.category_id)) ?? row.category_id;
            mapped.card_id =
              row.card_id == null
                ? null
                : (cardMap.get(String(row.card_id)) ?? row.card_id);
          } else if (spec.key === "cardPaybacks") {
            mapped.card_id =
              cardMap.get(String(row.card_id)) ?? row.card_id;
          } else if (spec.key === "resellItems") {
            mapped.card_id =
              row.card_id == null
                ? null
                : (cardMap.get(String(row.card_id)) ?? row.card_id);
          }
          await insertRow(tx, spec, mapped, userId, mode);
        }
      }

      // 4) user_settings — 항상 한 행만 유지한다.
      const settingsValues = SETTINGS_COLUMNS.map((column) =>
        toParam(column, settings[column]),
      );
      const insertCols = ["user_id", ...SETTINGS_COLUMNS];
      const params = [userId, ...settingsValues];
      const placeholders = insertCols.map((_, index) => `$${index + 1}`);
      const updates = SETTINGS_COLUMNS.map(
        (column) => `${column} = excluded.${column}`,
      ).join(", ");
      await tx(
        `insert into user_settings (${insertCols.join(", ")}, updated_at)
         values (${placeholders.join(", ")}, now())
         on conflict (user_id) do update
           set ${updates}, updated_at = now()`,
        params,
      );

      const counts: Record<string, number> = { settings: 1 };
      for (const spec of BACKUP_TABLES) {
        counts[spec.key] = rowsByKey.get(spec.key)?.length ?? 0;
      }
      return { ok: true as const, mode, counts };
    });
  } catch (error) {
    if (error instanceof BackupImportError) throw error;
    const detail =
      error instanceof Error ? error.message.split("\n")[0] : "알 수 없는 오류";
    throw new BackupImportError(
      `백업을 복원하지 못했어요. 기존 데이터는 그대로 유지됩니다. (${detail})`,
      400,
    );
  }
}

