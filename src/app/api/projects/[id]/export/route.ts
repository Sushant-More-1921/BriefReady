import { NextResponse } from "next/server";
import { buildMarkdownExport, buildTextExport } from "@/lib/projects/export";
import { getAuthorizedProject } from "@/lib/projects/repository";
import { handleRouteError } from "@/lib/security/api-response";
import { requireSession } from "@/lib/security/request";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const project = await getAuthorizedProject(id, auth.session.userId);
    const url = new URL(req.url);
    const format = url.searchParams.get("format") || "txt";
    const safeSlug =
      project.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "briefready-project";

    if (format === "md" || format === "markdown") {
      const markdown = buildMarkdownExport(project);
      return new NextResponse(markdown, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeSlug}.md"`,
        },
      });
    }

    const textExport = buildTextExport(project);
    return new NextResponse(textExport, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}.txt"`,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
