-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "musicEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ttsVoice" TEXT NOT NULL DEFAULT '';
