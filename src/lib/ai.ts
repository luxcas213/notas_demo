import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { ProposalBlock } from "./proposal";

/** Overridable so the model can be swapped without touching code. */
const MODEL = process.env.AI_MODEL ?? "gemini-3.5-flash";

/**
 * Temperature is deliberately left at the provider default.
 *
 * The usual advice for structured output is to pin temperature near 0, but
 * Google explicitly recommends against changing it on Gemini 3.x: lowering it
 * can cause looping and degraded reasoning, and it degrades worst on exactly
 * the mathematical content this product is built around. Schema enforcement
 * (below) already guarantees the shape, so there's nothing left for a low
 * temperature to buy us.
 *
 * The knob is still here — set AI_TEMPERATURE to override and measure.
 */
const TEMPERATURE = process.env.AI_TEMPERATURE
  ? Number(process.env.AI_TEMPERATURE)
  : undefined;

/** A single note-taking turn is short. This caps a runaway generation. */
const MAX_OUTPUT_TOKENS = 2048;

/**
 * Property order here must match the order they're described in the prompt —
 * Gemini's structured output degrades when the two disagree.
 */
const blockSchema = z.object({
  type: z
    .enum(["heading", "paragraph", "math"])
    .describe("heading: título de sección. paragraph: texto. math: ecuación destacada."),
  text: z
    .string()
    .describe(
      'Texto del bloque, para heading y paragraph. Matemática inline entre signos $, por ejemplo "sea $f(x)=x^2$". Vacío si type es math.',
    ),
  level: z
    .number()
    .int()
    .min(1)
    .max(3)
    .describe("Nivel del título (1 a 3). Sólo aplica si type es heading; si no, 1."),
  latex: z
    .string()
    .describe('LaTeX crudo de la ecuación, sin los signos $. Sólo si type es math; si no, "".'),
});

const replySchema = z.object({
  kind: z
    .enum(["question", "proposal"])
    .describe(
      "question si falta información esencial para escribir lo que se pide. proposal si podés escribirlo con lo que ya sabés.",
    ),
  text: z
    .string()
    .describe(
      "Si kind es question: la pregunta, corta y concreta. Si kind es proposal: un comentario breve para el chat, NUNCA el contenido.",
    ),
  blocks: z
    .array(blockSchema)
    .describe("El contenido propuesto. Vacío si kind es question."),
});

export type AiReply =
  | { kind: "question"; text: string }
  | { kind: "proposal"; text: string; blocks: ProposalBlock[] };

const BASE_RULES = `Sos el motor de AI Notes, una herramienta para tomar apuntes técnicos (ingeniería, matemática, física, computación) durante una clase en vivo.

REGLAS INVIOLABLES:

1. NUNCA INVENTES. Si falta un dato esencial para escribir lo que se pide (qué teorema exactamente, qué notación usa la cátedra, si quiere demostración), devolvé kind="question" con una sola pregunta concreta. Ante la duda, preguntá.

2. ESCRIBÍ SÓLO LO QUE SE PIDE. No agregues secciones, ejemplos, corolarios ni motivación que no hayan pedido. No estás escribiendo un libro de texto, estás transcribiendo un apunte.

3. TONO DE APUNTE. Español rioplatense, preciso y seco. Sin frases de relleno, sin "en esta sección veremos", sin cierres tipo "en resumen".

4. MATEMÁTICA EN LATEX. Dentro de un párrafo va entre signos $ (por ejemplo "sea $f(x) = x^2$"). Una ecuación que va sola y destacada va en un bloque type="math", con el LaTeX en el campo latex y SIN los signos $.

5. RESPETÁ LA NOTACIÓN DEL DOCUMENTO. Si el documento ya usa cierta notación o numeración, seguila en vez de imponer la tuya.

Antes de responder, verificá: ¿cada bloque que escribiste fue efectivamente pedido? Si agregaste algo de más, sacalo.`;

const APPEND_TASK = `TAREA: el estudiante quiere agregar contenido nuevo al final del documento.`;

const REPLACE_TASK = `TAREA: el estudiante seleccionó un fragmento del documento y quiere modificarlo.

Devolvé la versión NUEVA Y COMPLETA de ese fragmento — va a reemplazarlo entero, no se va a fusionar con lo anterior. Conservá todo lo que el estudiante no pidió cambiar: si pidió corregir una fórmula, el resto del texto vuelve igual.`;

export async function generateReply(input: {
  instruction: string;
  /** Plain-text rendering of the confirmed document, for context. */
  documentContext?: string;
  /** The selected fragment, when the student is editing an existing part. */
  selection?: string;
  /** Prior turns, oldest first. */
  history?: { role: "USER" | "ASSISTANT"; content: string }[];
}): Promise<AiReply> {
  const editing = Boolean(input.selection?.trim());

  const sections: string[] = [editing ? REPLACE_TASK : APPEND_TASK];

  if (input.documentContext?.trim()) {
    sections.push(`DOCUMENTO ACTUAL (para contexto y notación):\n${input.documentContext.trim()}`);
  }
  if (editing) {
    sections.push(`FRAGMENTO SELECCIONADO (esto es lo que vas a reemplazar):\n${input.selection!.trim()}`);
  }
  if (input.history?.length) {
    const turns = input.history
      .map((turn) => `${turn.role === "USER" ? "ESTUDIANTE" : "VOS"}: ${turn.content}`)
      .join("\n");
    sections.push(`CONVERSACIÓN HASTA ACÁ:\n${turns}`);
  }
  sections.push(`INSTRUCCIÓN DEL ESTUDIANTE: ${input.instruction}`);

  const result = await generateText({
    model: google(MODEL),
    system: BASE_RULES,
    prompt: sections.join("\n\n"),
    output: Output.object({ schema: replySchema }),
    ...(TEMPERATURE !== undefined ? { temperature: TEMPERATURE } : {}),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxRetries: 2,
  });

  const reply = result.output;

  if (reply.kind === "question") {
    return { kind: "question", text: reply.text };
  }

  const blocks = toBlocks(reply.blocks);

  // A "proposal" with nothing in it is really the model failing to commit;
  // treat it as a question so the turn stays useful instead of writing nothing.
  if (blocks.length === 0) {
    return { kind: "question", text: reply.text };
  }

  return { kind: "proposal", text: reply.text, blocks };
}

/** Narrows the flat schema shape into the discriminated union the app uses. */
function toBlocks(raw: z.infer<typeof replySchema>["blocks"]): ProposalBlock[] {
  return raw.flatMap((block): ProposalBlock[] => {
    if (block.type === "math") {
      const latex = block.latex.trim();
      return latex ? [{ type: "math", latex }] : [];
    }
    const text = block.text.trim();
    if (!text) return [];
    if (block.type === "heading") {
      const level = Math.min(Math.max(block.level, 1), 3) as 1 | 2 | 3;
      return [{ type: "heading", level, text }];
    }
    return [{ type: "paragraph", text }];
  });
}
