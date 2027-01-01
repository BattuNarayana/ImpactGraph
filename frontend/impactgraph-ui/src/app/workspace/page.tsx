import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import WorkspaceApp from "../workspace-app";

export default function WorkspacePage() {
  return (
    <Suspense fallback={<p role="status">Checking your session…</p>}>
      <PrivateWorkspace />
    </Suspense>
  );
}

async function PrivateWorkspace() {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn({ returnBackUrl: "/workspace" });
  return <WorkspaceApp key={userId} />;
}