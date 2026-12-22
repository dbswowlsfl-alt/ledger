import { accountIdFromSub } from "@/lib/account-store";
import { jsonError, requireViewer } from "@/lib/api-auth";
import { buildBackupSnapshot } from "@/lib/backup";
import { todayKeyKst } from "@/lib/time";


export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const userId = accountIdFromSub(viewer.sub);
  if (!userId) return jsonError("login_required", 401);

  try {
    const snapshot = await buildBackupSnapshot(userId);
    const filename = `cotd-backup-${todayKeyKst()}.json`;
    return new Response(JSON.stringify(snapshot, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(
      error instanceof Error
        ? error.message
        : "백업을 내려받지 못했습니다.",
      500,
    );
  }
}
