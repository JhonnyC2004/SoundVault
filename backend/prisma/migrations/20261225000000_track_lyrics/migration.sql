-- CreateEnum
CREATE TYPE "LyricsFormat" AS ENUM ('PLAIN', 'LRC', 'TTML');

-- CreateEnum
CREATE TYPE "LyricsSource" AS ENUM ('MANUAL', 'UPLOAD', 'LRCLIB', 'COMMUNITY');

-- CreateTable
CREATE TABLE "TrackLyrics" (
    "id" UUID NOT NULL,
    "trackId" UUID NOT NULL,
    "format" "LyricsFormat" NOT NULL DEFAULT 'PLAIN',
    "content" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'es',
    "source" "LyricsSource" NOT NULL DEFAULT 'MANUAL',
    "syncOffsetMs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrackLyrics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrackLyrics_trackId_key" ON "TrackLyrics"("trackId");

-- CreateIndex
CREATE INDEX "TrackLyrics_source_idx" ON "TrackLyrics"("source");

-- AddForeignKey
ALTER TABLE "TrackLyrics" ADD CONSTRAINT "TrackLyrics_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;
