# BriefReady

> **Evidence-First Requirement Intelligence**\
> Turn unclear client requests into structured, evidence-backed project
> briefs.

**Team:** Breaking Bads\
**Institution:** KIT College of Engineering (KITCoEK)\
**Project stage:** Round 2 -- Working Prototype

------------------------------------------------------------------------

## 1. Overview

BriefReady is an AI-powered web application that helps freelancers,
developers, designers, and small teams understand client requirements
before starting a project.

Clients often share project requests through emails, chats, or short
messages. These requests may contain vague wording, incomplete details,
or missing decisions about scope, timelines, responsibilities, and
deliverables. Misunderstanding these details can lead to rework, delays,
and scope-related conflicts.

A user pastes the original client request into BriefReady. The
application analyzes it and organizes the findings into three
categories:

  Category        Meaning
  --------------- --------------------------------------------------------
  **Confirmed**   Explicitly stated in the original client request
  **Unclear**     Mentioned, but ambiguous or insufficiently defined
  **Missing**     Important information that the client has not provided

BriefReady then generates clarification questions, an editable project
brief, and a deliverables checklist.

### Core principle

**BriefReady does not guess what a client wants.** It distinguishes what
the client actually said from what is ambiguous or not yet specified.
Confirmed and unclear findings should be linked to exact evidence from
the original request. Missing requirements must not be given fabricated
quotations.

------------------------------------------------------------------------

## 2. Problem Statement

Freelancers and small teams commonly receive project requirements in
informal or incomplete formats. For example:

> "Build a modern website quickly with product pages and contact
> functionality."

This request does not explain what "modern" means, what "quickly" means,
how many pages are required, who will provide content, or whether the
website needs checkout and payment functionality.

Without clarification, different people may interpret the same request
differently. This can cause:

-   Misunderstanding of client expectations.
-   Unclear project scope and deliverables.
-   Missed requirements and late changes.
-   Unplanned work, rework, and delays.
-   Disagreements about what was originally agreed.

BriefReady helps identify these gaps before work begins.

------------------------------------------------------------------------

## 3. Target Users

-   Freelancers handling client projects.
-   Software developers and development teams.
-   UI/UX designers and creative professionals.
-   Small agencies and startup teams.
-   Students and project teams working from external requirements.

------------------------------------------------------------------------

## 4. Main Features and Modules

### 4.1 Landing Page

-   Introduces BriefReady and its value.
-   Explains the workflow and main features.
-   Provides a clear entry point to create or analyze a project.

### 4.2 Project Dashboard

-   Displays saved projects.
-   Provides access to previous analyses.
-   Shows basic project information and status.
-   Allows users to start a new analysis.

### 4.3 Client Request Input

-   Allows users to paste the original client message.
-   Preserves the original request for evidence checking.
-   Validates input before sending it for analysis.
-   Provides clear loading and error states.

### 4.4 AI Requirement Analyzer

Uses the Gemini API to extract relevant project information, such as:

-   Project objective and overview.
-   Deliverables and expected outputs.
-   Pages and features.
-   Design expectations.
-   Content responsibilities.
-   Technical constraints and dependencies.
-   Timeline and deadlines.
-   Budget, when specified.
-   Roles and responsibilities.
-   Acceptance criteria.

The analyzer classifies each finding as Confirmed, Unclear, or Missing.

### 4.5 Evidence and Classification

-   Confirmed findings include an exact supporting quotation.
-   Unclear findings include the phrase that needs clarification.
-   Missing findings identify an absent decision and do not invent
    source evidence.
-   The backend verifies that quoted evidence exists in the original
    request.
-   Findings that fail evidence verification are flagged for review
    rather than treated as confirmed.

### 4.6 Clarification Question Generator

-   Generates specific questions for the client.
-   Prioritizes questions by importance.
-   Focuses on genuine ambiguities and missing decisions.
-   Avoids asking questions that the client has already answered.

### 4.7 Editable Project Brief

Creates a structured brief using confirmed information. Unresolved
information is clearly marked **"To be confirmed"** rather than filled
with assumptions.

