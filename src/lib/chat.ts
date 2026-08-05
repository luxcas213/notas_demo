import { prisma } from "./prisma";
import { generateReply } from "./ai";
import {
  appendDoc,
  blocksToDoc,
  docToPlainText,
  replaceRange,
  sliceRange,
} from "./proposal";
import type { TipTapNode } from "./latex";

/** How many prior turns to feed the model as context. */
const HISTORY_LIMIT = 10;

/** A selection is a half-open range of top-level blocks: `[from, to)`. */
export type BlockRange = { from: number; to: number };

export async function listMessages(userId: string, documentId: string) {
  await requireOwnedDocument(userId, documentId);
  return prisma.chatMessage.findMany({
    where: { documentId },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Runs one turn of the workspace conversation: records what the student asked,
 * asks the model, and records the answer.
 *
 * A proposal is stored as a *pending preview* on the assistant message — the
 * document is not touched here. `acceptProposal` is the only writer.
 *
 * Passing a `selection` switches the turn from "append at the end" to "rewrite
 * these blocks", and the proposal remembers which range it was meant to replace.
 */
export async function sendMessage(
  userId: string,
  documentId: string,
  instruction: string,
  options: { selection?: BlockRange } = {},
) {
  const trimmed = instruction.trim();
  if (!trimmed) throw new Error("La instrucción no puede estar vacía");

  const document = await requireOwnedDocument(userId, documentId);
  const content = document.content as unknown as TipTapNode;

  const selection = normalizeRange(options.selection);
  // Read the selected text from the stored document rather than trusting the
  // client's copy of it — the two can disagree, and the document wins.
  const selectionText = selection
    ? docToPlainText(sliceRange(content, selection.from, selection.to))
    : undefined;

  const history = await prisma.chatMessage.findMany({
    where: { documentId },
    orderBy: { createdAt: "desc" },
    take: HISTORY_LIMIT,
    select: { role: true, content: true },
  });

  const userMessage = await prisma.chatMessage.create({
    data: { documentId, role: "USER", content: trimmed },
  });

  const reply = await generateReply({
    instruction: trimmed,
    documentContext: docToPlainText(content),
    selection: selectionText,
    history: history.reverse(),
  });

  const assistantMessage = await prisma.chatMessage.create({
    data: {
      documentId,
      role: "ASSISTANT",
      content: reply.text,
      ...(reply.kind === "proposal"
        ? {
            previewContent: blocksToDoc(reply.blocks) as object,
            previewStatus: "PENDING" as const,
            previewOp: selection ? ("REPLACE" as const) : ("APPEND" as const),
            previewFrom: selection?.from ?? null,
            previewTo: selection?.to ?? null,
          }
        : {}),
    },
  });

  return { userMessage, assistantMessage };
}

/** Edits a pending preview before accepting it (the student can rework it). */
export async function updateProposal(
  userId: string,
  messageId: string,
  previewContent: TipTapNode,
) {
  const message = await requirePendingProposal(userId, messageId);
  return prisma.chatMessage.update({
    where: { id: message.id },
    data: { previewContent: previewContent as object },
  });
}

/**
 * The only path by which a document ever changes. Applies the preview — append
 * or replace, depending on how the turn started — and marks the proposal
 * accepted. Both writes or neither.
 */
export async function acceptProposal(userId: string, messageId: string) {
  const message = await requirePendingProposal(userId, messageId);

  const document = await prisma.document.findUniqueOrThrow({
    where: { id: message.documentId },
    select: { content: true },
  });

  const base = document.content as unknown as TipTapNode;
  const preview = message.previewContent as unknown as TipTapNode;

  const merged =
    message.previewOp === "REPLACE"
      ? replaceRange(base, preview, message.previewFrom ?? 0, message.previewTo ?? 0)
      : appendDoc(base, preview);

  const [updatedDocument] = await prisma.$transaction([
    prisma.document.update({
      where: { id: message.documentId },
      data: { content: merged as object },
    }),
    prisma.chatMessage.update({
      where: { id: message.id },
      data: { previewStatus: "ACCEPTED" },
    }),
  ]);

  return updatedDocument;
}

export async function discardProposal(userId: string, messageId: string) {
  const message = await requirePendingProposal(userId, messageId);
  return prisma.chatMessage.update({
    where: { id: message.id },
    data: { previewStatus: "DISCARDED" },
  });
}

function normalizeRange(range?: BlockRange): BlockRange | undefined {
  if (!range) return undefined;
  const from = Math.max(0, Math.trunc(range.from));
  const to = Math.max(from, Math.trunc(range.to));
  // An empty range selects nothing — treat it as no selection at all.
  return to > from ? { from, to } : undefined;
}

async function requireOwnedDocument(userId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, ownerId: userId },
  });
  if (!document) throw new Error("Documento no encontrado");
  return document;
}

async function requirePendingProposal(userId: string, messageId: string) {
  const message = await prisma.chatMessage.findFirst({
    where: { id: messageId, document: { ownerId: userId } },
  });
  if (!message) throw new Error("Mensaje no encontrado");
  if (!message.previewContent) throw new Error("Ese mensaje no tiene una propuesta");
  // Re-accepting an already-resolved proposal would duplicate it in the document.
  if (message.previewStatus !== "PENDING") {
    throw new Error("Esa propuesta ya fue resuelta");
  }
  return message;
}
