"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Check, Download, Printer, X } from "lucide-react";
import { useAutosave, type SaveStatus } from "@/lib/use-autosave";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { DocEditor } from "@/components/doc-editor";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import type { TipTapNode } from "@/lib/latex";

export type MessageView = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  previewContent: TipTapNode | null;
  previewStatus: "PENDING" | "ACCEPTED" | "DISCARDED" | null;
  previewOp: "APPEND" | "REPLACE" | null;
};

export function Workspace({
  documentId,
  documentName,
  initialContent,
  initialMessages,
}: {
  documentId: string;
  documentName: string;
  initialContent: TipTapNode;
  initialMessages: MessageView[];
}) {
  const router = useRouter();
  const [content, setContent] = useState(initialContent);
  const [messages, setMessages] = useState(initialMessages);
  const [selection, setSelection] = useState<{ from: number; to: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** One debounce timer per pending proposal being reworked. */
  const previewTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = previewTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  const documentSave = useAutosave<TipTapNode>(
    useCallback(
      (next) => api(`/api/documents/${documentId}`, { method: "PATCH", body: { content: next } }),
      [documentId],
    ),
  );

  const scheduleSave = useCallback(
    (next: TipTapNode) => {
      setContent(next);
      documentSave.schedule(next);
    },
    [documentSave],
  );

  async function send(instruction: string) {
    setError(null);
    setSending(true);

    // Show the student's own words immediately; the model takes a moment.
    const optimisticId = `pending-${Date.now()}`;
    setMessages((current) => [
      ...current,
      {
        id: optimisticId,
        role: "USER",
        content: instruction,
        previewContent: null,
        previewStatus: null,
        previewOp: null,
      },
    ]);

    try {
      const result = await api<{ userMessage: MessageView; assistantMessage: MessageView }>(
        `/api/documents/${documentId}/messages`,
        { method: "POST", body: { instruction, selection } },
      );
      setMessages((current) => [
        ...current.filter((message) => message.id !== optimisticId),
        result.userMessage,
        result.assistantMessage,
      ]);
      setSelection(null);
    } catch (cause) {
      setMessages((current) => current.filter((message) => message.id !== optimisticId));
      setError(cause instanceof Error ? cause.message : "No pudimos generar la propuesta");
    } finally {
      setSending(false);
    }
  }

  async function resolve(messageId: string, action: "accept" | "discard") {
    try {
      if (action === "accept") {
        // Accepting makes the server re-read both the document and the preview
        // and merge them. Push every local edit first, or it merges a stale
        // copy and silently drops whatever was still in the debounce window.
        await documentSave.flush();

        const local = messages.find((message) => message.id === messageId)?.previewContent;
        if (local) {
          await api(`/api/proposals/${messageId}`, {
            method: "PATCH",
            body: { previewContent: local },
          });
        }
      }

      const result = await api<{ content?: TipTapNode }>(`/api/proposals/${messageId}`, {
        method: "POST",
        body: { action },
      });
      if (action === "accept" && result.content) setContent(result.content);

      setMessages((current) =>
        current.map((message) =>
          message.id === messageId
            ? { ...message, previewStatus: action === "accept" ? "ACCEPTED" : "DISCARDED" }
            : message,
        ),
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No pudimos aplicar el cambio");
    }
  }

  function updatePreview(messageId: string, next: TipTapNode) {
    setMessages((current) =>
      current.map((message) =>
        message.id === messageId ? { ...message, previewContent: next } : message,
      ),
    );

    // Persisting a reworked proposal only matters if the tab is reloaded before
    // it's accepted — `resolve` pushes the local copy anyway — so this is
    // debounced per message and its failures are not worth interrupting for.
    const timers = previewTimers.current;
    const existing = timers.get(messageId);
    if (existing) clearTimeout(existing);

    timers.set(
      messageId,
      setTimeout(() => {
        timers.delete(messageId);
        api(`/api/proposals/${messageId}`, {
          method: "PATCH",
          body: { previewContent: next },
        }).catch(() => {});
      }, 1500),
    );
  }

  return (
    // Sizes are strings so they're read as percentages, not pixels.
    <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
      <ResizablePanel defaultSize="38" minSize="24" data-print="hide">
        <ChatPanel
          messages={messages}
          sending={sending}
          error={error}
          selection={selection}
          onClearSelection={() => setSelection(null)}
          onSend={send}
          onResolve={resolve}
          onEditPreview={updatePreview}
        />
      </ResizablePanel>

      <ResizableHandle data-print="hide" />

      <ResizablePanel defaultSize="62" minSize="30">
        <DocumentPanel
          documentId={documentId}
          documentName={documentName}
          content={content}
          editing={editing}
          saveStatus={documentSave.status}
          onToggleEditing={() => setEditing((value) => !value)}
          onChange={scheduleSave}
          onSelectionChange={setSelection}
        />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

/* -------------------------------------------------------------------------- */

function ChatPanel({
  messages,
  sending,
  error,
  selection,
  onClearSelection,
  onSend,
  onResolve,
  onEditPreview,
}: {
  messages: MessageView[];
  sending: boolean;
  error: string | null;
  selection: { from: number; to: number } | null;
  onClearSelection: () => void;
  onSend: (instruction: string) => void;
  onResolve: (messageId: string, action: "accept" | "discard") => void;
  onEditPreview: (messageId: string, content: TipTapNode) => void;
}) {
  const [draft, setDraft] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  function submit() {
    const instruction = draft.trim();
    if (!instruction || sending) return;
    setDraft("");
    onSend(instruction);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center px-4 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        Workspace
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {messages.length === 0 && (
          <p className="px-1 py-8 text-sm text-muted-foreground">
            Pedile lo que necesites escribir. Por ejemplo:{" "}
            <em>“el enunciado del teorema de Rolle, sin demostración”</em>.
            <br />
            <br />
            Nada entra al documento hasta que aceptes la propuesta.
          </p>
        )}

        <div className="flex flex-col gap-5">
          {messages.map((message) => (
            <Message
              key={message.id}
              message={message}
              onResolve={onResolve}
              onEditPreview={onEditPreview}
            />
          ))}

          {sending && (
            <p className="text-sm text-muted-foreground" role="status">
              Pensando…
            </p>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <div ref={bottom} />
      </div>

      <div className="shrink-0 px-4 pb-4">
        {selection && (
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">
              Editando {selection.to - selection.from === 1
                ? "1 bloque seleccionado"
                : `${selection.to - selection.from} bloques seleccionados`}
            </span>
            <button
              onClick={onClearSelection}
              className="ml-auto text-muted-foreground hover:text-foreground"
              aria-label="Cancelar la selección"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2 rounded-3xl border border-input bg-background p-2 pl-4 focus-within:border-ring">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            rows={1}
            placeholder={selection ? "¿Qué cambio querés en la selección?" : "Escribí una instrucción…"}
            aria-label="Instrucción para la IA"
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-[15px] outline-none placeholder:text-muted-foreground"
          />
          <button
            onClick={submit}
            disabled={!draft.trim() || sending}
            aria-label="Enviar"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition disabled:opacity-30"
          >
            <ArrowUp className="size-4.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function Message({
  message,
  onResolve,
  onEditPreview,
}: {
  message: MessageView;
  onResolve: (messageId: string, action: "accept" | "discard") => void;
  onEditPreview: (messageId: string, content: TipTapNode) => void;
}) {
  if (message.role === "USER") {
    return (
      <div className="self-end rounded-3xl rounded-br-lg bg-muted px-4 py-2.5 text-[15px] whitespace-pre-wrap">
        {message.content}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[15px] whitespace-pre-wrap">{message.content}</p>

      {message.previewContent && message.previewStatus && (
        <Proposal
          message={message}
          onResolve={onResolve}
          onEdit={(content) => onEditPreview(message.id, content)}
        />
      )}
    </div>
  );
}

/** The heart of the product: a document-in-waiting the student can rework. */
function Proposal({
  message,
  onResolve,
  onEdit,
}: {
  message: MessageView;
  onResolve: (messageId: string, action: "accept" | "discard") => void;
  onEdit: (content: TipTapNode) => void;
}) {
  const pending = message.previewStatus === "PENDING";
  const accepted = message.previewStatus === "ACCEPTED";

  return (
    <article
      className={cn(
        "overflow-hidden rounded-xl border",
        pending ? "border-pending-border bg-pending-bg" : "border-border bg-muted",
      )}
    >
      <header className="flex items-center gap-2 px-3 py-2 text-xs">
        <span
          className={cn(
            "size-1.5 rounded-full",
            pending ? "bg-pending" : accepted ? "bg-emerald-500" : "bg-muted-foreground",
          )}
        />
        <span className={cn("font-semibold tracking-wide uppercase", pending && "text-pending")}>
          {pending ? "Propuesta" : accepted ? "Aceptada" : "Descartada"}
        </span>
        <span className="ml-auto text-muted-foreground">
          {pending
            ? message.previewOp === "REPLACE"
              ? "Reemplaza la selección · editable"
              : "Se agrega al final · editable"
            : accepted
              ? "Ya está en el documento"
              : null}
        </span>
      </header>

      {pending && (
        <>
          <div className="max-h-80 overflow-y-auto bg-background px-4 py-3">
            <DocEditor
              content={message.previewContent!}
              editable
              onChange={onEdit}
              className="text-[15px]"
            />
          </div>

          <footer className="flex items-center gap-2 p-2">
            <button
              onClick={() => onResolve(message.id, "accept")}
              className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
            >
              <Check className="size-4" />
              Aceptar
            </button>
            <button
              onClick={() => onResolve(message.id, "discard")}
              className="rounded-full px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground"
            >
              Descartar
            </button>
          </footer>
        </>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */

function DocumentPanel({
  documentId,
  documentName,
  content,
  editing,
  saveStatus,
  onToggleEditing,
  onChange,
  onSelectionChange,
}: {
  documentId: string;
  documentName: string;
  content: TipTapNode;
  editing: boolean;
  saveStatus: SaveStatus;
  onToggleEditing: () => void;
  onChange: (content: TipTapNode) => void;
  onSelectionChange: (range: { from: number; to: number } | null) => void;
}) {
  const isEmpty = !content.content?.length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header data-print="hide" className="flex h-12 shrink-0 items-center gap-2 px-4">
        <h1 className="truncate text-sm font-medium">{documentName}</h1>
        <SaveIndicator status={saveStatus} />

        <div className="ml-auto flex items-center gap-1">
          <a
            href={`/api/documents/${documentId}/export`}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground"
          >
            <Download className="size-4" />
            LaTeX
          </a>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground"
          >
            <Printer className="size-4" />
            PDF
          </button>

          <div className="ml-1 flex rounded-lg bg-muted p-0.5" role="group" aria-label="Modo">
            <ModeButton active={!editing} onClick={onToggleEditing}>
              Lectura
            </ModeButton>
            <ModeButton active={editing} onClick={onToggleEditing}>
              Edición
            </ModeButton>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-16">
        <div
          data-print="page"
          className={cn(
            "mx-auto max-w-[68ch] rounded-xl px-2 py-6",
            editing && "ring-1 ring-border",
          )}
        >
          {isEmpty && !editing ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              El documento está vacío. Pedile algo a la IA en el Workspace, o pasá a modo edición
              para escribir vos.
            </p>
          ) : (
            <DocEditor
              content={content}
              editable={editing}
              onChange={onChange}
              onSelectionChange={onSelectionChange}
              placeholder="Escribí acá…"
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Silent while idle — a permanent "Guardado" badge is just noise. */
function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "idle") return null;

  const label =
    status === "saving" ? "Guardando…" : status === "saved" ? "Guardado" : "No se pudo guardar";

  return (
    <span
      role="status"
      className={cn(
        "shrink-0 text-xs",
        status === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}

function ModeButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={active ? undefined : onClick}
      aria-pressed={active}
      className={cn(
        "rounded-md px-2.5 py-1 text-xs font-medium transition",
        active ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
