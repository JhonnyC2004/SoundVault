import { z } from "zod";

export const LyricsFormatSchema = z.enum(["PLAIN", "LRC", "TTML"]);
export const LyricsSourceSchema = z.enum(["MANUAL", "UPLOAD", "LRCLIB", "COMMUNITY"]);

export type LyricsFormat = z.infer<typeof LyricsFormatSchema>;
export type LyricsSource = z.infer<typeof LyricsSourceSchema>;

export const TrackLyricsSchema = z.object({
  trackId: z.string().uuid(),
  format: LyricsFormatSchema,
  content: z.string(),
  language: z.string(),
  source: LyricsSourceSchema,
  syncOffsetMs: z.number().int(),
  updatedAt: z.string().datetime(),
}).strict();

export type TrackLyrics = z.infer<typeof TrackLyricsSchema>;

export const UpsertLyricsInputSchema = z.object({
  format: LyricsFormatSchema,
  content: z.string().trim().min(1).max(24_000),
  language: z.string().trim().min(2).max(12),
  syncOffsetMs: z.number().int().min(-10_000).max(10_000),
}).strict();

export type UpsertLyricsInput = z.infer<typeof UpsertLyricsInputSchema>;

export const TranslateLanguageSchema = z.enum(["es", "en", "pt", "fr", "it", "de", "ja"]);

export const TranslatedLyricsResponseSchema = z.object({
  trackId: z.string().uuid(),
  targetLang: TranslateLanguageSchema,
  lines: z.array(z.string()),
}).strict();

export type TranslateLanguage = z.infer<typeof TranslateLanguageSchema>;
export type TranslatedLyricsResponse = z.infer<typeof TranslatedLyricsResponseSchema>;
