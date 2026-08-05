import { withUser } from "@/lib/api";
import { createFolder, listTree } from "@/lib/folders";
import type { FolderColor } from "@/generated/prisma/enums";

export const GET = withUser((userId) => listTree(userId));

export const POST = withUser(async (userId, request) => {
  const body = await request.json();
  return createFolder(userId, {
    name: String(body.name ?? ""),
    color: body.color as FolderColor | undefined,
    parentId: body.parentId ?? null,
  });
});
