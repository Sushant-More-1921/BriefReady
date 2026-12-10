import { ClientShareView } from "@/components/collaboration/ClientShareView";

export default async function SharedBriefPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ClientShareView token={token} />;
}