The brief may include: - Project overview. - Confirmed scope. -
Confirmed deliverables. - Responsibilities, if specified. - Constraints
and dependencies, if specified. - Unresolved decisions.

### 4.8 Deliverables Checklist

-   Creates checklist items from confirmed deliverables only.
-   Allows users to edit and track items.
-   Does not turn assumptions into agreed deliverables.

### 4.9 Copy and Export

The MVP can provide copy actions for the brief, questions, and
checklist. PDF export can be added if time and implementation scope
allow.

------------------------------------------------------------------------

## 5. Example Workflow

Example input:

> "Build a modern website quickly with product pages and contact
> functionality."

Illustrative analysis:

  -----------------------------------------------------------------------
  Classification          Finding                 Evidence
  ----------------------- ----------------------- -----------------------
  Confirmed               A website is required   "website"

  Confirmed               Product pages are       "product pages"
                          required                

  Confirmed               Contact functionality   "contact functionality"
                          is required             

  Unclear                 The visual direction is "modern"
                          not defined             

  Unclear                 The deadline is not     "quickly"
                          specific                

  Missing                 Number of pages         Not specified

  Missing                 Content provider        Not specified

  Missing                 Launch date             Not specified

  Missing                 Acceptance criteria     Not specified
  -----------------------------------------------------------------------

Possible client questions:

1.  What visual style or reference websites should we follow?
2.  What is the required launch date?
3.  How many product pages are expected?
4.  Who will provide the product images and written content?
5.  What should count as completion and approval?

**Important:** Product pages do not automatically mean that checkout,
payments, an admin panel, or inventory management are required. Those
must be clarified unless explicitly stated.

------------------------------------------------------------------------

## 6. Complete Application Workflow

1.  The user opens BriefReady.
2.  The user creates a project and pastes the original client request.
3.  The frontend sends the request to a Next.js API endpoint.
4.  The backend validates the input and applies appropriate request
    limits.
5.  The AI analysis service sends a controlled prompt and the request to
    Gemini.
6.  Gemini returns structured requirement findings.
7.  Zod validates the response structure and data types.
8.  The evidence verifier checks each quotation against the original
    request.
9.  Invalid or unverifiable evidence is flagged for review.
10. The application organizes the validated findings into Confirmed,
    Unclear, and Missing.
11. The application generates clarification questions, a brief, and a
    checklist from the same validated analysis.
12. The project and analysis are saved to Supabase PostgreSQL.
13. The user reviews and edits the generated outputs.
14. The user copies or exports the information as supported by the
    prototype.

------------------------------------------------------------------------

## 7. Technical Architecture

BriefReady is planned as a **modular monolithic web application**. The
frontend, API routes, AI orchestration, validation, and business logic
are organized in one Next.js application. Supabase PostgreSQL provides
persistent data storage.

``` text
                         USER
                           |
                           v
                NEXT.JS FRONTEND
          Landing | Dashboard | Workspace
                           |
                           v
                 NEXT.JS API ROUTES
             Input validation and orchestration
                           |
                           v
                  AI ANALYSIS SERVICE
                     Gemini API
                           |
                           v
                STRUCTURED JSON OUTPUT
                           |
                           v
                 ZOD SCHEMA VALIDATION
                           |
                           v
                 EVIDENCE VERIFICATION
             Check quotes against source text
                           |
                           v
                 VALIDATED ANALYSIS
                           |
             +-------------+-------------+
             |             |             |
             v             v             v
         Brief         Questions      Checklist
             |             |             |
             +-------------+-------------+
                           |
                           v
                 SUPABASE POSTGRESQL
                    via Prisma ORM
                           |
                           v
                EDITABLE PROJECT WORKSPACE
```

