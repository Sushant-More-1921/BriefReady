import type {
  FindingVerification,
  RawFinding,
  VerificationSummary,
  VerifiedFinding,
} from "@/types/analysis";

interface MatchResult {
  matched: boolean;
  matchType: "exact" | "normalized" | "not_found";
  matchedRange: { start: number; end: number } | null;
}

function normalizeCharForMatch(ch: string): string {
  if (ch === "\u2018" || ch === "\u2019") return "'";
  if (ch === "\u201C" || ch === "\u201D") return '"';
  if (ch === "\u2013" || ch === "\u2014") return "-";
  return ch;
}

function normalizeWithIndexMap(input: string): {
  normalized: string;
  indexMap: number[];
} {
  const chars: string[] = [];
  const indexMap: number[] = [];
  let inWhitespace = true;

  for (let i = 0; i < input.length; i += 1) {
    const ch = normalizeCharForMatch(input[i]);
    if (/\s/.test(ch)) {
      if (!inWhitespace) {
        chars.push(" ");
        indexMap.push(i);
        inWhitespace = true;
      }
    } else {
      chars.push(ch);
      indexMap.push(i);
      inWhitespace = false;
    }
  }

  if (chars.length > 0 && chars[chars.length - 1] === " ") {
    chars.pop();
    indexMap.pop();
  }

  return {
    normalized: chars.join(""),
    indexMap,
  };
}

function stripOuterQuotes(raw: string): string {
  let q = raw.trim();
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ["\u201C", "\u201D"],
    ["\u2018", "\u2019"],
  ];
  for (const [open, close] of pairs) {
    if (q.length >= 2 && q.startsWith(open) && q.endsWith(close)) {
      q = q.slice(open.length, q.length - close.length).trim();
    }
  }
  return q;
}

export function locateQuoteInSource(
  originalRequest: string,
  rawQuote: string
): MatchResult {
  const quote = stripOuterQuotes(rawQuote);
  if (!quote || !originalRequest) {
    return { matched: false, matchType: "not_found", matchedRange: null };
  }

  const exactIndex = originalRequest.indexOf(quote);
  if (exactIndex !== -1) {
    return {
      matched: true,
      matchType: "exact",
      matchedRange: {
        start: exactIndex,
        end: exactIndex + quote.length,
      },
    };
  }

  const lowerSource = originalRequest.toLowerCase();
  const lowerQuote = quote.toLowerCase();
  const ciIndex = lowerSource.indexOf(lowerQuote);
  if (ciIndex !== -1) {
    return {
      matched: true,
      matchType: "exact",
      matchedRange: {
        start: ciIndex,
        end: ciIndex + quote.length,
      },
    };
  }

  const normSource = normalizeWithIndexMap(originalRequest);
  const normQuote = normalizeWithIndexMap(quote).normalized;

  if (!normQuote) {
    return { matched: false, matchType: "not_found", matchedRange: null };
  }

  const lowerNormSource = normSource.normalized.toLowerCase();
  const normIndex = lowerNormSource.indexOf(normQuote.toLowerCase());

  if (normIndex !== -1) {
    const start = normSource.indexMap[normIndex] ?? 0;
    const endMapIdx = normIndex + normQuote.length - 1;
    const end = (normSource.indexMap[endMapIdx] ?? start) + 1;
    return {
      matched: true,
      matchType: "normalized",
      matchedRange: { start, end },
    };
  }

  // Handle LLM-abbreviated contiguous ellipsis quotes (e.g., "clause A ... clause B")
  if (/(\.\.\.|…)/.test(normQuote)) {
    const parts = normQuote
      .split(/\s*(?:\.\.\.|…)\s*/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 3);

    if (parts.length >= 2) {
      let searchFrom = 0;
      let firstNormIdx = -1;
      let lastEndNormIdx = -1;
      let allMatched = true;

      for (const part of parts) {
        const idx = lowerNormSource.indexOf(part.toLowerCase(), searchFrom);
        if (idx === -1) {
          allMatched = false;
          break;
        }
        if (firstNormIdx === -1) firstNormIdx = idx;
        lastEndNormIdx = idx + part.length - 1;
        searchFrom = idx + part.length;
      }

      if (allMatched && firstNormIdx !== -1 && lastEndNormIdx !== -1) {
        const start = normSource.indexMap[firstNormIdx] ?? 0;
        const end = (normSource.indexMap[lastEndNormIdx] ?? start) + 1;
        if (end - start <= 260) {
          return {
            matched: true,
            matchType: "normalized",
            matchedRange: { start, end },
          };
        }
      }
    }
  }

  return { matched: false, matchType: "not_found", matchedRange: null };
}

