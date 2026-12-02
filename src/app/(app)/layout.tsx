import { Suspense } from "react";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth/session";
import { ensureSuperAdmin } from "@/server/users/repo";
import { Sidebar } from "@/features/sidebar/sidebar";
import { WorkspaceTabs } from "@/features/shell/workspace-tabs";
import { SplitProvider } from "@/features/split/split-store";
import { SplitArea } from "@/features/split/split-area";
import { ChatPanel } from "@/mcp/ui/chat-panel";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await ensureSuperAdmin();
  if (!(await currentUser())) redirect("/login");
  return (
    <SplitProvider>
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Suspense fallback={<div className="h-10 border-b bg-bg-subtle" />}>
          <WorkspaceTabs />
        </Suspense>
        <SplitArea>{children}</SplitArea>
      </main>
      <ChatPanel />
    </div>
    </SplitProvider>
  );
}