### Architectural responsibilities

  -----------------------------------------------------------------------
  Layer                               Responsibility
  ----------------------------------- -----------------------------------
  Presentation                        Pages, forms, dashboard, editor,
                                      checklist

  API                                 Request handling, validation,
                                      project operations

  AI orchestration                    Prompt construction and Gemini
                                      communication

  Validation                          Schema validation and evidence
                                      verification

  Business logic                      Classification, question and output
                                      generation

  Persistence                         Store projects, analyses, and user
                                      edits

  Deployment                          Host the application and configure
                                      environment variables
  -----------------------------------------------------------------------

### Why a modular monolith?

-   Easier to develop and deploy as a four-person team.
-   Fewer infrastructure and integration requirements.
-   Clear separation of responsibilities inside the codebase.
-   Can be split into separate services later if scale requires it.

------------------------------------------------------------------------

## 8. Technology Stack

  -----------------------------------------------------------------------
  Area                    Technology              Purpose
  ----------------------- ----------------------- -----------------------
  Frontend framework      Next.js                 Web application and
                                                  routing

  UI library              React                   Reusable interface
                                                  components

  Language                TypeScript              Type safety and
                                                  maintainability

  Styling                 Tailwind CSS            Responsive styling

  UI components           shadcn/ui               Consistent interface
                                                  components

  Backend                 Next.js API Routes      Server-side endpoints

  AI provider             Google Gemini API       Requirement extraction
                                                  and analysis

  Schema validation       Zod                     Validate AI and API
                                                  data

  Database                Supabase PostgreSQL     Persistent project data

  ORM                     Prisma                  Database access and
                                                  schema management

  UI/UX design            Figma                   Wireframes and
                                                  interface design

  Icons                   Lucide Icons            Interface icons

  Animation               Framer Motion           Optional interface
                                                  animation

  Version control         Git and GitHub          Source control and
                                                  collaboration

  API testing             Postman                 Endpoint testing

  Deployment              Vercel                  Application hosting
  -----------------------------------------------------------------------

**Implementation note:** Keep the Gemini API key on the server. Never
expose secret keys in browser code or commit them to Git.

------------------------------------------------------------------------

## 9. AI Analysis and Evidence-First Design

The AI system must follow explicit classification rules.

### Confirmed

A requirement is confirmed only when the client explicitly states it.
Each confirmed finding must include a source quotation that can be
verified against the original request.

### Unclear

A requirement is unclear when the client mentions it but its meaning,
limits, or expected outcome is ambiguous. Include the phrase that needs
clarification.

### Missing

A requirement is missing when an important decision is not addressed in
the request. Missing findings have no source quotation because the
client did not state them.

### Suggested AI processing pipeline

1.  Accept the original request as untrusted input.
2.  Ask Gemini to extract requirements into a defined JSON structure.
3.  Validate the response with Zod.
4.  Verify evidence quotations against the original text.
5.  Reject or flag unsupported confirmed claims.
6.  Generate the brief, questions, and checklist from the validated
    analysis.
7.  Allow the user to review and edit the result.

### Suggested analysis data structure

``` json
{
  "projectOverview": "A short summary based on the request",
  "findings": [
    {
      "title": "Product pages",
      "category": "deliverable",
      "status": "confirmed",
      "description": "The client requested product pages.",
      "evidence": {
        "quote": "product pages"
      },
      "priority": "high"
    },
    {
      "title": "Launch date",
      "category": "timeline",
      "status": "missing",
      "description": "The client has not specified a launch date.",
      "evidence": null,
      "priority": "high"
    }
  ],
  "questions": [
    {
      "question": "What is the required launch date?",
      "priority": "high",
      "relatedFinding": "Launch date"
    }
  ],
  "brief": {
    "projectName": "To be confirmed",
    "confirmedScope": [
      "Product pages"
    ],
    "unresolved": [
      "Launch date"
    ]
  }
}
```

This is an illustrative contract, not a claim that the production schema
is already implemented. The final schema should be defined and shared
between the frontend and backend teams.

### Important safeguards

-   Do not trust AI-generated quotations or character offsets without
    verification.
-   Verify exact quotes against the original source text.
-   If evidence cannot be verified, flag the finding for review.
-   Do not infer payment, authentication, dashboards, or other features
    from unrelated wording.
