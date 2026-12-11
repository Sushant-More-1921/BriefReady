# BriefReady

**Evidence-First Requirement Intelligence** — Convert unstructured client requests into verified project briefs, clarification questions, deliverable checklists, client approval workflows, versioned scope comparisons, and multilingual intelligence.

## Tech Stack

<p align="left">
  <img src="https://skillicons.dev/icons?i=nextjs,react,ts,tailwind,prisma,postgres,supabase,vercel" alt="Tech Stack Icons" />
</p>

- **Framework & Runtime:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, Lucide Icons, `clsx`, `tailwind-merge`, `class-variance-authority`
- **AI Orchestration (Server-Side):** Groq (`openai/gpt-oss-120b` primary, `qwen/qwen3.8-27b` fallback) with automatic server-side fallback to Google Gemini (`gemini-3.5-flash-lite`, `@google/genai`)
- **Database & Resilience:** Supabase PostgreSQL with Row-Level Security (RLS), Prisma 7 (`@prisma/adapter-pg`, `pg`), connection pooling with automatic transient-error retry (`withDbRetry`), and client-side `sessionStorage` + in-memory page caching with hover prefetching
- **Authentication & Email Backup:** Supabase Auth (`@supabase/supabase-js` — Email/Password & Google OAuth 2.0 PKCE), Resend Custom SMTP (`smtp.resend.com`) for verification/reset email delivery (`supabase/templates/`), HMAC-signed `HttpOnly` session cookies, rate limiting, and per-user ownership isolation
- **Validation & Linting:** Zod v4, ESLint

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

### Authentication, Resend Email Backup, Google Sign-In & Migration
- **Supabase Auth (Single Authority):** Email/password registration, email verification, resend verification, sign-in, password recovery (`/auth/callback`), in-app password updates, and profile management backed by `HttpOnly` session cookies and PostgreSQL RLS.
- **Resend Email Delivery Integration:** Uses Resend via Supabase Custom SMTP with responsive BriefReady-branded HTML templates (`supabase/templates/`) for signup verification, password reset, and email change confirmation, paired with categorized error handling for rate limits and delivery failures.
- **Google Sign-In (`Continue with Google`):** PKCE OAuth flow via Google Cloud Console and Supabase Auth with open-redirect guards, strict `supabaseUserId` identity matching, and OAuth cancellation/failure recovery.
- **Try BriefReady (Guest Mode) & Migration:** Unauthenticated `localStorage` access remains available at all times (even during auth/email outages), with idempotent migration of local projects after Email/Password or Google sign-in.

## Project Structure

```text
src/
├── app/                 # Next.js App Router pages, /share/[token], and API routes
├── components/          # UI modules (analysis, auth, brief-editor, checklist,
│                        # collaboration, dashboard, intelligence, versions, workspace)
├── lib/
│   ├── ai/              # Groq & Gemini clients, provider fallback, analyzer, prompts
│   ├── auth/            # Supabase Auth clients, error classifier, user sync & migration
│   ├── cache/           # Client workspace and session cache for fast transitions
│   ├── collaboration/   # Share links, client responses, approvals, decision history
│   ├── evidence/        # Verbatim evidence verification engine
│   ├── generators/      # Brief, checklist, and question generators
│   ├── guest/           # LocalStorage guest-mode persistence
│   ├── intelligence/    # Language detection, conflicts, risks, Definition of Done
│   ├── projects/        # Database repository layer and TXT/MD exporters
│   ├── security/        # Session cookies, rate limiting, API error mapping
│   ├── validators/      # Zod schemas
│   ├── versions/        # Request/brief versioning, comparison, scope detection
│   └── use-delayed-skeleton.ts  # 150ms delayed loading skeleton hook
supabase/
└── templates/           # BriefReady HTML templates for Resend/Supabase SMTP emails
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

# Supabase Auth (Email/Password + Google OAuth)
NEXT_PUBLIC_SUPABASE_URL="https://your-project-ref.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="your_supabase_publishable_or_anon_key"
```

### Supabase Auth, Resend SMTP & Google OAuth Setup
- **Resend SMTP:** Configure Resend (`smtp.resend.com`, port `465`, user `resend`, password `<RESEND_API_KEY>`) under **Supabase → Authentication → Emails → Custom SMTP** and paste the HTML templates from `supabase/templates/`.
- **Google OAuth:** Create a Web OAuth client in Google Cloud Console with callback `https://<project-ref>.supabase.co/auth/v1/callback`, enable Google under **Supabase → Authentication → Providers**, and add `http://localhost:3000/auth/callback` plus your production `/auth/callback` URL to **Redirect URLs**.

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
npx tsc --noEmit    # TypeScript check
npm run lint        # ESLint check
npm run build       # Production build
```
