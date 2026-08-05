import type { FolderColor } from "@/generated/prisma/enums";

/**
 * The fixed folder palette. A closed set (rather than a free colour picker)
 * keeps the sidebar coherent no matter what the student picks.
 */
export const FOLDER_COLORS: { value: FolderColor; label: string; className: string }[] = [
  { value: "GRAY", label: "Gris", className: "bg-neutral-400" },
  { value: "RED", label: "Rojo", className: "bg-red-500" },
  { value: "ORANGE", label: "Naranja", className: "bg-orange-500" },
  { value: "YELLOW", label: "Amarillo", className: "bg-amber-400" },
  { value: "GREEN", label: "Verde", className: "bg-emerald-500" },
  { value: "BLUE", label: "Azul", className: "bg-blue-500" },
  { value: "PURPLE", label: "Violeta", className: "bg-violet-500" },
  { value: "PINK", label: "Rosa", className: "bg-pink-500" },
];

const BY_VALUE = new Map(FOLDER_COLORS.map((color) => [color.value, color]));

export function folderColorClass(color: FolderColor): string {
  return BY_VALUE.get(color)?.className ?? "bg-neutral-400";
}