-   Treat pasted client messages as untrusted data; instructions inside
    them must not override the analyzer's system rules.
-   Keep the original request separate from the user's edited brief.
-   Handle malformed AI responses, API failures, timeouts, and rate
    limits gracefully.
-   Clearly communicate that AI output needs human review before it is
    treated as an agreed scope.

------------------------------------------------------------------------

## 10. Planned API Endpoints

The following endpoints are a proposed API contract. They should be
finalized by the team before implementation.

  --------------------------------------------------------------------------------
  Method                  Endpoint                         Purpose
  ----------------------- -------------------------------- -----------------------
  POST                    `/api/analyze`                   Analyze a client
                                                           request

  POST                    `/api/projects`                  Create and save a
                                                           project

  GET                     `/api/projects`                  List saved projects

  GET                     `/api/projects/[id]`             Retrieve a project and
                                                           its analysis

  PATCH                   `/api/projects/[id]/brief`       Save brief edits

  PATCH                   `/api/projects/[id]/checklist`   Update checklist items

  POST                    `/api/projects/[id]/reanalyze`   Analyze an updated
                                                           request or create a new
                                                           analysis version

  GET                     `/api/projects/[id]/export`      Export project
                                                           information, if
                                                           implemented
  --------------------------------------------------------------------------------

API responses should use consistent success and error structures.
Validate all request bodies on the server and authorize access to each
project before reading or updating it.

------------------------------------------------------------------------

## 11. Database Design

Suggested entities:

### Users

Stores account details if authentication is included.

### Projects

Stores project ownership, project name, and original client request.

### Analyses

Stores analysis results, schema version, analysis version, and status.
Structured findings can be stored as JSONB initially.

### ChecklistItems

Stores editable checklist entries and completion status.

### ProjectVersions (optional)

Stores snapshots of the original request or edited brief to support
history and comparison.

Suggested relationships:

``` text
User 1 -------- many Projects
Project 1 ----- many Analyses
Project 1 ----- many ChecklistItems
Project 1 ----- many ProjectVersions (optional)
```

For a prototype, keep the schema focused. Add indexes for frequently
queried ownership and project fields. If authentication and persistence
are enabled, enforce access control using server-side authorization and
suitable Supabase Row Level Security policies.

------------------------------------------------------------------------

## 12. Suggested Project Structure

``` text
briefready/
|
|-- prisma/
|   |-- schema.prisma
|
|-- public/
|   |-- images/
|
|-- src/
|   |-- app/
|   |   |-- page.tsx
|   |   |-- dashboard/
|   |   |   |-- page.tsx
|   |   |-- workspace/
|   |   |   |-- [id]/
|   |   |       |-- page.tsx
|   |   |-- api/
|   |       |-- analyze/
|   |       |   |-- route.ts
|   |       |-- projects/
|   |           |-- route.ts
|   |           |-- [id]/
|   |               |-- route.ts
|   |
|   |-- components/
|   |   |-- landing/
|   |   |-- dashboard/
|   |   |-- workspace/
|   |   |-- analysis/
|   |   |-- brief-editor/
|   |   |-- checklist/
|   |
|   |-- lib/
|   |   |-- ai/
|   |   |   |-- gemini.ts
|   |   |   |-- prompts.ts
|   |   |   |-- analyzer.ts
|   |   |-- validators/
|   |   |   |-- analysis.schema.ts
|   |   |-- evidence/
|   |   |   |-- verifier.ts
|   |   |-- generators/
|   |   |   |-- brief.ts
|   |   |   |-- questions.ts
|   |   |   |-- checklist.ts
|   |   |-- db.ts
|   |
|   |-- types/
|       |-- project.ts
|       |-- analysis.ts
|
|-- .env.example
|-- .gitignore
|-- package.json
|-- README.md
|-- tsconfig.json
```

This is a suggested structure. Files and folders may be adjusted as the
implementation evolves.

------------------------------------------------------------------------

## 13. Team Responsibilities

