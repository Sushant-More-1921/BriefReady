import { ProjectWorkspaceClient } from "@/components/workspace/ProjectWorkspaceClient";

export default async function ProjectQuestionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectWorkspaceClient projectId={id} activeTab="questions" />;
}
