import {
  accountIdFromSub,
  getAccountById,
  isSessionVersionValid,
  recoveryOpen,
} from "@/lib/account-store";
import { jsonOk } from "@/lib/api-auth";
import { readSessionFromRequest } from "@/lib/session";

export async function GET(request: Request) {
  let canRecover = false;
  try {
    canRecover = await recoveryOpen();
  } catch {
    canRecover = false;
  }

  const session = readSessionFromRequest(request);
  if (!session || !(await isSessionVersionValid(session))) {
    return jsonOk({ authenticated: false, recoveryOpen: canRecover });
  }
  const id = accountIdFromSub(session.sub);
  const account = id ? await getAccountById(id) : null;
  if (!account) {
    return jsonOk({ authenticated: false, recoveryOpen: canRecover });
  }
  return jsonOk({
    authenticated: true,
    name: account.displayName,
    username: account.username,
    recoveryOpen: canRecover,
  });
}
