import { useEffect, useState } from "react";

import FavoritesView from "./components/FavoritesView";
import DownloadsView from "./components/DownloadsView";
import { LibraryView, PlaylistDetailView } from "./components/PlaylistViews";
import RecentHistory from "./components/RecentHistory";
import RouteLink from "./components/RouteLink";
import SearchView from "./components/SearchView";
import TrackRow from "./components/TrackRow";
import type { PublicTrack } from "./schemas/track";
import { getCatalogService } from "./services/catalog-service";
import { installPlayerShortcuts } from "./services/keyboard-shortcuts";
import { playerStore, usePlayerStore } from "./stores/playerStore";
import { getOfflineStore, useOfflineStore } from "./stores/offlineStore";

const navigation = [
  { href: "/", label: "Inicio" },
  { href: "/search", label: "Buscar" },
  { href: "/library", label: "Biblioteca" },
  { href: "/favorites", label: "Favoritos" },
  { href: "/downloads", label: "Descargas" },
];

function usePathname(): [string, (path: string) => void] {
  const [pathname, setPathname] = useState(window.location.pathname);

  useEffect(() => {
    const handlePopState = (): void => setPathname(window.location.pathname);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = (path: string): void => {
    if (path !== window.location.pathname) {
      window.history.pushState(null, "", path);
      setPathname(path);
    }
  };
  return [pathname, navigate];
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function TrackCatalog({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const [tracks, setTracks] = useState<PublicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingOfflineCatalog, setUsingOfflineCatalog] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void getCatalogService().listTracks().then((items) => {
      if (active) {
        setTracks(items);
        setUsingOfflineCatalog(false);
        setLoading(false);
      }
    }).catch((loadError: unknown) => {
      if (active) {
        const downloaded = getOfflineStore().getSnapshot().tracks
          .filter(({ downloadState }) => downloadState === "completed")
          .map(({ track }) => track);
        if (downloaded.length > 0) {
          setTracks(downloaded);
          setUsingOfflineCatalog(true);
          setError(null);
        } else {
          setError("No se pudo cargar el catálogo. Comprueba la conexión e inténtalo de nuevo.");
        }
        setLoading(false);
        console.error("Catalog request failed.", loadError);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section aria-labelledby="catalog-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Tu música, a tu manera</p>
          <h1 id="catalog-heading">Catálogo</h1>
        </div>
        <button className="button button-secondary" onClick={() => onNavigate("/search")}>
          Explorar
        </button>
      </div>
      <p className="section-description">
        Música autorizada para escuchar desde tu biblioteca.
      </p>
      {loading && <p role="status">Cargando catálogo…</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {usingOfflineCatalog && (
        <p className="notice" role="status">Sin conexión: se muestran solo las pistas verificadas que descargaste.</p>
      )}
      {!loading && !error && tracks.length === 0 && (
        <p className="empty-state">No hay pistas disponibles en este momento.</p>
      )}
      {!loading && !error && tracks.length > 0 && (
        <ul className="track-list" aria-label="Pistas del catálogo">
          {tracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              actions={(
                <button
                  className="icon-button"
                  aria-label={`Añadir ${track.title} a la cola`}
                  onClick={() => playerStore.addToQueue(track)}
                >
                  +
                </button>
              )}
            />
          ))}
        </ul>
      )}
      <RecentHistory navigate={onNavigate} />
    </section>
  );
}

function MainRoute({
  pathname,
  navigate,
}: {
  pathname: string;
  navigate: (path: string) => void;
}) {
  if (pathname === "/") {
    return <TrackCatalog onNavigate={navigate} />;
  }
  if (pathname === "/search") {
    return <SearchView navigate={navigate} />;
  }
  if (pathname === "/library") {
    return <LibraryView navigate={navigate} />;
  }
  if (pathname === "/favorites") {
    return <FavoritesView navigate={navigate} />;
  }
  if (pathname === "/downloads") {
    return <DownloadsView />;
  }

  const routeLabels: Record<string, string> = {
    "/library": "Biblioteca",
    "/favorites": "Favoritos",
    "/downloads": "Descargas",
    "/login": "Iniciar sesión",
  };
  const playlistMatch = pathname.match(/^\/playlists\/([^/]+)$/);
  const artistMatch = pathname.match(/^\/artists\/([^/]+)$/);
  const albumMatch = pathname.match(/^\/albums\/([^/]+)$/);
  if (playlistMatch?.[1]) {
    return <PlaylistDetailView playlistId={playlistMatch[1]} navigate={navigate} />;
  }
  const title = routeLabels[pathname]
    ?? (playlistMatch ? "Playlist" : artistMatch ? "Artista" : albumMatch ? "Álbum" : "Página no encontrada");

  return (
    <section>
      <p className="eyebrow">SoundVault</p>
      <h1>{title}</h1>
      <p className="section-description">
        Esta sección aún no está disponible en esta fase.
      </p>
      <RouteLink href="/" navigate={navigate}>Volver al inicio</RouteLink>
    </section>
  );
}

function QueuePanel({ onClose }: { onClose: () => void }) {
  const player = usePlayerStore();
  const [tab, setTab] = useState<"queue" | "lyrics">("queue");

  return (
    <aside className="side-panel" aria-label="Panel del reproductor">
      <div className="panel-heading">
        <div className="panel-tabs" role="tablist" aria-label="Panel lateral">
          <button
            role="tab"
            aria-selected={tab === "queue"}
            className={tab === "queue" ? "panel-tab active" : "panel-tab"}
            onClick={() => setTab("queue")}
          >
            Cola
          </button>
          <button
            role="tab"
            aria-selected={tab === "lyrics"}
            className={tab === "lyrics" ? "panel-tab active" : "panel-tab"}
            onClick={() => setTab("lyrics")}
          >
            Letras
          </button>
        </div>
        <button className="icon-button" aria-label="Cerrar panel" onClick={onClose}>×</button>
      </div>
      {tab === "queue" ? (
        <div className="queue-content">
          <h2>Siguiente en la cola</h2>
          {player.queue.length === 0 && <p className="empty-state">La cola está vacía.</p>}
          <ol className="queue-list">
            {player.queue.map((entry, index) => (
              <li
                className={entry.entryId === player.currentEntryId ? "queue-entry current" : "queue-entry"}
                key={entry.entryId}
              >
                <button
                  className="queue-track"
                  aria-current={entry.entryId === player.currentEntryId ? "true" : undefined}
                  onClick={() => {
                    void playerStore.playEntry(entry.entryId).catch((error: unknown) => {
                      console.error("Queue playback failed.", error);
                    });
                  }}
                >
                  <strong>{entry.track.title}</strong>
                  <span>{entry.track.artist.name}</span>
                </button>
                <div className="queue-actions">
                  <button
                    className="icon-button"
                    aria-label={`Mover ${entry.track.title} arriba`}
                    disabled={index === 0}
                    onClick={() => playerStore.moveQueueEntry(entry.entryId, index - 1)}
                  >↑</button>
                  <button
                    className="icon-button"
                    aria-label={`Mover ${entry.track.title} abajo`}
                    disabled={index === player.queue.length - 1}
                    onClick={() => playerStore.moveQueueEntry(entry.entryId, index + 1)}
                  >↓</button>
                  <button
                    className="icon-button"
                    aria-label={`Quitar ${entry.track.title} de la cola`}
                    onClick={() => {
                      void playerStore.removeFromQueue(entry.entryId).catch((error: unknown) => {
                        console.error("Queue update failed.", error);
                      });
                    }}
                  >×</button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="queue-content">
          <h2>Letras</h2>
          <p className="empty-state">No hay letras autorizadas disponibles para esta pista.</p>
        </div>
      )}
    </aside>
  );
}

function BottomPlayer({ onTogglePanel }: { onTogglePanel: () => void }) {
  const player = usePlayerStore();
  const duration = player.duration || (player.track?.durationMs ?? 0) / 1000;

  return (
    <footer className="bottom-player" aria-label="Reproductor">
      <div className="now-playing">
        <div className="cover-placeholder" aria-hidden="true">♫</div>
        <div className="now-playing-info" aria-live="polite">
          <strong>{player.track?.title ?? "Selecciona una pista"}</strong>
          <span>{player.track?.artist.name ?? "SoundVault"}</span>
          {player.sourceKind === "offline" && <span className="offline-badge">Disponible sin conexión</span>}
        </div>
      </div>
      <div className="player-controls">
        <div className="control-buttons">
          <button
            className={player.shuffle ? "icon-button active-control" : "icon-button"}
            aria-label="Alternar reproducción aleatoria"
            aria-pressed={player.shuffle}
            onClick={() => playerStore.setShuffle(!player.shuffle)}
          >⤨</button>
          <button className="icon-button" aria-label="Pista anterior" onClick={() => playerStore.previousTrack()}>|◀</button>
          <button
            className="play-button"
            aria-label={player.isPlaying ? "Pausar" : "Reproducir"}
            onClick={() => playerStore.togglePlayback()}
          >
            {player.isPlaying ? "Ⅱ" : "▶"}
          </button>
          <button className="icon-button" aria-label="Pista siguiente" onClick={() => playerStore.nextTrack()}>▶|</button>
          <button
            className={player.repeatMode !== "off" ? "icon-button active-control" : "icon-button"}
            aria-label={`Repetir: ${player.repeatMode}`}
            onClick={() => playerStore.cycleRepeatMode()}
          >
            {player.repeatMode === "one" ? "↻¹" : "↻"}
          </button>
        </div>
        <div className="progress-controls">
          <span>{formatTime(player.currentTime)}</span>
          <input
            type="range"
            aria-label="Progreso de reproducción"
            min="0"
            max={Math.max(duration, 0.1)}
            step="0.1"
            value={Math.min(player.currentTime, duration)}
            onChange={(event) => playerStore.seek(Number(event.currentTarget.value))}
          />
          <span>{formatTime(duration)}</span>
        </div>
        {player.error && (
          <span className="player-error" role="alert">
            {player.error === "OFFLINE_TRACK_UNAVAILABLE"
              ? "Esta pista no está descargada y no hay conexión. Mantuvimos tu cola."
              : "No se pudo reproducir la pista. Puedes volver a intentarlo."}
          </span>
        )}
        {!player.error && player.storageError && (
          <span className="player-error" role="status">
            No se pudo restaurar todo el estado offline. Revisa las descargas.
          </span>
        )}
      </div>
      <div className="player-extras">
        <button className="icon-button queue-toggle" aria-label="Mostrar cola y letras" onClick={onTogglePanel}>☷</button>
        <button
          className="icon-button"
          aria-label={player.muted ? "Activar sonido" : "Silenciar"}
          onClick={() => playerStore.toggleMute()}
        >
          {player.muted ? "×" : "◖"}
        </button>
        <input
          className="volume-control"
          type="range"
          aria-label="Volumen"
          min="0"
          max="1"
          step="0.05"
          value={player.volume}
          onChange={(event) => playerStore.setVolume(Number(event.currentTarget.value))}
        />
      </div>
    </footer>
  );
}

export default function App() {
  const [pathname, navigate] = usePathname();
  const [panelOpen, setPanelOpen] = useState(false);
  const offline = useOfflineStore();

  useEffect(() => installPlayerShortcuts(window, {
    togglePlayback: () => playerStore.togglePlayback(),
    seekBy: (seconds) => playerStore.seekBy(seconds),
    changeVolumeBy: (amount) => playerStore.changeVolumeBy(amount),
    toggleMute: () => playerStore.toggleMute(),
    cycleRepeatMode: () => playerStore.cycleRepeatMode(),
  }), []);

  return (
    <div className={panelOpen ? "app-shell panel-visible" : "app-shell"}>
      <nav className="sidebar" aria-label="Navegación principal">
        <RouteLink href="/" navigate={navigate}>
          <span className="brand-mark" aria-hidden="true">S</span>
          <span className="brand-name">SoundVault</span>
        </RouteLink>
        <div className="nav-links">
          {navigation.map((item) => (
            <RouteLink
              href={item.href}
              navigate={navigate}
              key={item.href}
            >
              <span aria-current={pathname === item.href ? "page" : undefined}>
                {item.label}
              </span>
            </RouteLink>
          ))}
        </div>
      </nav>
      <main className={panelOpen ? "main-content with-panel" : "main-content"}>
        {!offline.isOnline && (
          <p className="network-banner" role="status">
            Sin conexión. Las pistas descargadas y verificadas siguen disponibles.
          </p>
        )}
        <MainRoute pathname={pathname} navigate={navigate} />
      </main>
      {panelOpen && <QueuePanel onClose={() => setPanelOpen(false)} />}
      <BottomPlayer onTogglePanel={() => setPanelOpen((open) => !open)} />
    </div>
  );
}
