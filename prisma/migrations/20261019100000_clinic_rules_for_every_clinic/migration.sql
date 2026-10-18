-- Every clinic type now starts with the NMC-based advertising rules (complianceDefaults); earlier
-- only skin and general-physician clinics did. Bring existing dental and other clinics in line.
-- Only the ruleset changes: the owner's AI-mark and doctor-footer switches are left as they are.
UPDATE "Workspace"
SET "details" = jsonb_set("details", '{compliance}', COALESCE("details"->'compliance', '{}'::jsonb) || '{"ruleset": "nmc-india"}'::jsonb)
WHERE "industry" LIKE 'healthcare-%'
  AND COALESCE("details"->'compliance'->>'ruleset', 'none') = 'none';
