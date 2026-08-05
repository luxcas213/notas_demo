import { withUser, type RouteContext } from "@/lib/api";
import { acceptProposal, discardProposal, updateProposal } from "@/lib/chat";
import type { TipTapNode } from "@/lib/latex";

/** Reworks a pending preview without accepting it. */
export const PATCH = withUser<RouteContext>(async (userId, request, { params }) => {
  const { id } = await params;
  const body = await request.json();
  if (!body.previewContent) throw new Error("Falta el contenido de la propuesta");
  return updateProposal(userId, id, body.previewContent as TipTapNode);
});

/** Resolves a pending preview: `{ "action": "accept" | "discard" }`. */
export const POST = withUser<RouteContext>(async (userId, request, { params }) => {
  const { id } = await params;
  const { action } = await request.json();

  if (action === "accept") return acceptProposal(userId, id);
  if (action === "discard") return discardProposal(userId, id);
  throw new Error('La acción debe ser "accept" o "discard"');
});
