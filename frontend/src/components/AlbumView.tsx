import { useEffect, useState, type CSSProperties } from "react";

import type { PublicTrack } from "../schemas/track";
import { getCatalogService } from "../services/catalog-service";
import { getOfflineStore } from "../stores/offlineStore";
import { playerStore } from "../stores/playerStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { IconDisc, IconPlay, IconPlus } from "./Icons";
import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";

function formatTotalMinutes(tracks: readonly PublicTrack[]): string {
  const totalSec = Math.round(tracks.reduce((sum, item) => sum + item.durationMs, 0) / 1000);
  const mins = Math.floor(totalSec / 60);
  return `${mins} min`;
}

function AlbumViewContent({
  albumId,
  navigate,
}: {
  albumId: string;
  navigate: (path: string) => void;
}) {
  const [tracks, setTracks] = useState<PublicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void getCatalogService().getAlbumTracks(albumId, controller.signal).then((items) => {
      if (controller.signal.aborted) {
        return;
      }
      setTracks(items);
      setOfflineMode(false);
      setError(null);
      setLoading(false);
    }).catch(() => {
      if (controller.signal.aborted) {
        return;
      }
      const downloaded = getOfflineStore().getSnapshot().tracks
        .filter((entry) => entry.downloadState === "completed" && entry.track.album?.id === albumId)
        .map((entry) => entry.track);
      if (downloaded.length > 0) {
        setTracks(downloaded);
        setOfflineMode(true);
        setError(null);
      } else {
        setError("No se encontró este álbum.");
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, [albumId, retryKey]);

  const playAll = (): void => {
    if (tracks.length === 0) {
      return;
    }
    void playerStore.setQueue(tracks, 0).catch((playError: unknown) => {
      console.error("Album playback failed.", playError);
      showToast("No se pudo reproducir el álbum.");
    });
  };

  if (loading) {
    return (
      <section className="skeleton-list" role="status" aria-label="Cargando álbum">
        <div className="hero-skeleton" />
        <div className="skeleton-row" />
        <div className="skeleton-row" />
      </section>
    );
  }

  const firstTrack = tracks[0];
  if (error || !firstTrack) {
    return (
      <section>
        <p className="eyebrow">Álbum</p>
        <h1>No disponible</h1>
        <div className="notice notice-error notice-with-action" role="alert">
          <span>{error ?? "Álbum vacío o no encontrado."}</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setRetryKey((prev) => prev + 1)}
          >
            Reintentar
          </button>
        </div>
        <RouteLink href="/" navigate={navigate}>Volver al inicio</RouteLink>
      </section>
    );
  }

  const albumTitle = firstTrack.album?.title ?? "Álbum";
  const artist = firstTrack.artist;
  const palette = deriveAmbientPalette(albumTitle);
  const heroStyle = {
    "--hero-start": palette.coverStart,
    "--hero-end": palette.primary,
    "--hero-accent": palette.accent,
  } as CSSProperties;

  return (
    <section aria-labelledby="album-heading">
      <header className="hero-banner hero-album" style={heroStyle}>
        <div
          className="hero-album-cover"
          style={{
            background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.coverEnd})`,
          }}
          aria-hidden="true"
        >
          {firstTrack.coverUrl ? (
            <img src={firstTrack.coverUrl} alt="" />
          ) : (
            <IconDisc size={58} />
          )}
        </div>
        <div className="hero-copy">
          <p className="eyebrow">{offlineMode ? "Álbum · Offline" : "Álbum"}</p>
          <h1 id="album-heading">{albumTitle}</h1>
          <p className="hero-meta">
            <RouteLink href={`/artists/${artist.id}`} navigate={navigate}>
              <strong>{artist.name}</strong>
            </RouteLink>
            {` · ${tracks.length} ${tracks.length === 1 ? "pista" : "pistas"} · ${formatTotalMinutes(tracks)}`}
          </p>
        </div>
        <button
          className="hero-play-btn"
          aria-label={`Reproducir álbum ${albumTitle}`}
          onClick={playAll}
        >
          <IconPlay size={24} />
        </button>
      </header>

      <div className="hero-section">
        <ul className="track-list" aria-label={`Pistas de ${albumTitle}`}>
          {tracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              navigate={navigate}
              actions={(
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Añadir ${track.title} a la cola`}
                  onClick={() => {
                    playerStore.addToQueue(track);
                    showToast(`Añadida a la cola: ${track.title}`);
                  }}
                >
                  <IconPlus size={18} />
                </button>
              )}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function AlbumView({
  albumId,
  navigate,
}: {
  albumId: string;
  navigate: (path: string) => void;
}) {
  return <AlbumViewContent key={albumId} albumId={albumId} navigate={navigate} />;
}
