-- Row Level Security on Prisma's own bookkeeping table. It sits in the public schema, so PostgREST
-- exposes it to the anon/authenticated roles. RLS on and NO policy: only the server (Prisma connects
-- as the table owner, which bypasses RLS) can read it, never a browser client.
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
