import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { getDocument } from "@/lib/documents";
import { listMessages } from "@/lib/chat";
import { Workspace, type MessageView } from "@/components/workspace";
import type { TipTapNode } from "@/lib/latex";

export async function generateMetadata({ params }: PageProps<"/d/[id]">) {
  const session = await auth();
  if (!session?.user?.id) return { title: "AI Notes" };

  const { id } = await params;
  try {
    const document = await getDocument(session.user.id, id);
    return { title: `${document.name} · AI Notes` };
  } catch {
    return { title: "AI Notes" };
  }
}

export default async function DocumentPage({ params }: PageProps<"/d/[id]">) {
  const session = await auth();
  const { id } = await params;

  let document;
  let messages;
  try {
    [document, messages] = await Promise.all([
      getDocument(session!.user.id, id),
      listMessages(session!.user.id, id),
    ]);
  } catch {
    notFound();
  }

  return (
    <Workspace
      documentId={document.id}
      documentName={document.name}
      initialContent={document.content as unknown as TipTapNode}
      initialMessages={messages.map(
        (message): MessageView => ({
          id: message.id,
          role: message.role,
          content: message.content,
          previewContent: (message.previewContent as unknown as TipTapNode) ?? null,
          previewStatus: message.previewStatus,
          previewOp: message.previewOp,
        }),
      )}
    />
  );
}
