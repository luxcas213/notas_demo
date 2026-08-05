/**
 * Serializes a TipTap/ProseMirror document to LaTeX.
 *
 * Math nodes already store raw LaTeX in `attrs.latex`, so this is a tree walk,
 * not a translation. Everything else maps to plain LaTeX commands.
 */

export type TipTapNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: { type: string }[];
  text?: string;
};

const HEADING_COMMANDS = ["section", "subsection", "subsubsection", "paragraph"];

/** Characters LaTeX treats specially in plain text. */
const ESCAPES: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "{": "\\{",
  "}": "\\}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

/**
 * Escapes in a single pass. Doing it as successive `.replace()` calls would
 * re-escape the braces that `\textbackslash{}` itself introduces.
 */
export function escapeLatex(text: string): string {
  return text.replace(/[\\{}&%$#_~^]/g, (char) => ESCAPES[char]);
}

function applyMarks(text: string, marks: { type: string }[] = []): string {
  return marks.reduce((acc, mark) => {
    switch (mark.type) {
      case "bold":
        return `\\textbf{${acc}}`;
      case "italic":
        return `\\textit{${acc}}`;
      case "underline":
        return `\\underline{${acc}}`;
      case "code":
        return `\\texttt{${acc}}`;
      default:
        return acc;
    }
  }, text);
}

function renderChildren(node: TipTapNode): string {
  return (node.content ?? []).map(renderNode).join("");
}

function renderNode(node: TipTapNode): string {
  switch (node.type) {
    case "doc":
      return renderChildren(node);

    case "text":
      return applyMarks(escapeLatex(node.text ?? ""), node.marks);

    case "hardBreak":
      return "\\\\\n";

    case "paragraph": {
      const body = renderChildren(node);
      return body.trim() ? `${body}\n\n` : "";
    }

    case "heading": {
      // TipTap levels are 1-based; anything deeper than \paragraph collapses onto it.
      const level = Number(node.attrs?.level ?? 1);
      const command = HEADING_COMMANDS[Math.min(level, HEADING_COMMANDS.length) - 1];
      return `\\${command}{${renderChildren(node)}}\n\n`;
    }

    case "bulletList":
      return `\\begin{itemize}\n${renderChildren(node)}\\end{itemize}\n\n`;

    case "orderedList":
      return `\\begin{enumerate}\n${renderChildren(node)}\\end{enumerate}\n\n`;

    case "listItem":
      return `  \\item ${renderChildren(node).trim()}\n`;

    case "blockquote":
      return `\\begin{quote}\n${renderChildren(node).trim()}\n\\end{quote}\n\n`;

    case "codeBlock":
      return `\\begin{verbatim}\n${renderChildren(node)}\n\\end{verbatim}\n\n`;

    case "horizontalRule":
      return "\\hrulefill\n\n";

    // Math nodes carry raw LaTeX already — pass it straight through.
    case "inlineMath":
      return `$${String(node.attrs?.latex ?? "")}$`;

    case "blockMath":
      return `\\[\n${String(node.attrs?.latex ?? "")}\n\\]\n\n`;

    default:
      // Unknown node: don't lose the text inside it.
      return renderChildren(node);
  }
}

/** Serializes the document body only (no preamble). */
export function toLatexBody(doc: TipTapNode): string {
  return renderNode(doc).trim();
}

/** Serializes a full, compilable standalone .tex document. */
export function toLatexDocument(doc: TipTapNode, title: string): string {
  return `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage[spanish]{babel}
\\usepackage{amsmath,amssymb,amsthm}
\\usepackage[margin=2.5cm]{geometry}

\\title{${escapeLatex(title)}}
\\date{}

\\begin{document}
\\maketitle

${toLatexBody(doc)}

\\end{document}
`;
}
