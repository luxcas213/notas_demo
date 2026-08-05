"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import {
  ChevronRight,
  FilePlus2,
  FileText,
  FolderPlus,
  MoreHorizontal,
  Moon,
  PanelLeftClose,
  Pencil,
  Sun,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/logo";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { FOLDER_COLORS, folderColorClass } from "@/lib/colors";
import type { FolderNode } from "@/lib/folders";
import type { FolderColor } from "@/generated/prisma/enums";

export function Sidebar({ tree }: { tree: FolderNode[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);

  /** Runs a mutation, then lets the server layout re-render the tree. */
  async function mutate(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Algo salió mal");
    } finally {
      setBusy(false);
    }
  }

  async function createRootFolder() {
    await mutate(() => api("/api/folders", { method: "POST", body: { name: "Nueva carpeta" } }));
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Mostrar la barra lateral"
        data-print="hide"
        className="fixed top-3 left-3 z-20 grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <PanelLeftClose className="size-4.5 rotate-180" />
      </button>
    );
  }

  return (
    <aside
      data-print="hide"
      className="flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
    >
      <div className="flex items-center gap-2 p-3">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Logo />
          AI Notes
        </Link>
        <button
          onClick={() => setOpen(false)}
          aria-label="Ocultar la barra lateral"
          className="ml-auto grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        >
          <PanelLeftClose className="size-4.5" />
        </button>
      </div>

      <div className="px-3 pb-2">
        <button
          onClick={createRootFolder}
          disabled={busy}
          className="flex w-full items-center gap-2 rounded-lg border border-sidebar-border bg-background px-3 py-2 text-sm font-medium transition hover:bg-sidebar-accent disabled:opacity-50"
        >
          <FolderPlus className="size-4" />
          Nueva carpeta
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-2">
        {tree.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            Creá una carpeta para empezar a tomar apuntes.
          </p>
        ) : (
          tree.map((folder) => (
            <FolderRow key={folder.id} folder={folder} depth={0} mutate={mutate} busy={busy} />
          ))
        )}
      </nav>

      <div className="flex items-center gap-1 border-t border-sidebar-border p-2">
        <ThemeToggle />
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="ml-auto rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        >
          Salir
        </button>
      </div>
    </aside>
  );
}

