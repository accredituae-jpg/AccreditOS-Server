-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "taxMode" TEXT NOT NULL DEFAULT 'exclusive';
