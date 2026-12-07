import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  HelpCircle,
  MessageSquareMore,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  return (
    <div className="bg-white">
      {/* Hero */}
      <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-5 lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              Evidence-First Requirement Analysis
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-[#1E293B] sm:text-4xl">
              Turn unstructured client requests into verified project briefs.
            </h1>
            <p className="text-base leading-relaxed text-[#64748B]">
              Paste a client email or message. BriefReady separates explicitly
              confirmed requirements from ambiguous phrases and missing
              decisions, verifies every quotation against the source text, and
              produces an editable brief, clarification questions, and
              deliverables checklist.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/dashboard/new">
                <Button variant="primary" size="lg">
                  Analyze Client Request
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/dashboard">
                <Button variant="outline" size="lg">
                  Open Dashboard
                </Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <Image
              src="/images/hero-workflow.svg"
              alt="Client message transformed into Confirmed, Unclear, and Missing requirements, a structured project brief, and a deliverables checklist"
              width={560}
              height={390}
              priority
              unoptimized
              className="w-full h-auto rounded-2xl"
            />
          </div>
        </div>
      </section>

      {/* Classification Overview */}
      <section className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-8">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#1E293B]">
              Three-Tier Classification
            </h2>
            <p className="text-sm text-[#64748B]">
              Unverified quotations are downgraded automatically so assumptions
              do not enter confirmed scope.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-2">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                <CheckCircle2 className="h-4 w-4" />
                Confirmed
              </div>
              <p className="text-sm text-[#64748B]">
                Explicitly stated by the client and linked to a verbatim source
                quotation.
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-2">
              <div className="flex items-center gap-2 text-amber-700 font-semibold text-sm">
                <AlertTriangle className="h-4 w-4" />
                Unclear
              </div>
              <p className="text-sm text-[#64748B]">
                Mentioned in the request with ambiguous terms that need client
                clarification.
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-2">
              <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
                <HelpCircle className="h-4 w-4" />
                Missing
              </div>
              <p className="text-sm text-[#64748B]">
                Omitted decisions such as launch dates, budget, or acceptance
                criteria, marked with null evidence.
              </p>
            </div>
          </div>

          <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4">
              <ShieldCheck className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-[#1E293B]">
                  Quote Verification
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Checks every quote against the original request text.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4">
              <MessageSquareMore className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-[#1E293B]">
                  Client Questions
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Prioritized list covering only unclear and missing items.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4">
              <FileText className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-[#1E293B]">
                  Editable Brief
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Marks unconfirmed fields &ldquo;To be confirmed&rdquo;.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4">
              <ClipboardCheck className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-[#1E293B]">
                  Deliverables Checklist
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Built from confirmed deliverables with live progress.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
