import { withUser, type RouteContext } from "@/lib/api";
import { deleteFolder, moveFolder, renameFolder, setFolderColor } from "@/lib/folders";
import type { FolderColor } from "@/generated/prisma/enums";

export const PATCH = withUser<RouteContext>(async (userId, request, { params }) => {
  const { id } = await params;
  const body = await request.json();

  let folder;
  if (typeof body.name === "string") folder = await renameFolder(userId, id, body.name);
  if (typeof body.color === "string") {
    folder = await setFolderColor(userId, id, body.color as FolderColor);
  }
  // `parentId: null` means "move to the root", so check for the key itself.
  if ("parentId" in body) folder = await moveFolder(userId, id, body.parentId ?? null);

  if (!folder) throw new Error("Nada para actualizar");
  return folder;
});

export const DELETE = withUser<RouteContext>(async (userId, _request, { params }) => {
  const { id } = await params;
  await deleteFolder(userId, id);
  return { ok: true };
});