function FolderRow({
  folder,
  depth,
  mutate,
  busy,
}: {
  folder: FolderNode;
  depth: number;
  mutate: (action: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const router = useRouter();
  const params = useParams<{ id?: string }>();
  const [expanded, setExpanded] = useState(depth === 0);
  const [renaming, setRenaming] = useState(false);

  const isEmpty = folder.children.length === 0 && folder.documents.length === 0;

  async function createDocument() {
    const document = await api<{ id: string }>("/api/documents", {
      method: "POST",
      body: { name: "Sin título", folderId: folder.id },
    });
    setExpanded(true);
    router.push(`/d/${document.id}`);
  }

  return (
    <div>
      <div
        className="group flex items-center gap-1 rounded-lg pr-1 hover:bg-sidebar-accent"
        style={{ paddingLeft: depth * 12 }}
      >
        <button
          onClick={() => setExpanded((value) => !value)}
          aria-label={expanded ? "Contraer" : "Expandir"}
          aria-expanded={expanded}
          className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground"
        >
          <ChevronRight
            className={cn("size-3.5 transition-transform", expanded && "rotate-90", isEmpty && "opacity-30")}
          />
        </button>

        <span className={cn("size-2 shrink-0 rounded-full", folderColorClass(folder.color))} />

        {renaming ? (
          <InlineRename
            initial={folder.name}
            onCancel={() => setRenaming(false)}
            onSubmit={async (name) => {
              setRenaming(false);
              await mutate(() => api(`/api/folders/${folder.id}`, { method: "PATCH", body: { name } }));
            }}
          />
        ) : (
          <button
            onClick={() => setExpanded((value) => !value)}
            className="flex-1 truncate py-1.5 text-left text-sm"
            title={folder.name}
          >
            {folder.name}
          </button>
        )}

        <RowMenu disabled={busy}>
          <DropdownMenuItem onClick={() => mutate(createDocument)}>
            <FilePlus2 className="size-4" /> Nuevo documento
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              mutate(async () => {
                await api("/api/folders", {
                  method: "POST",
                  body: { name: "Nueva carpeta", parentId: folder.id },
                });
                setExpanded(true);
              })
            }
          >
            <FolderPlus className="size-4" /> Nueva subcarpeta
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil className="size-4" /> Renombrar
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <div className="flex gap-1 px-2 py-1.5">
            {FOLDER_COLORS.map((color) => (
              <button
                key={color.value}
                title={color.label}
                aria-label={color.label}
                onClick={() => mutate(() => setColor(folder.id, color.value))}
                className={cn(
                  "size-4 rounded-full ring-offset-2 ring-offset-popover transition hover:ring-2 hover:ring-ring",
                  color.className,
                  folder.color === color.value && "ring-2 ring-ring",
                )}
              />
            ))}
          </div>
          <DropdownMenuSeparator />

          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              if (!confirm(`¿Eliminar "${folder.name}" con todo lo que tiene adentro?`)) return;
              mutate(() => api(`/api/folders/${folder.id}`, { method: "DELETE" }));
            }}
          >
            <Trash2 className="size-4" /> Eliminar
          </DropdownMenuItem>
        </RowMenu>
      </div>

      {expanded && (
        <div>
          {folder.children.map((child) => (
            <FolderRow key={child.id} folder={child} depth={depth + 1} mutate={mutate} busy={busy} />
          ))}

          {folder.documents.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              depth={depth + 1}
              active={params?.id === document.id}
              mutate={mutate}
              busy={busy}
            />
          ))}

          {isEmpty && (
            <p
              className="py-1 text-xs text-muted-foreground"
              style={{ paddingLeft: (depth + 1) * 12 + 30 }}
            >
              Vacía
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function DocumentRow({
  document,
  depth,
  active,
  mutate,
  busy,
}: {
  document: { id: string; name: string };
  depth: number;
  active: boolean;
  mutate: (action: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
}) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);

  return (
    <div
      className={cn(
        "group flex items-center gap-1 rounded-lg pr-1 hover:bg-sidebar-accent",
        active && "bg-sidebar-accent",
      )}
      style={{ paddingLeft: depth * 12 + 6 }}
    >
      <FileText className="size-3.5 shrink-0 text-muted-foreground" />

      {renaming ? (
        <InlineRename
          initial={document.name}
          onCancel={() => setRenaming(false)}
          onSubmit={async (name) => {
            setRenaming(false);
            await mutate(() => api(`/api/documents/${document.id}`, { method: "PATCH", body: { name } }));
          }}
        />
      ) : (
        <Link href={`/d/${document.id}`} className="flex-1 truncate py-1.5 text-sm" title={document.name}>
          {document.name}
        </Link>
      )}

      <RowMenu disabled={busy}>
        <DropdownMenuItem onClick={() => setRenaming(true)}>
          <Pencil className="size-4" /> Renombrar
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            if (!confirm(`¿Eliminar "${document.name}"?`)) return;
            mutate(async () => {
              await api(`/api/documents/${document.id}`, { method: "DELETE" });
              if (active) router.push("/");
            });
          }}
        >
          <Trash2 className="size-4" /> Eliminar
        </DropdownMenuItem>
      </RowMenu>
    </div>
  );
}

function RowMenu({ children, disabled }: { children: React.ReactNode; disabled: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Acciones"
        className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function InlineRename({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  return (
    <input
      autoFocus
      defaultValue={initial}
      onBlur={(event) => {
        const value = event.currentTarget.value.trim();
        if (value && value !== initial) onSubmit(value);
        else onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") onCancel();
      }}
      onFocus={(event) => event.currentTarget.select()}
      className="my-0.5 min-w-0 flex-1 rounded border border-ring bg-background px-1.5 py-1 text-sm outline-none"
    />
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // The resolved theme is unknown until mount (it depends on the system
  // preference / localStorage). useSyncExternalStore's server/client snapshot
  // split is what React itself uses for this exact "did we hydrate yet"
  // question, so it renders the fallback without a post-mount re-render.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  if (!mounted) return <div className="size-8" />;

  const dark = resolvedTheme === "dark";

  return (
    <button
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
      className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

function setColor(folderId: string, color: FolderColor) {
  return api(`/api/folders/${folderId}`, { method: "PATCH", body: { color } });
}
