"use client";

import { useEffect, useRef } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";
import { cn } from "@/lib/utils";
import type { TipTapNode } from "@/lib/latex";

/**
 * The one editor in the app. The document view and the proposal previews both
 * use it, so a proposal is rendered by exactly the same code that will render
 * it once accepted — what you approve is what you get.
 */
export function DocEditor({
  content,
  editable,
  onChange,
  onSelectionChange,
  placeholder,
  className,
}: {
  content: TipTapNode;
  editable: boolean;
  onChange?: (content: TipTapNode) => void;
  /** Reports which top-level blocks the cursor spans, for AI editing. */
  onSelectionChange?: (range: { from: number; to: number } | null) => void;
  placeholder?: string;
  className?: string;
}) {
  // The last content this editor itself produced. Anything different arriving
  // through props came from outside (a proposal was accepted) and has to be
  // pushed into the editor; echoing our own output back would move the cursor.
  const lastEmitted = useRef<TipTapNode | null>(null);

  const editor = useEditor({
    // Rendering on the server would mismatch on hydration.
    immediatelyRender: false,
    editable,
    content,
    extensions: [
      StarterKit,
      InlineMath.configure({ katexOptions: { throwOnError: false } }),
      BlockMath.configure({ katexOptions: { throwOnError: false, displayMode: true } }),
    ],
    editorProps: {
      attributes: {
        class: cn("doc min-h-full", className),
        ...(placeholder ? { "data-placeholder": placeholder } : {}),
      },
    },
    onUpdate: ({ editor }) => {
      const next = editor.getJSON() as TipTapNode;
      lastEmitted.current = next;
      onChange?.(next);
    },
    onSelectionUpdate: ({ editor }) => onSelectionChange?.(topLevelRange(editor)),
  });

  // Accepting a proposal rewrites the document while this editor is mounted,
  // so props can change underneath it. Comparing against what we last emitted
  // — rather than against the editor's current state — keeps this to one
  // reference check per keystroke instead of serialising the whole document.
  useEffect(() => {
    if (!editor || content === lastEmitted.current) return;
    lastEmitted.current = content;
    editor.commands.setContent(content, { emitUpdate: false });
  }, [editor, content]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  return <EditorContent editor={editor} className="min-h-0" />;
}

/**
 * Maps the text selection onto top-level block indices — the unit the backend
 * replaces. Returns null when nothing is selected.
 */
function topLevelRange(editor: Editor): { from: number; to: number } | null {
  const { from, to, empty } = editor.state.selection;
  if (empty) return null;

  const $from = editor.state.doc.resolve(from);
  const $to = editor.state.doc.resolve(to);

  const start = $from.depth === 0 ? $from.index() : $from.index(0);
  const end = ($to.depth === 0 ? $to.index() : $to.index(0)) + 1;

  return end > start ? { from: start, to: end } : null;
}
