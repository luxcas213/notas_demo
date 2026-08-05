import { withUser, type RouteContext } from "@/lib/api";
import {
  deleteDocument,
  getDocument,
  moveDocument,
  renameDocument,
  updateDocumentContent,
} from "@/lib/documents";
import type { TipTapNode } from "@/lib/latex";

export const GET = withUser<RouteContext>(async (userId, _request, { params }) => {
  const { id } = await params;
  return getDocument(userId, id);
});

export const PATCH = withUser<RouteContext>(async (userId, request, { params }) => {
  const { id } = await params;
  const body = await request.json();

  let document;
  if (typeof body.name === "string") document = await renameDocument(userId, id, body.name);
  if (typeof body.folderId === "string") document = await moveDocument(userId, id, body.folderId);
  if (body.content) {
    document = await updateDocumentContent(userId, id, body.content as TipTapNode);
  }

  if (!document) throw new Error("Nada para actualizar");
  return document;
});

export const DELETE = withUser<RouteContext>(async (userId, _request, { params }) => {
  const { id } = await params;
  await deleteDocument(userId, id);
  return { ok: true };
});
