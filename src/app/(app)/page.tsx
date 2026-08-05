import { auth } from "@/auth";
import { listTree } from "@/lib/folders";
import { Logo } from "@/components/logo";
import { RecentDocuments } from "@/components/recent-documents";

export default async function HomePage() {
  const session = await auth();
  const tree = await listTree(session!.user.id);

  const documents = collectDocuments(tree)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 8);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div className="flex flex-col items-center gap-3 text-center">
        <Logo className="size-10" />
        <h1 className="text-2xl font-semibold tracking-tight">
          {documents.length ? "Seguí donde quedaste" : "Empezá tu primer apunte"}
        </h1>
        <p className="max-w-md text-sm text-muted-foreground">
          {documents.length
            ? "Abrí un documento y pedile a la IA lo que necesites escribir."
            : "Creá una carpeta en la barra lateral, después un documento adentro. Escribís una instrucción y la IA propone el contenido — vos decidís si entra al apunte."}
        </p>
      </div>

      {documents.length > 0 && (
        <RecentDocuments
          documents={documents.map((document) => ({
            id: document.id,
            name: document.name,
            folder: document.folder,
            updatedAt: document.updatedAt.toISOString(),
          }))}
        />
      )}
    </div>
  );
}

type Found = { id: string; name: string; updatedAt: Date; folder: string };

function collectDocuments(
  nodes: Awaited<ReturnType<typeof listTree>>,
  found: Found[] = [],
): Found[] {
  for (const node of nodes) {
    for (const document of node.documents) {
      found.push({ ...document, folder: node.name });
    }
    collectDocuments(node.children, found);
  }
  return found;
}
