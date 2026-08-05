import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { listTree } from "@/lib/folders";
import { Sidebar } from "@/components/sidebar";

/**
 * The app shell. The tree is read straight from the database here rather than
 * through the API — this already runs on the server, so an HTTP hop would only
 * add latency.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const tree = await listTree(session.user.id);

  return (
    <div className="flex h-dvh min-h-0 flex-1">
      <Sidebar tree={tree} />
      {/* min-h-0 is load-bearing: without it a flex item won't shrink below
          its content's height, so the chat growing pushes the whole page
          down instead of scrolling inside its own panel. */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
