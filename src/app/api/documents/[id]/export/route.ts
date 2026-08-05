import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDocument } from "@/lib/documents";
import { toLatexDocument, type TipTapNode } from "@/lib/latex";
import type { RouteContext } from "@/lib/api";

/**
 * Downloads the document as a compilable `.tex` file.
 *
 * PDF export deliberately has no endpoint: the reading view already renders the
 * document exactly as it should print, so the browser's own print-to-PDF gives
 * the same result without shipping a headless browser to a serverless function.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const { id } = await params;

  let document;
  try {
    document = await getDocument(session.user.id, id);
  } catch {
    return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  }

  const tex = toLatexDocument(document.content as unknown as TipTapNode, document.name);
  const filename = `${document.name.replace(/[^\w\s.-]/g, "").trim() || "documento"}.tex`;

  return new NextResponse(tex, {
    headers: {
      "Content-Type": "application/x-tex; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