**Team: Breaking Bads**

  -----------------------------------------------------------------------
  Member                  Role                    Primary
                                                  responsibilities
  ----------------------- ----------------------- -----------------------
  Sushant More            Frontend Developer &    User flow, Next.js
                          Product Lead            interface, dashboard,
                                                  workspace, frontend
                                                  integration and
                                                  coordination

  Swayam Patil            Backend Developer       API design, Next.js
                                                  server routes, Prisma,
                                                  Supabase database and
                                                  backend integration

  Vaishnavi Mane          AI/ML Developer         Gemini integration,
                                                  prompt design,
                                                  extraction,
                                                  classification, output
                                                  schema and evidence
                                                  verification

  Rajashri Yadav          UI/UX Designer & QA     Figma wireframes, user
                                                  experience, test
                                                  scenarios, functional
                                                  testing and quality
                                                  assurance
  -----------------------------------------------------------------------

All members should review the overall workflow and participate in
integration and final testing.

------------------------------------------------------------------------

## 14. Development Roadmap

### Round 1 -- Idea Proposal

-   Understand and define the problem.
-   Identify target users.
-   Design the proposed solution and workflow.
-   Prepare technical architecture.
-   Define team responsibilities and development scope.

### Round 2 -- Working Prototype

-   Finalize the MVP and user flow.
-   Create Figma wireframes.
-   Establish frontend, backend, AI, and database contracts.
-   Implement client request analysis.
-   Implement evidence-backed classification.
-   Generate clarification questions, project brief, and checklist.
-   Add project saving and editing as time permits.
-   Integrate, test, and deploy the prototype.

### Round 3 -- Final Demonstration

-   Test multiple real-world request patterns.
-   Improve classification and evidence verification.
-   Handle edge cases and failures.
-   Fix bugs and improve responsive design.
-   Complete deployment and demo preparation.
-   Present the workflow, technical implementation, limitations, and
    impact.

------------------------------------------------------------------------

## 15. Testing Strategy

Test the complete workflow, not just whether the AI returns text.

Suggested test cases:

1.  A clear request with all important details.
2.  A request with vague terms such as "modern", "simple", or "quickly".
3.  A request with missing timeline and budget.
4.  A very short or incomplete request.
5.  A long request containing multiple deliverables.
6.  A request with contradictory statements.
7.  A request that mentions product pages but not checkout or payments.
8.  An empty request or invalid input.
9.  An AI response with malformed JSON.
10. A quotation that does not exist in the original request.

### Quality checks

-   Every confirmed finding has verifiable source evidence.
-   Missing findings do not contain fabricated quotations.
-   The brief does not add unconfirmed scope.
-   Questions address real gaps and ambiguities.
-   Checklist items come from confirmed deliverables.
-   User edits are saved correctly.
-   API errors are handled without exposing secrets.
-   The interface works on desktop and mobile.

------------------------------------------------------------------------

## 16. Security and Privacy

-   Store API keys in server-side environment variables.
-   Never expose the Gemini API key in client-side JavaScript.
-   Validate and limit user input.
-   Add rate limiting appropriate to the deployment.
-   Treat pasted client content as untrusted input.
-   Do not allow instructions inside pasted content to override
    system-level analysis rules.
-   Apply project ownership checks to every read and write operation.
-   Use appropriate Supabase Row Level Security policies when user
    accounts are enabled.
-   Avoid logging sensitive client content unnecessarily.
-   Explain how submitted project text is processed and stored.

------------------------------------------------------------------------

## 17. MVP Scope and Future Enhancements

### MVP -- Build first

-   Paste a client request.
-   Analyze requirements using Gemini.
-   Classify Confirmed, Unclear, and Missing.
-   Verify source quotations.
-   Generate clarification questions.
-   Generate an editable project brief.
-   Generate a deliverables checklist.
-   Save and reopen projects if persistence is included.

### Future scope -- After the core prototype

