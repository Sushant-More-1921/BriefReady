# BriefReady

**Evidence-First Requirement Intelligence** — Convert unstructured client requests into verified, structured project briefs, clarification questions, and deliverable checklists.

## Tech Stack

<p align="left">
  <img src="https://skillicons.dev/icons?i=nextjs,react,ts,tailwind,prisma,postgres,vitest,vercel" alt="Tech Stack Icons" />
</p>

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, Lucide Icons
- **AI Orchestration (Backend):** Groq (`openai/gpt-oss-120b` primary, `qwen/qwen3.8-27b` fallback) with automatic fallback to Google Gemini (`gemini-3.5-flash-lite`)
- **Database & ORM:** PostgreSQL (Supabase) with Prisma 7 (`@prisma/adapter-pg`)
- **Validation & Testing:** Zod, Vitest, ESLint

## Home Screen

![BriefReady Home Screen](public/images/home-screenshot.png)

## Key Features

- **Requirement Classification:** Organizes extracted requirements into **Confirmed** (with verbatim source quotes), **Unclear** (ambiguous scope/timelines), and **Missing** (unaddressed project decisions).
- **Evidence Verification:** Server-side verifier checks every quoted string against the original client request and flags unverifiable claims.
- **Clarification Questions:** Generates prioritized, non-redundant questions targeting only unclear or missing items.
- **Editable Project Brief & Checklist:** Produces a structured brief and a deliverables checklist derived strictly from confirmed requirements.
- **Project Workspace & Export:** Persistent project storage, re-analysis versioning, and brief/checklist export.

## Project Structure

```text
src/
├── app/                 # Next.js App Router pages and API route handlers
├── components/          # UI components (dashboard, analysis, brief editor, checklist)
├── lib/
│   ├── ai/              # Groq & Gemini clients, provider fallback, analyzer, prompts
│   ├── evidence/        # Verbatim evidence verification engine
│   ├── generators/      # Brief, checklist, and question generators
│   ├── projects/        # Database repository layer
│   ├── security/        # Session cookies, rate limiting, API error mapping
│   └── validators/      # Zod schemas
└── __tests__/           # Vitest unit and route tests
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
```

## Getting Started

```bash
# Install dependencies
npm install

# Generate Prisma client and push schema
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
