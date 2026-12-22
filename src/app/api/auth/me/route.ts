import {
  accountIdFromSub,
  getAccountById,
  isSessionVersionValid,
} from "@/lib/account-store";
import { jsonOk } from "@/lib/api-auth";
import { readSessionFromRequest } from "@/lib/session";

export async function GET(request: Request) {
  const session = await readSessionFromRequest(request);
  if (!session || !(await isSessionVersionValid(session))) {
    return jsonOk({ authenticated: false });
  }
  const id = accountIdFromSub(session.sub);
  const account = id ? await getAccountById(id) : null;
  if (!account) return jsonOk({ authenticated: false });
  return jsonOk({
    authenticated: true,
    name: account.displayName,
    username: account.username,
  });
}
