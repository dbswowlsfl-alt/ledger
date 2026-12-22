import { isSessionVersionValid } from "@/lib/account-store";
import { readSessionFromRequest } from "@/lib/session";

export type Viewer = {
  sub: string;
  name: string;
};

export async function requireViewer(
  request: Request,
): Promise<Viewer | Response> {
  const session = await readSessionFromRequest(request);
  if (session && (await isSessionVersionValid(session))) {
    return { sub: session.sub, name: session.name };
  }
  return Response.json(
    { error: "login_required" },
    { status: 401, headers: { "cache-control": "private, no-store" } },
  );
}

export function jsonError(message: string, status = 400): Response {
  return Response.json(
    { error: message },
    { status, headers: { "cache-control": "private, no-store" } },
  );
}

export function jsonOk(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