export function verifyFinding(
  finding: RawFinding,
  originalRequest: string
): VerifiedFinding {
  const originalStatus = finding.status;
  const quote = finding.evidence?.quote?.trim() ?? "";

  if (originalStatus === "missing") {
    const hadEvidence = finding.evidence !== null && quote.length > 0;
    const verification: FindingVerification = {
      status: hadEvidence ? "flagged" : "not_applicable",
      verified: !hadEvidence,
      originalStatus,
      reason: hadEvidence
        ? "Missing finding contained source evidence from AI; stripped to enforce evidence-first rules."
        : "Missing requirement correctly has null evidence.",
      matchType: "not_applicable",
      matchedRange: null,
    };

    return {
      ...finding,
      status: "missing",
      evidence: null,
      verification,
    };
  }

  if (!quote) {
    const downgradedStatus =
      originalStatus === "confirmed" ? "unclear" : originalStatus;
    const verification: FindingVerification = {
      status: "flagged",
      verified: false,
      originalStatus,
      reason:
        originalStatus === "confirmed"
          ? "Confirmed finding downgraded to Unclear: missing required supporting quotation."
          : "Unclear finding flagged for review: missing original phrase reference.",
      matchType: "missing_evidence",
      matchedRange: null,
    };

    return {
      ...finding,
      status: downgradedStatus,
      evidence: null,
      verification,
    };
  }

  const match = locateQuoteInSource(originalRequest, quote);

  if (!match.matched) {
    const downgradedStatus =
      originalStatus === "confirmed" ? "unclear" : originalStatus;
    const verification: FindingVerification = {
      status: "flagged",
      verified: false,
      originalStatus,
      reason:
        originalStatus === "confirmed"
          ? `Confirmed finding downgraded to Unclear: quoted text "${quote}" was not found in the original client request.`
          : `Unclear finding flagged for review: referenced phrase "${quote}" was not found in the original client request.`,
      matchType: "not_found",
      matchedRange: null,
    };

    return {
      ...finding,
      status: downgradedStatus,
      verification,
    };
  }

  const verbatimSlice =
    match.matchedRange !== null
      ? originalRequest.slice(match.matchedRange.start, match.matchedRange.end)
      : quote;

  const verification: FindingVerification = {
    status: "verified",
    verified: true,
    originalStatus,
    reason:
      match.matchType === "exact"
        ? "Quotation verified verbatim in original client request."
        : "Quotation verified after whitespace normalization in original client request.",
    matchType: match.matchType,
    matchedRange: match.matchedRange,
  };

  return {
    ...finding,
    evidence: {
      quote: verbatimSlice,
    },
    verification,
  };
}

export function verifyFindings(
  findings: RawFinding[],
  originalRequest: string
): {
  findings: VerifiedFinding[];
  summary: VerificationSummary;
} {
  const verifiedFindings = findings.map((finding) =>
    verifyFinding(finding, originalRequest)
  );

  let confirmedCount = 0;
  let unclearCount = 0;
  let missingCount = 0;
  let verifiedCount = 0;
  let flaggedCount = 0;
  let downgradedCount = 0;

  for (const f of verifiedFindings) {
    if (f.status === "confirmed") confirmedCount += 1;
    else if (f.status === "unclear") unclearCount += 1;
    else missingCount += 1;

    if (f.verification.status === "verified") verifiedCount += 1;
    else if (f.verification.status === "flagged") flaggedCount += 1;

    if (
      f.verification.originalStatus === "confirmed" &&
      f.status !== "confirmed"
    ) {
      downgradedCount += 1;
    }
  }

  return {
    findings: verifiedFindings,
    summary: {
      totalFindings: verifiedFindings.length,
      confirmedCount,
      unclearCount,
      missingCount,
      verifiedCount,
      flaggedCount,
      downgradedCount,
    },
  };
}
