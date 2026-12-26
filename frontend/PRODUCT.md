# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary user: the creator listening daily to authorized music, open downloadable tracks, and local audio files without ads or subscriptions. Secondary audience: technical reviewers and developers evaluating SoundVault as an open-source full-stack portfolio project on GitHub.

## Product Purpose

SoundVault provides a personal, ad-free music sanctuary with real offline verification, collaborative playlists, synced lyrics, and studio-oriented playback controls — backed by production-grade full-stack architecture (React 19, TypeScript strict, Express 5, Prisma, PostgreSQL 17, Zod, HTTP Range streaming, Dexie/Cache API, and automated tests). Success means effortless daily listening across desktop, tablet, and mobile while showcasing clean, original software engineering.

## Positioning

Unlike third-party music apps that depend on unofficial scraping of commercial streaming services, SoundVault combines strictly authorized/open audio sources (self-uploaded catalog, CC0 demo tracks, client-side local files with ID3v2/LRC parsing, and open downloadable tracks from Audius when permitted by the artist) with full-stack multi-user ownership, checksum-verified offline storage, and automated test coverage (117+ tests across frontend and backend).

## Operating Context

Used daily as a Progressive Web App in desktop and mobile browsers (with optional future packaging via Capacitor for Android/iOS or Tauri v2 for desktop). Core surfaces and routes: Home/Discover (`/`), Search (`/search` — Audius default + SoundVault catalog), Library (`/library`), Playlists (`/playlists/:playlistId`), Favorites (`/favorites`), Downloads (`/downloads`), Artist (`/artists/:artistId`), Album (`/albums/:albumId`), Playlist metadata importer (`/import`), Local audio (`/local`), Auth (`/login`), and in-app Feedback modal. Development runs locally against Docker PostgreSQL (`5432`/`5433`), backend (`localhost:3000`), and Vite (`localhost:5173`).

## Capabilities and Constraints

* **Confirmed capabilities:** JWT + CSRF auth, `argon2`, HTTP Range streaming (`200`/`206`/`416`), private uploads with MIME/`file-type`/`music-metadata` checks, Dexie + Cache API verified offline downloads with quota tracking, 5-band Web Audio API equalizer + presets + preamp, equal-power crossfade (`1–12s`), sleep timer with fade-out, stream retry with exponential backoff, 60 fps synced lyrics (`PLAIN`/`LRC`/`TTML`, blur, offset `-0.1s/+0.1s`, manual editor, translation with cache, PNG share card), daily deterministic mixes and radio, CSV/JSON/TXT playlist metadata importer matching the authorized catalog, client-side ID3v2.3/v2.4 + `.lrc` local player, native Audius search/trending/streaming/direct MP3 downloads (`is_downloadable: true`), and `POST /api/feedback`.
* **Technical invariants:** React components never call `fetch`, Dexie, Cache API, or manipulate `HTMLAudioElement` directly; `audiusState` stays lifted in `App.tsx` and `getAudiusPlayer()` lives on `globalThis.__soundvaultAudiusPlayer`; `public/sw.js` registers only in `import.meta.env.PROD`; every change keeps `lint`, `typecheck`, `test`, and `build` green.
* **Legal constraints:** No extraction or downloading of copyrighted audio from YouTube or Spotify; no copying GPL-3.0 code or brand assets from third-party repositories.
* **Explicitly open / undecided:** Real `/login` UI screen (backend + `authService`/`authStore` already exist), live S3/Cloudflare R2 adapter credentials (factory exists), and native Capacitor/Tauri v2 wrapper builds (guide exists).

## Brand Commitments

* **Product name:** SoundVault (100% original code, logo mark, and SVG icons).
* **Volunteered direction constraint:** Editorial dark Hi-Fi audio direction (restraint and acoustic poise akin to Tidal/Qobuz rather than generic dark-mode SaaS or Apple Music/Apolo clones). Visual tokens, palette, and typography belong to the upcoming `DESIGN.md` / redesign pass.

## Evidence on Hand

* Real CC0 demo catalog seeded by backend (`backend/prisma/seed.ts`, 10+ tracks, 3 artists, 3 albums).
* Live public Audius integration (`api.audius.co/v1`) providing real tracks, HD artwork, streaming, and permitted MP3 downloads.
* Technical handoff and architecture documentation in `docs/tecnico/` (`01-arquitectura.md` through `08-resumen-rediseno-visual.md`).
* Absence not to fabricate: no production user metrics, testimonials, press quotes, or pricing plans exist yet.

## Product Principles

1. **Audio-first calm:** Keep the active listening experience uninterrupted, unified across catalog and Audius, and free of duplicate banners or clutter.
2. **Trustworthy offline:** Never mark a track as offline without verified bytes and checksum; never hide partial failures silently.
3. **Own every byte and boundary:** Validate inputs and responses with Zod, respect creator download flags, and keep audio playback isolated outside React.
4. **Portfolio-grade craft:** Every screen — including empty states, `/login`, and mobile layouts — should look and behave like intentional finished software.

## Accessibility & Inclusion

Target **WCAG AA** compliance across all surfaces (`>= 4.5:1` contrast for normal text, `>= 3:1` for large text and essential UI components), `>= 44×44 px` touch targets on mobile, visible keyboard focus indicators, full ARIA semantics (including drag-and-drop keyboard alternatives), and strict adherence to `prefers-reduced-motion: reduce`.
