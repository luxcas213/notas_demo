import { withUser } from "@/lib/api";
import { createDocument } from "@/lib/documents";

export const POST = withUser(async (userId, request) => {
  const body = await request.json();
  return createDocument(userId, {
    name: String(body.name ?? ""),
    folderId: String(body.folderId ?? ""),
  });
});
