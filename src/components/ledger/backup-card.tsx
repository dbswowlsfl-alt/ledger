"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  BACKUP_APP,
  BACKUP_COUNT_LABELS,
  BACKUP_SCHEMA_VERSION,
  countBackupRows,
} from "@/lib/backup-shared";
import { todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

type RestoreMode = "merge" | "replace";

type PendingRestore = {
  fileName: string;
  exportedAt: string;
  backup: Record<string, unknown>;
  counts: Record<string, number>;
};

function formatExportedAt(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  try {
    return new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return raw;
  }
}

export function BackupCard({
  onRestored,
  onToast,
  onError,
}: {
  onRestored: () => void;
  onToast: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const [pending, setPending] = useState<PendingRestore | null>(null);
  const [mode, setMode] = useState<RestoreMode>("merge");
  const [restoring, setRestoring] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!localError) return;
    const timer = window.setTimeout(() => setLocalError(null), 4000);
    return () => window.clearTimeout(timer);
  }, [localError]);

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    setLocalError(null);
    try {
      const res = await fetch("/api/backup/export");
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "백업을 내려받지 못했어요.");
      }
      const blob = await res.blob();
      const filename = `cotd-backup-${todayKeyKst()}.json`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      onToast("전체 JSON 백업을 내려받았어요");
    } catch (error) {
      onError(
        error instanceof Error ? error.message : "백업을 내려받지 못했어요.",
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handleFile(file: File | null) {
    if (!file) return;
    setLocalError(null);
    setPending(null);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error(
          "JSON 파일을 읽지 못했어요. 백업 파일이 손상됐는지 확인해 주세요.",
        );
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("백업 파일 형식이 올바르지 않아요.");
      }
      const backup = parsed as Record<string, unknown>;
      if (backup.app !== BACKUP_APP) {
        throw new Error("COTD 백업 파일이 아니에요.");
      }
      if (backup.schemaVersion !== BACKUP_SCHEMA_VERSION) {
        throw new Error(
          `지원하지 않는 백업 버전이에요. (schemaVersion ${String(backup.schemaVersion ?? "없음")})`,
        );
      }
      if (typeof backup.exportedAt !== "string" || !backup.exportedAt.trim()) {
        throw new Error("백업 파일에 exportedAt 이 없어요.");
      }
      if (
        typeof backup.settings !== "object" ||
        backup.settings === null ||
        Array.isArray(backup.settings)
      ) {
        throw new Error("백업 파일에 settings 가 없어요.");
      }
      for (const { key } of BACKUP_COUNT_LABELS) {
        if (key === "settings") continue;
        if (!Array.isArray(backup[key])) {
          throw new Error(`백업 파일에 ${key} 목록이 없어요.`);
        }
      }
      const counts = countBackupRows(backup);
      setPending({
        fileName: file.name,
        exportedAt: backup.exportedAt,
        backup,
        counts,
      });
      setMode("merge");
    } catch (error) {
      setLocalError(
        error instanceof Error ? error.message : "백업 파일을 읽지 못했어요.",
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRestore() {
    if (!pending || restoring) return;
    setRestoring(true);
    setLocalError(null);
    try {
      const res = await fetch("/api/backup/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, backup: pending.backup }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        ok?: boolean;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "백업을 복원하지 못했어요.");
      }
      setPending(null);
      onToast(
        mode === "replace"
          ? "백업으로 가계부를 복원했어요"
          : "백업을 기존 데이터에 합쳤어요",
      );
      onRestored();
    } catch (error) {
      setLocalError(
        error instanceof Error ? error.message : "백업을 복원하지 못했어요.",
      );
    } finally {
      setRestoring(false);
    }
  }

  const countItems = pending
    ? BACKUP_COUNT_LABELS.filter(({ key }) => (pending.counts[key] ?? 0) > 0)
    : [];

  return (
    <div className="rounded-2xl bg-white px-3.5 py-3 dark:bg-[#171A21]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
            백업 · 복원
          </p>
          <p className="mt-0.5 text-[11.5px] leading-4 text-[#8B95A1]">
            설정·카테고리·카드·거래·저금통 등 전체 기록을 JSON 한 파일로 보관해요.
          </p>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          disabled={downloading}
          className="h-10 w-full rounded-xl text-[12.5px]"
          onClick={() => void handleDownload()}
        >
          <Download className="size-4" />
          {downloading ? "내려받는 중…" : "전체 JSON 내려받기"}
        </Button>
        <label
          className={cn(
            "flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E5E8EB] bg-white px-3 text-[12.5px] font-medium text-[#191F28] transition-colors hover:bg-[#F4F5F7] dark:border-[#2A303C] dark:bg-[#171A21] dark:text-[#F2F4F6] dark:hover:bg-[#1C212B]",
            restoring && "pointer-events-none opacity-50",
          )}
        >
          <Upload className="size-4" />
          백업 파일로 복원
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="백업 파일 고르기"
            disabled={restoring}
            onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>

      {localError ? (
        <div
          role="alert"
          className="mt-2 flex items-start justify-between gap-2 rounded-xl bg-[#FFF1F1] px-3 py-2 text-[12px] leading-4 text-[#F04452]"
        >
          <span className="min-w-0 flex-1">{localError}</span>
          <button
            type="button"
            aria-label="오류 닫기"
            className="-mr-1 grid size-5 shrink-0 place-items-center rounded-full text-[#F04452]/70 hover:bg-[#F04452]/10"
            onClick={() => setLocalError(null)}
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {pending ? (
        <div className="mt-3 rounded-2xl bg-[#F7F8FA] p-3 dark:bg-[#1C212B]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                {pending.fileName}
              </p>
              <p className="mt-0.5 text-[11px] text-[#8B95A1]">
                내보낸 시각 {formatExportedAt(pending.exportedAt)}
              </p>
            </div>
            <button
              type="button"
              aria-label="복원 취소"
              className="grid size-6 shrink-0 place-items-center rounded-full text-[#8B95A1] hover:bg-[#E5E8EB] dark:hover:bg-[#2A303C]"
              onClick={() => setPending(null)}
            >
              <X className="size-3.5" />
            </button>
          </div>

          <p className="mt-2 text-[11.5px] font-medium text-[#4E5968] dark:text-[#C5CDD6]">
            이 백업에 담긴 기록
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {countItems.length > 0 ? (
              countItems.map(({ key, label }) => (
                <span
                  key={key}
                  className="rounded-full bg-white px-2.5 py-1 text-[11.5px] font-medium tabular-nums text-[#4E5968] ring-1 ring-black/[0.04] dark:bg-[#171A21] dark:text-[#C5CDD6]"
                >
                  {label} {(pending.counts[key] ?? 0).toLocaleString("ko-KR")}
                  {key === "settings" ? "" : "건"}
                </span>
              ))
            ) : (
              <span className="text-[11.5px] text-[#8B95A1]">
                비어 있는 백업이에요
              </span>
            )}
          </div>

          <div className="mt-3 space-y-1.5">
            {(
              [
                {
                  id: "merge" as const,
                  title: "기존 데이터에 합치기",
                  desc: "같은 항목은 백업 내용으로 맞추고, 백업에 없는 기존 기록은 그대로 둬요.",
                },
                {
                  id: "replace" as const,
                  title: "기존 데이터를 모두 지우고 교체",
                  desc: "지금 가계부 기록을 전부 비운 뒤 이 백업으로 바꿔요.",
                },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={mode === option.id}
                aria-label={option.title}
                onClick={() => setMode(option.id)}
                className={cn(
                  "flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left transition-colors",
                  mode === option.id
                    ? "bg-white ring-1 ring-[#2DB87E]/50 dark:bg-[#171A21]"
                    : "bg-white/60 ring-1 ring-transparent dark:bg-[#171A21]/60",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                    mode === option.id
                      ? "border-[#2DB87E]"
                      : "border-[#D8DEE5] dark:border-[#3A4250]",
                  )}
                  aria-hidden="true"
                >
                  {mode === option.id ? (
                    <span className="size-2 rounded-full bg-[#2DB87E]" />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block text-[12px] font-medium",
                      option.id === "replace"
                        ? "text-[#C46B3A]"
                        : "text-[#191F28] dark:text-[#F2F4F6]",
                    )}
                  >
                    {option.title}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-[#8B95A1]">
                    {option.desc}
                  </span>
                </span>
              </button>
            ))}
          </div>

          <div className="mt-3 flex justify-end gap-1.5">
            <button
              type="button"
              className="h-9 rounded-xl px-3 text-[12px] font-medium text-[#8B95A1] hover:bg-[#E5E8EB] dark:hover:bg-[#2A303C]"
              disabled={restoring}
              onClick={() => setPending(null)}
            >
              취소
            </button>
            <Button
              type="button"
              disabled={restoring}
              className="h-9 rounded-xl bg-[#2DB87E] px-3.5 text-[12px] text-white hover:bg-[#24A06D]"
              onClick={() => void handleRestore()}
            >
              {restoring ? "복원 중…" : "이 백업으로 복원"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
