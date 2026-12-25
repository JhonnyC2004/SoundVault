import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";

import {
  getLocalFilePlayer,
  parseLocalFileName,
  type LocalAudioTrack,
} from "../audio/local-file-player";
import { IconFolder, IconPause, IconPlay, IconX } from "./Icons";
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
  const [tracks, setTracks] = useState<LocalAudioTrack[]>([]);
  const urlsRef = useRef<string[]>([]);
  const player = getLocalFilePlayer();
  const state = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      player.stop();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [player]);

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) {
      return;
    }
    const added: LocalAudioTrack[] = files.map((file) => {
      const url = URL.createObjectURL(file);
      urlsRef.current.push(url);
      const meta = parseLocalFileName(file.name);
      return {
        id: `${file.name}-${file.size}-${file.lastModified}`,
        fileName: file.name,
        title: meta.title,
        artist: meta.artist,
        sizeBytes: file.size,
        mimeType: file.type || "audio/*",
        url,
      };
    });
    setTracks((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      return [...prev, ...added.filter((item) => !seen.has(item.id))];
    });
    event.target.value = "";
  };

  const clearAll = (): void => {
    player.stop();
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current = [];
    setTracks([]);
  };

  const activeTrack = tracks.find((track) => track.id === state.activeTrackId) ?? null;

  return (
    <section aria-labelledby="local-audio-heading">
      <p className="eyebrow">100% en tu dispositivo · Sin subir archivos</p>
      <h1 id="local-audio-heading">Música local</h1>
      <p className="section-description">
        Abre archivos de audio guardados en tu equipo para reproducirlos al instante dentro de SoundVault. Los archivos nunca salen de tu navegador.
      </p>

      <div className="form-actions local-actions">
        <label className="button button-primary import-file-btn">
          <IconFolder size={17} />
          <span>Elegir archivos de audio</span>
          <input
            type="file"
            accept="audio/*"
            multiple
            className="visually-hidden"
            onChange={handleFiles}
          />
        </label>
        {tracks.length > 0 && (
          <button className="button button-secondary" onClick={clearAll}>
            <IconX size={16} />
            <span>Limpiar lista</span>
          </button>
        )}
        <RouteLink href="/library" navigate={navigate}>
          <span className="button button-secondary">Volver a Biblioteca</span>
        </RouteLink>
      </div>

      {state.error && <p className="notice-error" role="alert">{state.error}</p>}

      {activeTrack && (
        <div className="local-now-playing">
          <div>
            <strong>{activeTrack.title}</strong>
            <span>{activeTrack.artist}</span>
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
                  className="track-play"
                  aria-label={isPlayingCurrent ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
                  onClick={() => player.playTrack(track)}
                >
                  {isPlayingCurrent ? <IconPause size={16} /> : <IconPlay size={16} />}
                </button>
                <div className="track-info">
                  <strong>{track.title}</strong>
                  <span>{track.artist}</span>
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
