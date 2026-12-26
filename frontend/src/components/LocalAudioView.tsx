import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from "react";

import {
  getLocalFilePlayer,
  parseLocalFileName,
  type LocalAudioTrack,
} from "../audio/local-file-player";
import { findActiveLyricIndex, parseLyrics } from "../services/lyrics-parser";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { baseNameWithoutExt, parseId3v2Buffer } from "../utils/local-metadata";
import {
  IconDisc,
  IconFolder,
  IconLyrics,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconX,
} from "./Icons";
import RouteLink from "./RouteLink";

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function formatSec(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

export default function LocalAudioView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const [readingMeta, setReadingMeta] = useState(false);
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const lyricLineRefs = useRef(new Map<number, HTMLElement>());
  const player = getLocalFilePlayer();
  const state = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  const tracks = state.tracks;

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) {
      return;
    }

    const audioFiles = files.filter((file) => (
      file.type.startsWith("audio/") || /\.(mp3|m4a|flac|wav|ogg|opus|aac)$/i.test(file.name)
    ));
    const lyricFiles = files.filter((file) => /\.(lrc|txt)$/i.test(file.name));

    setReadingMeta(true);
    void (async () => {
      const lyricMap = new Map<string, { content: string; format: "LRC" | "PLAIN" }>();
      for (const lrcFile of lyricFiles) {
        const text = await lrcFile.text();
        const isLrc = /\.lrc$/i.test(lrcFile.name) || /\[\d{1,2}:\d{2}/.test(text);
        lyricMap.set(baseNameWithoutExt(lrcFile.name), {
          content: text,
          format: isLrc ? "LRC" : "PLAIN",
        });
      }

      const added: LocalAudioTrack[] = [];
      for (const file of audioFiles) {
        const url = URL.createObjectURL(file);
        const fallback = parseLocalFileName(file.name);
        let id3 = {};
        if (/\.mp3$/i.test(file.name) || file.type === "audio/mpeg") {
          try {
            const slice = await file.slice(0, Math.min(file.size, 4 * 1024 * 1024)).arrayBuffer();
            id3 = parseId3v2Buffer(slice);
          } catch {
            id3 = {};
          }
        }
        const meta = id3 as ReturnType<typeof parseId3v2Buffer>;
        let coverUrl: string | undefined;
        if (meta.coverBytes && meta.coverMimeType) {
          const copy = new Uint8Array(meta.coverBytes.byteLength);
          copy.set(meta.coverBytes);
          const blob = new Blob([copy], { type: meta.coverMimeType });
          coverUrl = URL.createObjectURL(blob);
        }
        const sidecarLyric = lyricMap.get(baseNameWithoutExt(file.name));
        const lyricsContent = sidecarLyric?.content ?? meta.lyrics;
        const lyricsFormat: "LRC" | "PLAIN" | undefined = sidecarLyric?.format
          ?? (meta.lyrics ? (/\[\d{1,2}:\d{2}/.test(meta.lyrics) ? "LRC" : "PLAIN") : undefined);

        added.push({
          id: `${file.name}-${file.size}-${file.lastModified}`,
          fileName: file.name,
          title: meta.title || fallback.title,
          artist: meta.artist || fallback.artist,
          ...(meta.album ? { album: meta.album } : {}),
          ...(coverUrl ? { coverUrl } : {}),
          ...(lyricsContent ? { lyricsContent } : {}),
          ...(lyricsFormat ? { lyricsFormat } : {}),
          sizeBytes: file.size,
          mimeType: file.type || "audio/*",
          url,
        });
      }

      player.addTracks(added, lyricMap, baseNameWithoutExt);
    })().finally(() => setReadingMeta(false));
  };

  const attachLyricToActive = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !state.activeTrackId) {
      return;
    }
    const targetId = state.activeTrackId;
    void file.text().then((text) => {
      const format: "LRC" | "PLAIN" = /\.lrc$/i.test(file.name) || /\[\d{1,2}:\d{2}/.test(text)
        ? "LRC"
        : "PLAIN";
      player.attachLyricToTrack(targetId, text, format);
    });
  };

  const activeTrack = state.track;

  const parsedLyrics = useMemo(() => (
    activeTrack?.lyricsContent
      ? parseLyrics(activeTrack.lyricsContent, activeTrack.lyricsFormat ?? "PLAIN")
      : null
  ), [activeTrack]);

  const activeLyricIdx = parsedLyrics?.synced
    ? findActiveLyricIndex(parsedLyrics.lines, state.currentTime * 1000)
    : -1;

  useEffect(() => {
    if (activeLyricIdx < 0) {
      return;
    }
    const element = lyricLineRefs.current.get(activeLyricIdx);
    const container = lyricsContainerRef.current;
    if (!element || !container) {
      return;
    }
    const targetTop = element.offsetTop - container.clientHeight * 0.34;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }, [activeLyricIdx]);

  const palette = deriveAmbientPalette(activeTrack?.album ?? activeTrack?.artist ?? activeTrack?.title ?? "local");

  return (
    <section aria-labelledby="local-audio-heading">
      <p className="eyebrow">100% en tu dispositivo · Sin subir archivos</p>
      <h1 id="local-audio-heading">Música local</h1>
      <p className="section-description">
        Abre archivos de audio (MP3, FLAC, WAV, M4A, OGG) junto con letras sincronizadas <code>.lrc</code> opcionales del mismo nombre.
        Leemos título, artista, álbum y portada en tu navegador, y la reproducción continúa mientras navegas.
      </p>

      <div className="form-actions local-actions">
        <label className="button button-primary import-file-btn">
          <IconFolder size={17} />
          <span>{readingMeta ? "Leyendo etiquetas…" : "Elegir audio y letras (.lrc)"}</span>
          <input
            type="file"
            accept="audio/*,.lrc,.txt"
            multiple
            className="visually-hidden"
            onChange={handleFiles}
          />
        </label>
        {activeTrack && (
          <label className="button button-secondary import-file-btn">
            <IconLyrics size={16} />
            <span>Adjuntar .lrc</span>
            <input
              type="file"
              accept=".lrc,.txt,text/plain"
              className="visually-hidden"
              onChange={attachLyricToActive}
            />
          </label>
        )}
        {tracks.length > 0 && (
          <button type="button" className="button button-secondary" onClick={() => player.clearAll()}>
            <IconX size={16} />
            <span>Limpiar lista</span>
          </button>
        )}
        <RouteLink href="/library" navigate={navigate}>
          <span className="button button-secondary">Volver a Biblioteca</span>
        </RouteLink>
      </div>

      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}

      {activeTrack && (
        <div
          className="local-hero-player"
          style={{
            background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.primary}, #070a10)`,
          }}
        >
          <div className="local-hero-cover">
            {activeTrack.coverUrl ? (
              <img src={activeTrack.coverUrl} alt={`Portada de ${activeTrack.title}`} />
            ) : (
              <IconDisc size={46} />
            )}
          </div>
          <div className="local-hero-meta">
            <strong>{activeTrack.title}</strong>
            <span>
              {activeTrack.artist}
              {activeTrack.album ? ` · ${activeTrack.album}` : ""}
            </span>
            <div className="local-transport-row">
              <button
                type="button"
                className="icon-button"
                aria-label="Pista local anterior"
                onClick={() => player.previousTrack()}
              >
                <IconPrev size={18} />
              </button>
              <button
                type="button"
                className="play-button"
                aria-label={state.isPlaying ? "Pausar pista local" : "Reproducir pista local"}
                onClick={() => player.playTrack(activeTrack)}
              >
                {state.isPlaying ? <IconPause size={18} /> : <IconPlay size={18} />}
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Pista local siguiente"
                onClick={() => player.nextTrack()}
              >
                <IconNext size={18} />
              </button>
            </div>
            <div className="progress-controls">
              <span>{formatSec(state.currentTime)}</span>
              <input
                type="range"
                aria-label="Progreso de pista local"
                min={0}
                max={Math.max(state.duration, 0.1)}
                step={0.1}
                value={Math.min(state.currentTime, state.duration)}
                onChange={(event) => player.seek(Number(event.currentTarget.value))}
              />
              <span>{formatSec(state.duration)}</span>
            </div>
          </div>
        </div>
      )}

      {parsedLyrics && parsedLyrics.lines.length > 0 && (
        <div
          ref={lyricsContainerRef}
          className="local-lyrics-card"
          aria-label="Letras de la pista local"
        >
          {parsedLyrics.lines.map((line, index) => {
            const isActive = parsedLyrics.synced && index === activeLyricIdx;
            const distance = parsedLyrics.synced && activeLyricIdx >= 0
              ? Math.abs(index - activeLyricIdx)
              : 0;
            const blurLevel = !parsedLyrics.synced || distance === 0
              ? 0
              : Math.min(1.2, distance * 0.4);
            if (!parsedLyrics.synced) {
              return (
                <p key={line.id} className="lyric-line local-lyric-line is-plain">
                  {line.text}
                </p>
              );
            }
            return (
              <button
                type="button"
                key={line.id}
                ref={(node) => {
                  if (node) {
                    lyricLineRefs.current.set(index, node);
                  } else {
                    lyricLineRefs.current.delete(index);
                  }
                }}
                className={isActive ? "lyric-line local-lyric-line is-active" : "lyric-line local-lyric-line"}
                style={blurLevel > 0 ? { filter: `blur(${blurLevel}px)` } : undefined}
                onClick={() => player.seek(line.startMs / 1000)}
              >
                {line.text}
              </button>
            );
          })}
        </div>
      )}

      {tracks.length === 0 ? (
        <p className="empty-state">
          Aún no has añadido archivos locales en esta sesión.
        </p>
      ) : (
        <ul className="track-list" aria-label="Archivos de audio locales">
          {tracks.map((track) => {
            const isCurrent = state.activeTrackId === track.id;
            const isPlayingCurrent = isCurrent && state.isPlaying;
            return (
              <li
                key={track.id}
                className={isCurrent ? "track-row is-current" : "track-row"}
              >
                <button
                  type="button"
                  className="track-play local-track-thumb"
                  aria-label={isPlayingCurrent ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
                  onClick={() => player.playTrack(track)}
                >
                  {track.coverUrl ? (
                    <img src={track.coverUrl} alt="" />
                  ) : isPlayingCurrent ? (
                    <IconPause size={16} />
                  ) : (
                    <IconPlay size={16} />
                  )}
                </button>
                <div className="track-info">
                  <strong>{track.title}</strong>
                  <span>
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ""}
                    {track.lyricsContent ? " · LRC" : ""}
                  </span>
                </div>
                <span className="track-duration">{formatSize(track.sizeBytes)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
