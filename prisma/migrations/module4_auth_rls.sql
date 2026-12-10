-- Module 4: Supabase Row Level Security (RLS) Policies for BriefReady
-- Protects user-owned tables against unauthorized direct Supabase Data API (anon/authenticated) access
-- while server-side Prisma queries run under the database role with server-side ownership checks.

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Project" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Analysis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChecklistItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SharedBrief" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClientResponse" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RequirementApproval" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DecisionRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RequestVersion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BriefVersion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VersionComparison" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ScopeChange" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LanguageAnalysis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RequirementConflict" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProjectRisk" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DefinitionOfDone" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DoDItem" ENABLE ROW LEVEL SECURITY;

-- User profile isolation
DROP POLICY IF EXISTS "users_select_own" ON "User";
CREATE POLICY "users_select_own" ON "User"
  FOR SELECT TO authenticated
  USING ("supabaseUserId" = auth.uid()::text);

DROP POLICY IF EXISTS "users_update_own" ON "User";
CREATE POLICY "users_update_own" ON "User"
  FOR UPDATE TO authenticated
  USING ("supabaseUserId" = auth.uid()::text)
  WITH CHECK ("supabaseUserId" = auth.uid()::text);

-- Project isolation
DROP POLICY IF EXISTS "projects_owner_all" ON "Project";
CREATE POLICY "projects_owner_all" ON "Project"
  FOR ALL TO authenticated
  USING (
    "userId" IN (SELECT id FROM "User" WHERE "supabaseUserId" = auth.uid()::text)
  )
  WITH CHECK (
    "userId" IN (SELECT id FROM "User" WHERE "supabaseUserId" = auth.uid()::text)
  );

-- Project-scoped child tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'Analysis',
    'ChecklistItem',
    'SharedBrief',
    'ClientResponse',
    'RequirementApproval',
    'DecisionRecord',
    'RequestVersion',
    'BriefVersion',
    'VersionComparison',
    'ScopeChange',
    'LanguageAnalysis',
    'RequirementConflict',
    'ProjectRisk',
    'DefinitionOfDone',
    'DoDItem'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%I_owner_all" ON %I;', lower(tbl), tbl);
    EXECUTE format(
      'CREATE POLICY "%I_owner_all" ON %I FOR ALL TO authenticated USING ("projectId" IN (SELECT p.id FROM "Project" p JOIN "User" u ON p."userId" = u.id WHERE u."supabaseUserId" = auth.uid()::text)) WITH CHECK ("projectId" IN (SELECT p.id FROM "Project" p JOIN "User" u ON p."userId" = u.id WHERE u."supabaseUserId" = auth.uid()::text));',
      lower(tbl),
      tbl
    );
  END LOOP;
END $$;
