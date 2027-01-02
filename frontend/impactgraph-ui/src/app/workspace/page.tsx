import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import WorkspaceApp from "../workspace-app";
import WorkspaceLoading from "./loading";

export default function WorkspacePage() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <PrivateWorkspace />
    </Suspense>
  );
}

async function PrivateWorkspace() {
  const { userId, redirectToSignIn } = await auth();

  if (!userId) {
    return redirectToSignIn({
      returnBackUrl: "/workspace",
    });
  }

  return <WorkspaceApp key={userId} />;
}