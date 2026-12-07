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

function formatTextList(label: string, items: string[]): string[] {
  if (items.length === 0) {
    return [`  ${label}: None`];
  }
  return [`  ${label}:`, ...items.map((item) => `    • ${item}`)];
}

function buildTextExport(project: ProjectDetailDTO): string {
  const latest = project.latestAnalysis;
  const completion = calculateChecklistCompletion(project.checklistItems);
  const divider = "=".repeat(72);
  const subDivider = "-".repeat(72);

  const lines: string[] = [
    divider,
    `BRIEFREADY PROJECT REPORT — ${project.name.toUpperCase()}`,
    divider,
    `PROJECT   : ${project.name}`,
    `GENERATED : ${new Date().toISOString()}`,
    "",
    "1. ORIGINAL CLIENT REQUEST",
    subDivider,
    project.originalRequest.trim(),
  ];

  if (!latest) {
    lines.push("", "No analysis has been run for this project yet.", divider);
    return lines.join("\n");
  }

  lines.push(
    "",
    `2. ANALYSIS SUMMARY (VERSION ${latest.version})`,
    subDivider,
    latest.projectOverview,
    "",
    "3. REQUIREMENT FINDINGS",
    subDivider
  );

  latest.findings.forEach((f, idx) => {
    const evidenceText = f.evidence?.quote
      ? `"${f.evidence.quote}" (${f.verification.status})`
      : "None (Missing)";
    lines.push(
      `  ${idx + 1}. [${f.status.toUpperCase()}] **${f.title.toUpperCase()}**`,
      `     Category : ${f.category} | Priority: ${f.priority.toUpperCase()}`,
      `     Details  : ${f.description}`,
      `     Evidence : ${evidenceText}`,
      ""
    );
  });

  lines.push("4. CLARIFICATION QUESTIONS", subDivider);
  if (latest.questions.length === 0) {
    lines.push("  No clarification questions.");
  } else {
    latest.questions.forEach((q, idx) => {
      lines.push(
        `  ${idx + 1}. [${q.priority.toUpperCase()}] ${q.question}`,
        `     Related : ${q.relatedRequirement}`,
        `     Reason  : ${q.reason}`,
        ""
      );
    });
  }

  const b = latest.brief;
  lines.push(
    "5. PROJECT BRIEF",
    subDivider,
    `  NOTE: ${b.disclaimer}`,
    "",
    `  PROJECT NAME : ${b.projectName}`,
    `  OVERVIEW     : ${b.projectOverview}`,
    `  TIMELINE     : ${b.timeline}`,
    `  BUDGET       : ${b.budget}`,
    ...formatTextList("OBJECTIVES", b.objectives),
    ...formatTextList("CONFIRMED SCOPE", b.confirmedScope),
    ...formatTextList("DELIVERABLES", b.deliverables),
    ...formatTextList("TECHNICAL REQUIREMENTS", b.technicalRequirements),
    ...formatTextList("RESPONSIBILITIES", b.responsibilities),
    ...formatTextList("DEPENDENCIES", b.dependencies),
    ...formatTextList("ACCEPTANCE CRITERIA", b.acceptanceCriteria),
    ...formatTextList("UNRESOLVED DECISIONS", b.unresolvedDecisions),
    "",
    `6. DELIVERABLES CHECKLIST (${completion.completed}/${completion.total} — ${completion.percentage}%)`,
    subDivider
  );

  if (project.checklistItems.length === 0) {
    lines.push("  No checklist items.");
  } else {
    for (const item of project.checklistItems) {
      lines.push(
        `  [${item.completed ? "X" : " "}] **${item.title}**${
          item.description ? ` — ${item.description}` : ""
        }`
      );
    }
  }

  lines.push("", divider);
  return lines.join("\n");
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
