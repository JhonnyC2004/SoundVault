import { useEffect, useState, type CSSProperties } from "react";

import type { PublicTrack } from "../schemas/track";
import { getCatalogService, type AlbumSummary } from "../services/catalog-service";
import { getOfflineStore } from "../stores/offlineStore";
import { playerStore } from "../stores/playerStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { IconDisc, IconPlay, IconPlus } from "./Icons";
import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";

function ArtistViewContent({
  artistId,
  navigate,
}: {
  artistId: string;
  navigate: (path: string) => void;
}) {
  const [artistName, setArtistName] = useState<string | null>(null);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [tracks, setTracks] = useState<PublicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void Promise.all([
      getCatalogService().getArtist(artistId, controller.signal),
      getCatalogService().listArtistTracks(artistId, controller.signal),
    ]).then(([detail, artistTracks]) => {
      if (controller.signal.aborted) {
        return;
      }
      setArtistName(detail.artist.name);
      setAlbums(detail.albums.items);
      setTracks(artistTracks);
      setOfflineMode(false);
      setError(null);
      setLoading(false);
    }).catch(() => {
      if (controller.signal.aborted) {
        return;
      }
      const downloaded = getOfflineStore().getSnapshot().tracks
        .filter((entry) => entry.downloadState === "completed" && entry.track.artist.id === artistId)
        .map((entry) => entry.track);
      if (downloaded.length > 0) {
        setArtistName(downloaded[0]!.artist.name);
        const albumMap = new Map<string, AlbumSummary>();
        for (const item of downloaded) {
          if (item.album && !albumMap.has(item.album.id)) {
            albumMap.set(item.album.id, {
              id: item.album.id,
              title: item.album.title,
              artist: item.artist,
            });
          }
        }
        setAlbums([...albumMap.values()]);
        setTracks(downloaded);
        setOfflineMode(true);
        setError(null);
      } else {
        setError("No se encontró información de este artista.");
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, [artistId, retryKey]);

  const playAll = (): void => {
    if (tracks.length === 0) {
      return;
    }
    void playerStore.setQueue(tracks, 0).catch((playError: unknown) => {
      console.error("Artist playback failed.", playError);
      showToast("No se pudo reproducir el artista.");
    });
  };

  if (loading) {
    return (
      <section className="skeleton-list" role="status" aria-label="Cargando artista">
        <div className="hero-skeleton" />
        <div className="skeleton-row" />
        <div className="skeleton-row" />
      </section>
    );
  }

  if (error || !artistName) {
    return (
      <section>
        <p className="eyebrow">Artista</p>
        <h1>No disponible</h1>
        <div className="notice notice-error notice-with-action" role="alert">
          <span>{error ?? "Artista no encontrado."}</span>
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

  const palette = deriveAmbientPalette(artistName);
  const heroStyle = {
    "--hero-start": palette.coverStart,
    "--hero-end": palette.primary,
    "--hero-accent": palette.accent,
  } as CSSProperties;

  return (
    <section aria-labelledby="artist-heading">
      <header className="hero-banner" style={heroStyle}>
        <div className="hero-copy">
          <p className="eyebrow">{offlineMode ? "Artista · Offline" : "Artista"}</p>
          <h1 id="artist-heading">{artistName}</h1>
          <p className="hero-meta">
            {tracks.length} {tracks.length === 1 ? "pista" : "pistas"}
            {albums.length > 0 ? ` · ${albums.length} ${albums.length === 1 ? "álbum" : "álbumes"}` : ""}
          </p>
        </div>
        <button
          className="hero-play-btn"
          aria-label={`Reproducir canciones de ${artistName}`}
          disabled={tracks.length === 0}
          onClick={playAll}
        >
          <IconPlay size={24} />
        </button>
      </header>

      {tracks.length > 0 && (
        <div className="hero-section">
          <h2>Canciones</h2>
          <ul className="track-list" aria-label={`Canciones de ${artistName}`}>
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
      )}

      {albums.length > 0 && (
        <div className="hero-section">
          <h2>Discografía</h2>
          <ul className="catalog-grid" aria-label={`Álbumes de ${artistName}`}>
            {albums.map((album) => {
              const albPalette = deriveAmbientPalette(album.title);
              return (
                <li key={album.id} className="catalog-card">
                  <RouteLink href={`/albums/${album.id}`} navigate={navigate}>
                    <div
                      className="catalog-card-cover"
                      style={{
                        background: `linear-gradient(145deg, ${albPalette.coverStart}, ${albPalette.coverEnd})`,
                      }}
                    >
                      <IconDisc size={44} className="catalog-card-disc" />
                    </div>
                    <strong className="catalog-card-title">{album.title}</strong>
                    <span className="catalog-card-sub">{artistName}</span>
                  </RouteLink>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function ArtistView({
  artistId,
  navigate,
}: {
  artistId: string;
  navigate: (path: string) => void;
}) {
  return <ArtistViewContent key={artistId} artistId={artistId} navigate={navigate} />;
}
