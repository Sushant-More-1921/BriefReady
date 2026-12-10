# BriefReady

**Evidence-First Requirement Intelligence** — Convert unstructured client requests into verified project briefs, clarification questions, deliverable checklists, client approval workflows, versioned scope comparisons, and multilingual intelligence.

## Tech Stack

<p align="left">
  <img src="https://skillicons.dev/icons?i=nextjs,react,ts,tailwind,prisma,postgres,supabase,vitest,vercel" alt="Tech Stack Icons" />
</p>

- **Framework & Runtime:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, Lucide Icons, `clsx`, `tailwind-merge`, `class-variance-authority`
- **AI Orchestration (Server-Side):** Groq (`openai/gpt-oss-120b` primary, `qwen/qwen3.8-27b` fallback) with automatic server-side fallback to Google Gemini (`gemini-3.5-flash-lite`, `@google/genai`)
- **Database & ORM:** Supabase PostgreSQL with Row-Level Security (RLS), Prisma 7 (`@prisma/adapter-pg`, `pg`)
- **Authentication & Security:** Supabase Auth (`@supabase/supabase-js`) with built-in PostgreSQL password auth (`scrypt` + HMAC-signed `HttpOnly` session cookies), rate limiting, and per-user ownership isolation
- **Validation & Testing:** Zod v4, Vitest, ESLint

## Home Screen

![BriefReady Home Screen](public/images/Hero-section.png)

## Key Features

### Core Requirement Analysis
- **Requirement Classification:** Organizes extracted requirements into **Confirmed** (with verbatim source quotes), **Unclear** (ambiguous scope or timelines), and **Missing** (unaddressed project decisions).
- **Evidence Verification:** Server-side verifier validates every quoted string against the original client request and flags unverifiable claims.
- **Clarification Questions, Editable Brief & Deliverables Checklist:** Generates prioritized, non-redundant questions, an editable structured brief, a progress-tracked deliverables checklist, and structured **`.txt`** / **`.md`** exports.

### Client Collaboration & Approval Workflow
- **Secure Brief Sharing:** Generate cryptographically secure, expiring, and revocable client share links (`/share/[token]`).
- **Client Review & Approvals:** Clients can view the shared brief, submit answers to clarification questions, and explicitly **Approve** or **Reject** (with comments) individual requirements.
- **Decision History & Owner Dashboard:** Preserves immutable approval/rejection audit records (`DecisionRecord`) alongside collaboration metrics and recent client activity.

### Scope Change Detection & Version Comparison
- **Immutable Request & Brief Versioning:** Stores every client request update and regenerated brief with sequential version numbers and timestamps without overwriting history.
- **Automated Diffing & Scope Analysis:** Compares any two versions to classify **Added**, **Removed**, **Modified**, **Unchanged**, and **Needs Review** requirements with supporting source quotations and affected deliverables.

### Multilingual Analysis & Advanced Intelligence
- **Multilingual & Mixed-Language Support:** Automatic language detection and requirement extraction across **English**, **Hindi**, **Marathi**, and mixed-language inputs (Hinglish / Marathinglish) while preserving original-language source evidence.
- **Conflicting Requirement Detection:** Surfaces contradictory client statements with severity indicators, clarification prompts, and resolution tracking (`Detected`, `Under Review`, `Resolved`, `Unresolved`).
- **Project Risk Identification:** Flags potential scope, dependency, timeline, and integration risks with levels (`Low`, `Medium`, `High`), mitigations, and review statuses.
- **Definition of Done (DoD):** Generates editable, measurable completion criteria linked to confirmed requirements with live completion progress tracking.

### Authentication, Guest Mode & Migration
- **Try BriefReady (Guest Mode):** Immediate access without an account using `localStorage` persistence for projects, analyses, briefs, and checklists.
- **Authenticated Mode & Migration:** Email/password Sign Up, Sign In, Forgot Password, Profile management, and idempotent one-click migration of local Guest Mode projects into the authenticated user's private database workspace.

## Project Structure

```text
src/
├── app/                 # Next.js App Router pages, /share/[token], and API routes
├── components/          # UI modules (analysis, auth, brief-editor, checklist,
│                        # collaboration, dashboard, intelligence, versions, workspace)
├── lib/
│   ├── ai/              # Groq & Gemini clients, provider fallback, analyzer, prompts
│   ├── auth/            # Supabase Auth, scrypt password hashing, user sync & migration
│   ├── cache/           # Client workspace cache for fast tab transitions
│   ├── collaboration/   # Share links, client responses, approvals, decision history
│   ├── evidence/        # Verbatim evidence verification engine
│   ├── generators/      # Brief, checklist, and question generators
│   ├── guest/           # LocalStorage guest-mode persistence
│   ├── intelligence/    # Language detection, conflicts, risks, Definition of Done
│   ├── projects/        # Database repository layer and TXT/MD exporters
│   ├── security/        # Session cookies, rate limiting, API error mapping
│   ├── validators/      # Zod schemas
│   └── versions/        # Request/brief versioning, comparison, scope detection
└── __tests__/           # Vitest unit, integration, and API route tests
```

## Environment Configuration

Configure a single `.env` file in the project root:

```env
GROQ_API_KEY="your_groq_api_key"
GROQ_MODEL="openai/gpt-oss-120b"

GEMINI_API_KEY="your_gemini_api_key"
GEMINI_MODEL="gemini-3.5-flash-lite"

DATABASE_URL="your_postgres_pooler_url"
DIRECT_URL="your_postgres_direct_url"

SESSION_SECRET="your_session_secret"

# Optional: enables Supabase Auth (falls back to PostgreSQL password auth if omitted)
NEXT_PUBLIC_SUPABASE_URL="https://your-project-ref.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="your_supabase_anon_key"
```

## Getting Started

```bash
# Install dependencies
npm install

# Generate Prisma client and sync schema
npx prisma generate
npx prisma db push

# Run development server
npm run dev
```

## Verification

```bash
npm test            # Run Vitest suite
npx tsc --noEmit    # TypeScript check
npm run lint        # ESLint check
npm run build       # Production build
```
