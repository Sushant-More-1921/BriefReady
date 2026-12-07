"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ClarificationQuestion } from "@/types/analysis";

interface QuestionsViewProps {
  questions: ClarificationQuestion[];
}

export function QuestionsView({ questions }: QuestionsViewProps) {
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [copiedAll, setCopiedAll] = React.useState(false);

  const handleCopyAll = async () => {
    const formatted = questions
      .map(
        (q, index) =>
          `${index + 1}. [${q.priority.toUpperCase()}] ${q.question}\n   Related: ${q.relatedRequirement}\n   Reason: ${q.reason}`
      )
      .join("\n\n");
    await navigator.clipboard.writeText(formatted);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  const handleCopyOne = async (q: ClarificationQuestion) => {
    await navigator.clipboard.writeText(q.question);
    setCopiedId(q.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#1E293B]">
            Clarification Questions ({questions.length})
          </h2>
          <p className="text-sm text-[#64748B]">
            Questions derived from unclear and missing requirements.
          </p>
        </div>

        {questions.length > 0 && (
          <Button variant="outline" size="sm" onClick={handleCopyAll}>
            {copiedAll ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied All
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy All
              </>
            )}
          </Button>
        )}
      </div>

      {questions.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-[#64748B]">
            No clarification questions needed. All extracted requirements are
            confirmed.
          </CardContent>
        </Card>
      ) : (
        <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          {questions.map((q, index) => (
            <div key={q.id} className="p-4 sm:p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#64748B]">
                    #{index + 1}
                  </span>
                  <Badge
                    variant={
                      q.priority === "high"
                        ? "missing"
                        : q.priority === "medium"
                          ? "unclear"
                          : "default"
                    }
                  >
                    {q.priority.charAt(0).toUpperCase() + q.priority.slice(1)}{" "}
                    Priority
                  </Badge>
                  <span className="text-xs font-medium text-[#1E293B]">
                    {q.relatedRequirement}
                  </span>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleCopyOne(q)}
                >
                  {copiedId === q.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </Button>
              </div>

              <p className="text-sm font-medium text-[#1E293B]">{q.question}</p>
              <p className="text-xs text-[#64748B]">{q.reason}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
