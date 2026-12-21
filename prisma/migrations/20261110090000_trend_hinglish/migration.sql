-- Content Ideas in English and Hinglish (flag hinglishIdeas): the trend matcher stores the name,
-- description and ideas of a live trend in Roman-script Hindi next to the English ones.
-- Nullable and additive: existing rows and seeded trends stay English only.
ALTER TABLE "Trend" ADD COLUMN "hinglish" JSONB;
