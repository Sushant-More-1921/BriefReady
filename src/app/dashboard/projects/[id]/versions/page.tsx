import { ProjectWorkspaceClient } from "@/components/workspace/ProjectWorkspaceClient";

export default async function ProjectVersionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectWorkspaceClient projectId={id} activeTab="versions" />;
}
