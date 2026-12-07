import type { ChecklistDraftItem, VerifiedFinding } from "@/types/analysis";

export function generateDeliverablesChecklist(
  findings: VerifiedFinding[]
): ChecklistDraftItem[] {
  const confirmedDeliverables = findings.filter(
    (f) =>
      f.status === "confirmed" &&
      f.verification.verified &&
      (f.category === "deliverable" || f.category === "page")
  );

  const seenTitles = new Set<string>();
  const items: ChecklistDraftItem[] = [];

  for (const finding of confirmedDeliverables) {
    const key = finding.title.trim().toLowerCase();
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);

    const quoteSuffix = finding.evidence?.quote
      ? ` (Source quote: "${finding.evidence.quote}")`
      : "";

    items.push({
      id: `checklist-${items.length + 1}`,
      title: finding.title.trim(),
      description: `${finding.description.trim()}${quoteSuffix}`,
      completed: false,
      sourceFindingId: finding.id,
    });
  }

  return items;
}

export function calculateChecklistCompletion(
  items: Array<{ completed: boolean }>
): { total: number; completed: number; percentage: number } {
  const total = items.length;
  if (total === 0) {
    return { total: 0, completed: 0, percentage: 0 };
  }
  const completed = items.filter((item) => item.completed).length;
  const percentage = Math.round((completed / total) * 100);
  return { total, completed, percentage };
}
