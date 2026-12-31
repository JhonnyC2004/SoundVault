import {
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from "react";

import {
  getLocalFilePlayer,
  parseLocalFileName,
  type LocalAudioTrack,
} from "../audio/local-file-player";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { baseNameWithoutExt, parseId3v2Buffer } from "../utils/local-metadata";
import ConfirmDialog from "./ConfirmDialog";
import { openHelpModal } from "./HelpModal";
import {
  IconDisc,
  IconFolder,
  IconLyrics,
  IconPause,
  IconPlay,
  IconX,
} from "./Icons";
import RouteLink from "./RouteLink";
import SyncedLyricsPanel from "./SyncedLyricsPanel";
import TrackCover from "./TrackCover";

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export default function LocalAudioView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const [readingMeta, setReadingMeta] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [fileNotice, setFileNotice] = useState<string | null>(null);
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
    const ignoredCount = files.length - audioFiles.length - lyricFiles.length;

    if (audioFiles.length === 0 && lyricFiles.length === 0) {
      setFileNotice("Ninguno de los archivos seleccionados es un audio compatible (MP3, FLAC, WAV, M4A, OGG, OPUS, AAC) ni una letra (.lrc).");
      return;
    }
    if (audioFiles.length === 0 && lyricFiles.length > 0 && tracks.length === 0) {
      setFileNotice("Seleccionaste archivos de letras (.lrc), pero aún no hay pistas de audio cargadas para emparejar.");
      return;
    }
    setFileNotice(ignoredCount > 0
      ? `Se omitieron ${ignoredCount} ${ignoredCount === 1 ? "archivo no compatible" : "archivos no compatibles"}.`
      : null);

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
      if (added.length > 0) {
        showToast(added.length === 1
          ? `Pista local añadida: ${added[0]!.title}`
          : `${added.length} pistas locales añadidas.`);
      }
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
      showToast("Letras adjuntadas a la pista activa.");
    }).catch(() => {
      showToast("No se pudo leer el archivo de letras.");
    });
  };

  const activeTrack = state.track;

  const palette = deriveAmbientPalette(activeTrack?.album ?? activeTrack?.artist ?? activeTrack?.title ?? "local");

  const clearLocalList = (): void => {
    const singleItem = tracks.length === 1 ? tracks[0] : null;
    if (singleItem) {
      player.removeTrack(singleItem.id, true);
      setConfirmClearOpen(false);
      showToast("Lista local vaciada.", {
        action: {
          label: "Deshacer",
          onAction: () => {
            player.restoreTrack(singleItem, 0);
            showToast(`Restaurada en lista local: ${singleItem.title}`);
          },
        },
      });
      return;
    }
    player.clearAll();
    setConfirmClearOpen(false);
    showToast("Lista local vaciada.");
  };

  return (
    <section aria-labelledby="local-audio-heading">
      <h1 id="local-audio-heading">Música local</h1>
      <p className="section-description">
        Abre archivos de audio (MP3, FLAC, WAV, M4A, OGG) junto con letras sincronizadas <code>.lrc</code> opcionales del mismo nombre.
        Leemos título, artista, álbum y portada en tu navegador; la lista dura solo durante esta pestaña (se limpia al recargar).{" "}
        <button type="button" className="inline-help-link" onClick={() => openHelpModal("lyrics")}>
          ¿Cómo adjuntar letras?
        </button>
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
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              if (tracks.length >= 2) {
                setConfirmClearOpen(true);
              } else {
                clearLocalList();
              }
            }}
          >
            <IconX size={16} />
            <span>Limpiar lista</span>
          </button>
        )}
        <RouteLink href="/library" navigate={navigate} className="button button-secondary">
          Volver a Biblioteca
        </RouteLink>
      </div>

      {fileNotice && <p className="notice notice-error" role="alert">{fileNotice}</p>}
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}

      {activeTrack && (
        <div
          className="local-active-banner"
          style={{
            background: `linear-gradient(125deg, ${palette.coverStart}, var(--sv-surface-solid))`,
          }}
        >
          <div className="local-active-cover">
            {activeTrack.coverUrl ? (
              <TrackCover
                src={activeTrack.coverUrl}
                alt={`Portada de ${activeTrack.title}`}
                fallback={<IconDisc size={28} />}
              />
            ) : (
              <IconDisc size={28} />
            )}
          </div>
          <div className="local-hero-meta">
            <strong>{activeTrack.title}</strong>
            <span>
              {activeTrack.artist}
              {activeTrack.album ? ` · ${activeTrack.album}` : ""}
              {state.isPlaying ? " · Reproduciendo en la barra inferior" : " · En pausa"}
            </span>
          </div>
        </div>
      )}

      {activeTrack?.lyricsContent && (
        <SyncedLyricsPanel
          content={activeTrack.lyricsContent}
          format={activeTrack.lyricsFormat ?? "PLAIN"}
          currentTime={state.currentTime}
          onSeek={(sec) => player.seek(sec)}
          ariaLabel="Letras de la pista local"
        />
      )}

      {tracks.length === 0 ? (
        <p className="empty-state">
          Aún no has añadido archivos locales en esta sesión.
        </p>
      ) : (
        <ul className="track-list" aria-label="Archivos de audio locales">
          {tracks.map((track, index) => {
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
                    <>
                      <TrackCover
                        src={track.coverUrl}
                        fallback={isPlayingCurrent ? <IconPause size={16} /> : <IconPlay size={16} />}
                      />
                      <span className="track-play-overlay" aria-hidden="true">
                        {isPlayingCurrent ? <IconPause size={16} /> : <IconPlay size={16} />}
                      </span>
                    </>
                  ) : isPlayingCurrent ? (
                    <IconPause size={16} />
                  ) : (
                    <IconPlay size={16} />
                  )}
                </button>
                <div className="track-info">
                  <button
                    type="button"
                    className="track-title-btn"
                    onClick={() => player.playTrack(track)}
                  >
                    <strong>{track.title}</strong>
                  </button>
                  <span>
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ""}
                    {` · ${formatSize(track.sizeBytes)}`}
                    {track.lyricsContent ? " · LRC" : ""}
                  </span>
                </div>
                <div className="track-actions">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Quitar ${track.title} de la lista local`}
                    onClick={() => {
                      player.removeTrack(track.id, true);
                      showToast(`Quitada de la lista local: ${track.title}`, {
                        action: {
                          label: "Deshacer",
                          onAction: () => {
                            player.restoreTrack(track, index);
                            showToast(`Restaurada en lista local: ${track.title}`);
                          },
                        },
                      });
                    }}
                  >
                    <IconX size={16} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={confirmClearOpen}
        title="¿Limpiar la lista local?"
        message={`Se quitarán las ${tracks.length} pistas locales cargadas en esta pestaña y se detendrá la reproducción.`}
        confirmLabel="Limpiar lista"
        danger
        onConfirm={clearLocalList}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </section>
  );
}
