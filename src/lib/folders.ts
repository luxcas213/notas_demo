import { prisma } from "./prisma";
import type { FolderColor } from "@/generated/prisma/enums";

export type FolderNode = {
  id: string;
  name: string;
  color: FolderColor;
  parentId: string | null;
  children: FolderNode[];
  documents: { id: string; name: string; updatedAt: Date }[];
};

/**
 * Every function here takes the acting `userId` and scopes its queries by it,
 * so a caller can never touch another user's tree by guessing an id.
 */

export async function createFolder(
  userId: string,
  input: { name: string; color?: FolderColor; parentId?: string | null },
) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre de la carpeta no puede estar vacío");

  // Guard against attaching to someone else's folder.
  if (input.parentId) await requireOwnedFolder(userId, input.parentId);

  return prisma.folder.create({
    data: {
      name,
      color: input.color ?? "GRAY",
      parentId: input.parentId ?? null,
      ownerId: userId,
    },
  });
}

/**
 * Returns the whole tree. This is a personal tool — a user has tens of folders,
 * not thousands — so one flat query plus an in-memory assembly beats a
 * recursive CTE in both code size and round trips.
 */
export async function listTree(userId: string): Promise<FolderNode[]> {
  const [folders, documents] = await Promise.all([
    prisma.folder.findMany({
      where: { ownerId: userId },
      orderBy: { name: "asc" },
    }),
    prisma.document.findMany({
      where: { ownerId: userId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, folderId: true, updatedAt: true },
    }),
  ]);

  const nodes = new Map<string, FolderNode>(
    folders.map((f) => [
      f.id,
      { id: f.id, name: f.name, color: f.color, parentId: f.parentId, children: [], documents: [] },
    ]),
  );

  for (const doc of documents) {
    nodes.get(doc.folderId)?.documents.push({
      id: doc.id,
      name: doc.name,
      updatedAt: doc.updatedAt,
    });
  }

  const roots: FolderNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  return roots;
}

export async function renameFolder(userId: string, folderId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("El nombre de la carpeta no puede estar vacío");
  await requireOwnedFolder(userId, folderId);
  return prisma.folder.update({ where: { id: folderId }, data: { name: trimmed } });
}

export async function setFolderColor(userId: string, folderId: string, color: FolderColor) {
  await requireOwnedFolder(userId, folderId);
  return prisma.folder.update({ where: { id: folderId }, data: { color } });
}

export async function moveFolder(userId: string, folderId: string, parentId: string | null) {
  await requireOwnedFolder(userId, folderId);

  if (parentId) {
    await requireOwnedFolder(userId, parentId);
    // Moving a folder inside itself or one of its own descendants would
    // detach that whole branch from every root — it'd vanish from the tree.
    if (parentId === folderId || (await isDescendant(userId, parentId, folderId))) {
      throw new Error("No se puede mover una carpeta dentro de sí misma");
    }
  }

  return prisma.folder.update({ where: { id: folderId }, data: { parentId } });
}

/** Deletes the folder and, by cascade, its subfolders and documents. */
export async function deleteFolder(userId: string, folderId: string) {
  await requireOwnedFolder(userId, folderId);
  return prisma.folder.delete({ where: { id: folderId } });
}

async function requireOwnedFolder(userId: string, folderId: string) {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, ownerId: userId },
    select: { id: true },
  });
  if (!folder) throw new Error("Carpeta no encontrada");
  return folder;
}

/** True if `candidateId` sits anywhere below `ancestorId`. */
async function isDescendant(userId: string, candidateId: string, ancestorId: string) {
  const folders = await prisma.folder.findMany({
    where: { ownerId: userId },
    select: { id: true, parentId: true },
  });
  const parentOf = new Map(folders.map((f) => [f.id, f.parentId]));

  let current = parentOf.get(candidateId) ?? null;
  while (current) {
    if (current === ancestorId) return true;
    current = parentOf.get(current) ?? null;
  }
  return false;
}
