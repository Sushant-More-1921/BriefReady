import { NextResponse } from "next/server";
import { calculateChecklistCompletion } from "@/lib/generators/checklist";
import { getAuthorizedProject } from "@/lib/projects/repository";
import { handleRouteError } from "@/lib/security/api-response";
import { requireSession } from "@/lib/security/request";
import type { ProjectDetailDTO } from "@/types/project";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function buildMarkdownExport(project: ProjectDetailDTO): string {
  const latest = project.latestAnalysis;
  const completion = calculateChecklistCompletion(project.checklistItems);

  const lines: string[] = [
    `# BriefReady Export: ${project.name}`,
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Original Client Request",
    "```text",
    project.originalRequest,
    "```",
  ];

  if (!latest) {
    lines.push("", "_No analysis has been run for this project yet._");
    return lines.join("\n");
  }

  lines.push(
    "",
    `## Analysis Summary (Version ${latest.version})`,
    latest.projectOverview,
    "",
    "## Findings"
  );

  for (const f of latest.findings) {
    const evidenceText = f.evidence?.quote
      ? `Quote: "${f.evidence.quote}" (${f.verification.status})`
      : "Evidence: None (Missing)";
    lines.push(
      `- **[${f.status.toUpperCase()}] ${f.title}** (${f.category}, ${f.priority} priority): ${f.description} — _${evidenceText}_`
    );
  }

  lines.push("", "## Clarification Questions");
  if (latest.questions.length === 0) {
    lines.push("- None");
  } else {
    latest.questions.forEach((q, idx) => {
      lines.push(
        `${idx + 1}. **[${q.priority.toUpperCase()}]** ${q.question} *(Related: ${q.relatedRequirement} — ${q.reason})*`
      );
    });
  }

  const b = latest.brief;
  lines.push(
    "",
    "## Project Brief",
    `> ${b.disclaimer}`,
    `- **Project Name:** ${b.projectName}`,
    `- **Overview:** ${b.projectOverview}`,
    `- **Timeline:** ${b.timeline}`,
    `- **Budget:** ${b.budget}`,
    `- **Objectives:** ${b.objectives.join("; ")}`,
    `- **Confirmed Scope:** ${b.confirmedScope.join("; ")}`,
    `- **Deliverables:** ${b.deliverables.join("; ")}`,
    `- **Technical Requirements:** ${b.technicalRequirements.join("; ")}`,
    `- **Responsibilities:** ${b.responsibilities.join("; ")}`,
    `- **Dependencies:** ${b.dependencies.join("; ")}`,
    `- **Acceptance Criteria:** ${b.acceptanceCriteria.join("; ")}`,
    `- **Unresolved Decisions:** ${
      b.unresolvedDecisions.length > 0 ? b.unresolvedDecisions.join("; ") : "None"
    }`
  );

  lines.push(
    "",
    `## Deliverables Checklist (${completion.completed}/${completion.total} — ${completion.percentage}%)`
  );
  if (project.checklistItems.length === 0) {
    lines.push("- No checklist items.");
  } else {
    for (const item of project.checklistItems) {
      lines.push(
        `- [${item.completed ? "x" : " "}] **${item.title}**${
          item.description ? ` — ${item.description}` : ""
        }`
      );
    }
  }

  return lines.join("\n");
}

export async function GET(req: Request, context: RouteContext) {
  const auth = requireSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const project = await getAuthorizedProject(id, auth.session.userId);
    const url = new URL(req.url);
    const format = url.searchParams.get("format") || "json";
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

    return new NextResponse(
      JSON.stringify({ success: true, data: project }, null, 2),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeSlug}.json"`,
        },
      }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
