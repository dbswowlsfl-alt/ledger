import { accountIdFromSub } from "@/lib/account-store";
import { jsonError, jsonOk, requireViewer } from "@/lib/api-auth";
import {
  BackupImportError,
  importBackupSnapshot,
  type BackupImportMode,
} from "@/lib/backup";


export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const userId = accountIdFromSub(viewer.sub);
  if (!userId) return jsonError("login_required", 401);

  const body = (await request.json().catch(() => null)) as
    | { mode?: unknown; backup?: unknown }
    | null;
  if (!body || typeof body !== "object") {
    return jsonError("백업 파일을 읽지 못했습니다.", 400);
  }
  const mode = body.mode;
  if (mode !== "replace" && mode !== "merge") {
    return jsonError(
      "복원 방식(mode)은 replace 또는 merge 중 하나를 골라 주세요.",
      400,
    );
  }
  if (body.backup === undefined) {
    return jsonError("백업 데이터(backup)가 없습니다.", 400);
  }

  try {
    const result = await importBackupSnapshot(
      userId,
      mode as BackupImportMode,
      body.backup,
    );
    return jsonOk(result);
  } catch (error) {
    if (error instanceof BackupImportError) {
      return jsonError(error.message, error.status);
    }
    return jsonError(
      "백업을 복원하지 못했습니다. 기존 데이터는 그대로 유지됩니다.",
      500,
    );
  }
}
