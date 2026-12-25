import { z } from "zod";

export const LyricsFormatSchema = z.enum(["PLAIN", "LRC", "TTML"]);
export const LyricsSourceSchema = z.enum(["MANUAL", "UPLOAD", "LRCLIB", "COMMUNITY"]);

export const MAX_LYRICS_CONTENT_LENGTH = 24_000;
export const MAX_SYNC_OFFSET_MS = 10_000;

export const UpsertLyricsBodySchema = z.object({
  format: LyricsFormatSchema,
  content: z.string().trim().min(1).max(MAX_LYRICS_CONTENT_LENGTH),
  language: z.string().trim().min(2).max(12).default("es"),
  syncOffsetMs: z.number().int().min(-MAX_SYNC_OFFSET_MS).max(MAX_SYNC_OFFSET_MS).default(0),
}).strict();

export type UpsertLyricsBody = z.infer<typeof UpsertLyricsBodySchema>;

export const LyricsResponseSchema = z.object({
  trackId: z.string().uuid(),
  format: LyricsFormatSchema,
  content: z.string(),
  language: z.string(),
  source: LyricsSourceSchema,
  syncOffsetMs: z.number().int(),
  updatedAt: z.string().datetime(),
}).strict();

export type LyricsResponse = z.infer<typeof LyricsResponseSchema>;

export const TranslateLanguageSchema = z.enum(["es", "en", "pt", "fr", "it", "de", "ja"]);

export const TranslateLyricsQuerySchema = z.object({
  lang: TranslateLanguageSchema.default("es"),
}).strict();

export type TranslateLanguage = z.infer<typeof TranslateLanguageSchema>;
export type TranslateLyricsQuery = z.infer<typeof TranslateLyricsQuerySchema>;
