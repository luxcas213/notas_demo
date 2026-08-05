-- CreateEnum
CREATE TYPE "PreviewOp" AS ENUM ('APPEND', 'REPLACE');

-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "previewFrom" INTEGER,
ADD COLUMN     "previewOp" "PreviewOp",
ADD COLUMN     "previewTo" INTEGER;
