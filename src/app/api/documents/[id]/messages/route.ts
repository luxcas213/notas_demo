import { withUser, type RouteContext } from "@/lib/api";
import { listMessages, sendMessage } from "@/lib/chat";

export const GET = withUser<RouteContext>(async (userId, _request, { params }) => {
  const { id } = await params;
  return listMessages(userId, id);
});

export const POST = withUser<RouteContext>(async (userId, request, { params }) => {
  const { id } = await params;
  const body = await request.json();

  // A selection turns the turn into "rewrite these blocks" instead of "append".
  const selection =
    body.selection && typeof body.selection.from === "number"
      ? { from: Number(body.selection.from), to: Number(body.selection.to) }
      : undefined;

  return sendMessage(userId, id, String(body.instruction ?? ""), { selection });
});
