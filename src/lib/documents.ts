import { prisma } from "./prisma";
import type { TipTapNode } from "./latex";

/** An empty TipTap document — what a freshly created note starts as. */
export const EMPTY_DOC: TipTapNode = { type: "doc", content: [] };

export async function createDocument(
  userId: string,
  input: { name: string; folderId: string },
) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre del documento no puede estar vacío");

  const folder = await prisma.folder.findFirst({
    where: { id: input.folderId, ownerId: userId },
    select: { id: true },
  });
  if (!folder) throw new Error("Carpeta no encontrada");

  return prisma.document.create({
    data: {
      name,
      folderId: input.folderId,
      ownerId: userId,
      content: EMPTY_DOC as object,
    },
  });
}

export async function getDocument(userId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, ownerId: userId },
  });
  if (!document) throw new Error("Documento no encontrado");
  return document;
}

export async function updateDocumentContent(
  userId: string,
  documentId: string,
  content: TipTapNode,
) {
  await requireOwnedDocument(userId, documentId);
  return prisma.document.update({
    where: { id: documentId },
    data: { content: content as object },
  });
}

export async function renameDocument(userId: string, documentId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("El nombre del documento no puede estar vacío");
  await requireOwnedDocument(userId, documentId);
  return prisma.document.update({ where: { id: documentId }, data: { name: trimmed } });
}

export async function moveDocument(userId: string, documentId: string, folderId: string) {
  await requireOwnedDocument(userId, documentId);

  const folder = await prisma.folder.findFirst({
    where: { id: folderId, ownerId: userId },
    select: { id: true },
  });
  if (!folder) throw new Error("Carpeta no encontrada");

  return prisma.document.update({ where: { id: documentId }, data: { folderId } });
}

export async function deleteDocument(userId: string, documentId: string) {
  await requireOwnedDocument(userId, documentId);
  return prisma.document.delete({ where: { id: documentId } });
}

async function requireOwnedDocument(userId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, ownerId: userId },
    select: { id: true },
  });
  if (!document) throw new Error("Documento no encontrado");
  return document;
}
