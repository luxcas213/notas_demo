import Link from "next/link";
import { FileText } from "lucide-react";

const RELATIVE = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

/** "hace 3 minutos" / "ayer" — a full timestamp is noise on a recents list. */
function timeAgo(iso: string): string {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 7],
    ["week", 4.35],
    ["month", 12],
  ];

  let value = seconds;
  for (const [unit, size] of units) {
    if (Math.abs(value) < size) return RELATIVE.format(-Math.round(value), unit);
    value /= size;
  }
  return RELATIVE.format(-Math.round(value), "year");
}

export function RecentDocuments({
  documents,
}: {
  documents: { id: string; name: string; folder: string; updatedAt: string }[];
}) {
  return (
    <ul className="flex flex-col gap-1">
      {documents.map((document) => (
        <li key={document.id}>
          <Link
            href={`/d/${document.id}`}
            className="flex items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 transition hover:border-border hover:bg-muted"
          >
            <FileText className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{document.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{document.folder}</span>
            <span className="w-24 shrink-0 text-right text-xs text-muted-foreground">
              {timeAgo(document.updatedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
