import type { TipTapNode } from "./latex";

/**
 * The flat block format the AI is asked to produce.
 *
 * Asking a model for raw ProseMirror JSON invites malformed, deeply nested
 * output. A flat list of blocks is far easier for the model to get right and
 * converts to a TipTap document with a single pass — see `blocksToDoc`.
 */
export type ProposalBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "paragraph"; text: string }
  | { type: "math"; latex: string };

/** Splits `a $x^2$ b` into text / inlineMath / text nodes. */
function parseInline(text: string): TipTapNode[] {
  const nodes: TipTapNode[] = [];
  // Non-greedy so consecutive formulas don't get swallowed into one match.
  const pattern = /\$([^$]+)\$/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) {
      nodes.push({ type: "text", text: text.slice(cursor, match.index) });
    }
    nodes.push({ type: "inlineMath", attrs: { latex: match[1] } });
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    nodes.push({ type: "text", text: text.slice(cursor) });
  }
  return nodes;
}

export function blocksToDoc(blocks: ProposalBlock[]): TipTapNode {
  return {
    type: "doc",
    content: blocks.map((block) => {
      switch (block.type) {
        case "heading":
          return {
            type: "heading",
            attrs: { level: block.level },
            content: parseInline(block.text),
          };
        case "math":
          return { type: "blockMath", attrs: { latex: block.latex } };
        case "paragraph":
        default:
          return { type: "paragraph", content: parseInline(block.text) };
      }
    }),
  };
}

/**
 * Flattens a document to plain text with math kept as $latex$, so it can be
 * handed to the model as context without shipping ProseMirror JSON.
 */
export function docToPlainText(node: TipTapNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "inlineMath") return `$${String(node.attrs?.latex ?? "")}$`;
  if (node.type === "blockMath") return `\n$$${String(node.attrs?.latex ?? "")}$$\n`;

  const inner = (node.content ?? []).map(docToPlainText).join("");
  const isBlock = node.type !== "doc" && node.type !== "text";
  return isBlock ? `${inner}\n` : inner;
}

/** Appends a proposal's nodes onto the end of an existing document. */
export function appendDoc(base: TipTapNode, addition: TipTapNode): TipTapNode {
  return {
    type: "doc",
    content: [...(base.content ?? []), ...(addition.content ?? [])],
  };
}

/**
 * Replaces the top-level blocks in `[from, to)` with the proposal's blocks.
 * Ranges are clamped rather than rejected: the document may have grown or
 * shrunk between the moment the student selected and the moment they accepted.
 */
export function replaceRange(
  base: TipTapNode,
  addition: TipTapNode,
  from: number,
  to: number,
): TipTapNode {
  const blocks = base.content ?? [];
  const start = Math.max(0, Math.min(from, blocks.length));
  const end = Math.max(start, Math.min(to, blocks.length));

  return {
    type: "doc",
    content: [...blocks.slice(0, start), ...(addition.content ?? []), ...blocks.slice(end)],
  };
}

/** The sub-document formed by top-level blocks `[from, to)`. */
export function sliceRange(base: TipTapNode, from: number, to: number): TipTapNode {
  const blocks = base.content ?? [];
  const start = Math.max(0, Math.min(from, blocks.length));
  const end = Math.max(start, Math.min(to, blocks.length));
  return { type: "doc", content: blocks.slice(start, end) };
}

/**
 * Validates untrusted block data (model output, request bodies).
 * Throws rather than silently dropping content, so a bad proposal is visible
 * instead of quietly producing a half-empty document.
 */
export function parseBlocks(value: unknown): ProposalBlock[] {
  if (!Array.isArray(value)) throw new Error("La propuesta debe ser una lista de bloques");

  return value.map((raw, index) => {
    if (typeof raw !== "object" || raw === null) {
      throw new Error(`Bloque ${index} inválido`);
    }
    const block = raw as Record<string, unknown>;

    if (block.type === "math") {
      if (typeof block.latex !== "string" || !block.latex.trim()) {
        throw new Error(`Bloque ${index}: falta "latex"`);
      }
      return { type: "math", latex: block.latex };
    }

    if (typeof block.text !== "string") {
      throw new Error(`Bloque ${index}: falta "text"`);
    }

    if (block.type === "heading") {
      const level = Number(block.level ?? 1);
      return {
        type: "heading",
        level: (level >= 1 && level <= 3 ? level : 1) as 1 | 2 | 3,
        text: block.text,
      };
    }

    return { type: "paragraph", text: block.text };
  });
}