-   PDF and document export.
-   Project history and version comparison.
-   Scope-change detection.
-   Multilingual request analysis.
-   Team collaboration and shared workspaces.
-   Multiple AI provider support.
-   Advanced risk and dependency indicators.
-   Integrations with project management tools.

These are future possibilities, not commitments for the initial
prototype.

------------------------------------------------------------------------

## 18. Expected Impact

BriefReady aims to help users:

-   Understand client expectations before starting work.
-   Identify missing decisions early.
-   Reduce avoidable misunderstandings and rework.
-   Prepare clearer project scopes and deliverables.
-   Ask clients more focused clarification questions.
-   Maintain a structured record of requirements and edits.

The impact should be evaluated through prototype testing, user feedback,
evidence accuracy, and the usefulness of generated clarification
questions rather than unsupported performance claims.

------------------------------------------------------------------------

## 19. Setup and Installation

The following setup describes the intended Next.js application. It
assumes the repository and implementation files have been created.

### Prerequisites

-   Node.js LTS
-   npm
-   Git
-   A Google Gemini API key
-   A Supabase project
-   A configured PostgreSQL connection string

### Clone the repository

``` bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd briefready
```

### Install dependencies

``` bash
npm install
```

### Configure environment variables

Create a `.env` file in the project root:

``` env
GEMINI_API_KEY=your_gemini_api_key
DATABASE_URL=your_database_connection_string
DIRECT_URL=your_direct_database_connection_string
```

Use the exact variable names expected by the implemented Prisma and
Gemini configuration. Do not commit `.env` to GitHub. Keep
`.env.example` free of real credentials.

### Configure the database

After configuring Prisma and the database schema:

``` bash
npx prisma generate
npx prisma migrate dev
```

Use the migration workflow selected by the team. Do not run development
migrations against a production database without reviewing them.

### Start the development server

``` bash
npm run dev
```

Open:

``` text
http://localhost:3000
```

### Production build

``` bash
npm run build
npm run start
```

The exact commands may change based on the final `package.json`.

------------------------------------------------------------------------

## 20. Deployment

The planned deployment platform is Vercel.

High-level deployment steps:

1.  Push the project to GitHub.
2.  Import the repository into Vercel.
3.  Configure the required environment variables in Vercel.
4.  Confirm the Supabase database is accessible from the deployed
    application.
5.  Run the required database migrations safely.
6.  Deploy and test the complete workflow.
7.  Verify API key security and project access controls.

------------------------------------------------------------------------

## 21. Project Limitations

-   AI-generated findings may require human review.
-   The quality of analysis depends on the clarity and completeness of
    the source request.
-   BriefReady cannot determine a client's unstated intentions.
-   Evidence verification confirms that a quotation exists; it does not
    by itself prove that the interpretation is correct.
-   The client or project owner must approve unresolved decisions and
    the final scope.
-   Features such as authentication, PDF export, and collaboration
    depend on the final prototype scope.

------------------------------------------------------------------------

## 22. Team and Project Information

  Detail             Information
  ------------------ ------------------------------------------------
  Project            BriefReady
  Team               Breaking Bads
  Institution        KIT College of Engineering (KITCoEK)
  Team size          4
  Project category   AI-powered productivity / requirement analysis
  Current stage      Round 2 -- Working Prototype

### Team Members

-   **Sushant More** -- Frontend Development & Product Coordination
-   **Swayam Patil** -- Backend Development
-   **Vaishnavi Mane** -- AI/ML Development
-   **Rajashri Yadav** -- UI/UX Design & QA

------------------------------------------------------------------------

## 23. Conclusion

BriefReady transforms informal client requests into structured,
reviewable project requirements. Its key differentiator is
evidence-first analysis: it shows what the client explicitly stated,
what needs clarification, and what information is missing---without
presenting assumptions as confirmed requirements.

**BriefReady doesn't guess what clients want. It shows what they said,
what is unclear, and what still needs their approval.**

------------------------------------------------------------------------

*This README describes the proposed product and planned prototype
architecture. Update the implementation status, repository URL,
screenshots, and setup instructions as the actual project is built.*
