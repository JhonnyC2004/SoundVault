import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";

import { getAudiusPlayer } from "./audio/audius-player";
import AlbumView from "./components/AlbumView";
import ArtistView from "./components/ArtistView";
import DiscoverSection from "./components/DiscoverSection";
import EqualizerSheet from "./components/EqualizerSheet";
import FeedbackModal from "./components/FeedbackModal";
import FavoritesView from "./components/FavoritesView";
import DownloadsView from "./components/DownloadsView";
import {
  IconChevronDown,
  IconChevronUp,
  IconDisc,
  IconDownload,
  IconExpand,
  IconFolder,
  IconGrid,
  IconHeart,
  IconHome,
  IconLibrary,
  IconList,
  IconNext,
  IconPause,
  IconPlay,
  IconPlus,
  IconPrev,
  IconQueue,
  IconRepeat,
  IconRepeatOne,
  IconSearch,
  IconShuffle,
  IconSliders,
  IconTimer,
  IconUpload,
  IconVolume,
  IconVolumeMute,
  IconWifiOff,
  IconX,
  SoundVaultLogo,
} from "./components/Icons";
import LocalAudioView from "./components/LocalAudioView";
import NowPlayingSheet from "./components/NowPlayingSheet";
import LyricsView from "./components/LyricsView";
import PlaylistImportView from "./components/PlaylistImportView";
import { LibraryView, PlaylistDetailView } from "./components/PlaylistViews";
import RecentHistory from "./components/RecentHistory";
import RouteLink from "./components/RouteLink";
import SearchView from "./components/SearchView";
import TrackRow from "./components/TrackRow";
import type { PublicTrack } from "./schemas/track";
import { getCatalogService } from "./services/catalog-service";
import { installPlayerShortcuts } from "./services/keyboard-shortcuts";
import { getAuthService } from "./services/auth-service";
import { playerStore, usePlayerStore } from "./stores/playerStore";
import { useEqualizerStore } from "./stores/equalizerStore";
import { getOfflineStore, useOfflineStore } from "./stores/offlineStore";
import { deriveAmbientPalette } from "./utils/artwork-palette";
import { groupOfflineTracksByAlbum } from "./utils/offline-albums";

const navigation = [
  { href: "/", label: "Inicio", Icon: IconHome },
  { href: "/search", label: "Buscar", Icon: IconSearch },
  { href: "/library", label: "Biblioteca", Icon: IconLibrary },
  { href: "/favorites", label: "Favoritos", Icon: IconHeart },
  { href: "/downloads", label: "Descargas", Icon: IconDownload },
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
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const player = usePlayerStore();

  useEffect(() => {
    let active = true;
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
        <div className="heading-actions">
          <div className="layout-toggle" role="group" aria-label="Vista del catálogo">
            <button
              className={layout === "list" ? "layout-toggle-btn active" : "layout-toggle-btn"}
              aria-label="Vista de lista"
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
            >
              <IconList size={17} />
            </button>
            <button
              className={layout === "grid" ? "layout-toggle-btn active" : "layout-toggle-btn"}
              aria-label="Vista de cuadrícula"
              aria-pressed={layout === "grid"}
              onClick={() => setLayout("grid")}
            >
              <IconGrid size={17} />
            </button>
          </div>
          <button className="button button-secondary" onClick={() => onNavigate("/search")}>
            Explorar
          </button>
        </div>
      </div>
      <p className="section-description">
        Música autorizada para escuchar desde tu biblioteca.
      </p>
      {loading && (
        <div className="skeleton-list" role="status" aria-label="Cargando catálogo">
          <div className="skeleton-row" />
          <div className="skeleton-row" />
          <div className="skeleton-row" />
          <div className="skeleton-row" />
        </div>
      )}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {usingOfflineCatalog && (
        <>
          <p className="notice" role="status">Sin conexión: se muestran solo las pistas verificadas que descargaste.</p>
          {(() => {
            const grouped = groupOfflineTracksByAlbum(tracks);
            if (grouped.albums.length === 0) {
              return null;
            }
            return (
              <div className="hero-section">
                <h2>Álbumes descargados</h2>
                <ul className="catalog-grid" aria-label="Álbumes disponibles offline">
                  {grouped.albums.map((album) => {
                    const palette = deriveAmbientPalette(album.title);
                    return (
                      <li key={album.id} className="catalog-card">
                        <RouteLink href={`/albums/${album.id}`} navigate={onNavigate}>
                          <div
                            className="catalog-card-cover"
                            style={{
                              background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.coverEnd})`,
                            }}
                          >
                            <IconDisc size={44} className="catalog-card-disc" />
                          </div>
                          <strong className="catalog-card-title">{album.title}</strong>
                          <span className="catalog-card-sub">{album.artistName} · {album.tracks.length} pistas</span>
                        </RouteLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })()}
        </>
      )}
      {!loading && !error && !usingOfflineCatalog && (
        <DiscoverSection navigate={onNavigate} />
      )}
      {!loading && !error && tracks.length === 0 && (
        <p className="empty-state">No hay pistas disponibles en este momento.</p>
      )}
      {!loading && !error && tracks.length > 0 && layout === "list" && (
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
                  <IconPlus size={18} />
                </button>
              )}
            />
          ))}
        </ul>
      )}
      {!loading && !error && tracks.length > 0 && layout === "grid" && (
        <ul className="catalog-grid" aria-label="Pistas del catálogo en cuadrícula">
          {tracks.map((track) => {
            const palette = deriveAmbientPalette(track.album?.title ?? track.artist.name ?? track.title);
            const isCurrent = player.track?.id === track.id;
            const isPlayingCurrent = isCurrent && player.isPlaying;
            return (
              <li
                key={track.id}
                className={isCurrent ? "catalog-card is-current" : "catalog-card"}
              >
                <div
                  className="catalog-card-cover"
                  style={{
                    background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.coverEnd})`,
                  }}
                >
                  <IconDisc size={44} className="catalog-card-disc" />
                  <button
                    className="catalog-card-play"
                    aria-label={isPlayingCurrent ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
                    onClick={() => {
                      if (isCurrent) {
                        playerStore.togglePlayback();
                        return;
                      }
                      void playerStore.play(track).catch((playError: unknown) => {
                        console.error("Track playback failed.", playError);
                      });
                    }}
                  >
                    {isPlayingCurrent ? <IconPause size={20} /> : <IconPlay size={20} />}
                  </button>
                </div>
                <strong className="catalog-card-title">{track.title}</strong>
                <span className="catalog-card-sub">
                  {track.artist.name}
                  {track.album ? ` · ${track.album.title}` : ""}
                </span>
              </li>
            );
          })}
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
    return (
      <>
        <div className="library-shortcuts">
          <RouteLink href="/import" navigate={navigate}>
            <span className="button button-secondary shortcut-pill">
              <IconUpload size={16} />
              <span>Importar playlist</span>
            </span>
          </RouteLink>
          <RouteLink href="/local" navigate={navigate}>
            <span className="button button-secondary shortcut-pill">
              <IconFolder size={16} />
              <span>Música local</span>
            </span>
          </RouteLink>
        </div>
        <LibraryView navigate={navigate} />
      </>
    );
  }
  if (pathname === "/import") {
    return <PlaylistImportView navigate={navigate} />;
  }
  if (pathname === "/local") {
    return <LocalAudioView navigate={navigate} />;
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
  if (artistMatch?.[1]) {
    return <ArtistView artistId={artistMatch[1]} navigate={navigate} />;
  }
  if (albumMatch?.[1]) {
    return <AlbumView albumId={albumMatch[1]} navigate={navigate} />;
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
        <button className="icon-button" aria-label="Cerrar panel" onClick={onClose}>
          <IconX size={18} />
        </button>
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
                  >
                    <IconChevronUp size={16} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Mover ${entry.track.title} abajo`}
                    disabled={index === player.queue.length - 1}
                    onClick={() => playerStore.moveQueueEntry(entry.entryId, index + 1)}
                  >
                    <IconChevronDown size={16} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Quitar ${entry.track.title} de la cola`}
                    onClick={() => {
                      void playerStore.removeFromQueue(entry.entryId).catch((error: unknown) => {
                        console.error("Queue update failed.", error);
                      });
                    }}
                  >
                    <IconX size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="queue-content side-lyrics-content">
          <LyricsView track={player.track} compact />
        </div>
      )}
    </aside>
  );
}

function BottomPlayer({
  onTogglePanel,
  onOpenExpanded,
  onOpenEqualizer,
  equalizerEnabled,
  sleepRemainingSeconds,
  audius,
}: {
  onTogglePanel: () => void;
  onOpenExpanded: () => void;
  onOpenEqualizer: () => void;
  equalizerEnabled: boolean;
  sleepRemainingSeconds: number | null;
  audius: ReturnType<ReturnType<typeof getAudiusPlayer>["getSnapshot"]>;
}) {
  const player = usePlayerStore();
  const audiusPlayer = getAudiusPlayer();
  const isAudius = audius.track !== null;
  const title = isAudius ? audius.track!.title : (player.track?.title ?? "Selecciona una pista");
  const artist = isAudius ? audius.track!.artist : (player.track?.artist.name ?? "SoundVault");
  const coverUrl = isAudius ? audius.track!.artworkUrl : (player.track?.coverUrl ?? null);
  const isPlaying = isAudius ? audius.isPlaying : player.isPlaying;
  const currentTime = isAudius ? audius.currentTime : player.currentTime;
  const duration = isAudius
    ? (audius.duration || audius.track!.durationSeconds)
    : (player.duration || (player.track?.durationMs ?? 0) / 1000);
  const volume = isAudius ? audius.volume : player.volume;
  const muted = isAudius ? audius.muted : player.muted;
  const error = isAudius ? audius.error : player.error;
  const seed = isAudius
    ? (audius.track!.artist || audius.track!.title)
    : (player.track?.album?.title ?? player.track?.artist.name ?? player.track?.title ?? "soundvault");
  const palette = deriveAmbientPalette(seed);
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <footer
      className="bottom-player"
      aria-label="Reproductor"
      style={{
        "--player-accent": palette.accent,
      } as CSSProperties}
    >
      <button
        type="button"
        className="now-playing now-playing-trigger"
        aria-label="Expandir reproductor a pantalla completa"
        onClick={onOpenExpanded}
      >
        <div
          className={isPlaying && !coverUrl ? "cover-placeholder is-playing" : "cover-placeholder"}
          aria-hidden="true"
          style={{
            background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.coverEnd})`,
          }}
        >
          {coverUrl ? (
            <img src={coverUrl} alt="" />
          ) : (
            <IconDisc size={24} />
          )}
        </div>
        <div className="now-playing-info" aria-live="polite">
          <strong>{title}</strong>
          <span>{artist}</span>
          {!isAudius && player.sourceKind === "offline" && <span className="offline-badge">Disponible sin conexión</span>}
        </div>
      </button>
      <div className="player-controls">
        <div className="control-buttons">
          <button
            className={!isAudius && player.shuffle ? "icon-button active-control" : "icon-button"}
            aria-label="Alternar reproducción aleatoria"
            aria-pressed={!isAudius && player.shuffle}
            disabled={isAudius}
            onClick={() => playerStore.setShuffle(!player.shuffle)}
          >
            <IconShuffle size={18} />
          </button>
          <button
            className="icon-button"
            aria-label="Pista anterior"
            onClick={() => (isAudius ? audiusPlayer.previousTrack() : playerStore.previousTrack())}
          >
            <IconPrev size={20} />
          </button>
          <button
            className="play-button"
            aria-label={isPlaying ? "Pausar" : "Reproducir"}
            onClick={() => (isAudius ? audiusPlayer.togglePlayback() : playerStore.togglePlayback())}
          >
            {isPlaying ? <IconPause size={20} /> : <IconPlay size={20} />}
          </button>
          <button
            className="icon-button"
            aria-label="Pista siguiente"
            onClick={() => (isAudius ? audiusPlayer.nextTrack() : playerStore.nextTrack())}
          >
            <IconNext size={20} />
          </button>
          <button
            className={!isAudius && player.repeatMode !== "off" ? "icon-button active-control" : "icon-button"}
            aria-label={`Repetir: ${player.repeatMode}`}
            disabled={isAudius}
            onClick={() => playerStore.cycleRepeatMode()}
          >
            {player.repeatMode === "one" ? <IconRepeatOne size={18} /> : <IconRepeat size={18} />}
          </button>
        </div>
        <div className="progress-controls">
          <span>{formatTime(currentTime)}</span>
          <input
            type="range"
            aria-label="Progreso de reproducción"
            min="0"
            max={Math.max(duration, 0.1)}
            step="0.1"
            value={Math.min(currentTime, duration)}
            style={{
              background: `linear-gradient(to right, var(--sv-accent) ${progressPercent}%, rgb(255 255 255 / 16%) ${progressPercent}%)`,
            }}
            onChange={(event) => {
              const nextTime = Number(event.currentTarget.value);
              if (isAudius) {
                audiusPlayer.seek(nextTime);
              } else {
                playerStore.seek(nextTime);
              }
            }}
          />
          <span>{formatTime(duration)}</span>
        </div>
        {error && (
          <span className="player-error" role="alert">
            {error === "OFFLINE_TRACK_UNAVAILABLE"
              ? "Esta pista no está descargada y no hay conexión. Mantuvimos tu cola."
              : "No se pudo reproducir la pista. Puedes volver a intentarlo."}
          </span>
        )}
        {!error && !isAudius && player.storageError && (
          <span className="player-error" role="status">
            No se pudo restaurar todo el estado offline. Revisa las descargas.
          </span>
        )}
      </div>
      <div className="player-extras">
        {sleepRemainingSeconds !== null && (
          <span className="sleep-pill" aria-live="polite" title="Temporizador de apagado activo">
            <IconTimer size={14} />
            {Math.ceil(sleepRemainingSeconds / 60)}m
          </span>
        )}
        <button
          className={equalizerEnabled ? "icon-button active-control" : "icon-button"}
          aria-label="Abrir ecualizador"
          onClick={onOpenEqualizer}
        >
          <IconSliders size={18} />
        </button>
        <button className="icon-button" aria-label="Expandir reproductor" onClick={onOpenExpanded}>
          <IconExpand size={17} />
        </button>
        <button className="icon-button queue-toggle" aria-label="Mostrar cola y letras" onClick={onTogglePanel}>
          <IconQueue size={19} />
        </button>
        <button
          className="icon-button"
          aria-label={muted ? "Activar sonido" : "Silenciar"}
          onClick={() => (isAudius ? audiusPlayer.toggleMute() : playerStore.toggleMute())}
        >
          {muted || volume === 0 ? <IconVolumeMute size={18} /> : <IconVolume size={18} />}
        </button>
        <input
          className="volume-control"
          type="range"
          aria-label="Volumen"
          min="0"
          max="1"
          step="0.05"
          value={muted ? 0 : volume}
          onChange={(event) => {
            const nextVol = Number(event.currentTarget.value);
            if (isAudius) {
              audiusPlayer.setVolume(nextVol);
            } else {
              playerStore.setVolume(nextVol);
            }
          }}
        />
      </div>
    </footer>
  );
}

export default function App() {
  const [pathname, navigate] = usePathname();
  const [panelOpen, setPanelOpen] = useState(false);
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [equalizerOpen, setEqualizerOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const fadeStartVolumeRef = useRef<number | null>(null);
  const equalizer = useEqualizerStore();
  const offline = useOfflineStore();
  const audiusPlayer = getAudiusPlayer();
  const audiusState = useSyncExternalStore(
    audiusPlayer.subscribe,
    audiusPlayer.getSnapshot,
    audiusPlayer.getSnapshot,
  );

  useEffect(() => {
    void getAuthService().initialize();
  }, []);

  useEffect(() => installPlayerShortcuts(window, {
    togglePlayback: () => playerStore.togglePlayback(),
    seekBy: (seconds) => playerStore.seekBy(seconds),
    changeVolumeBy: (amount) => playerStore.changeVolumeBy(amount),
    toggleMute: () => playerStore.toggleMute(),
    cycleRepeatMode: () => playerStore.cycleRepeatMode(),
  }), []);

  useEffect(() => {
    if (sleepEndAt === null) {
      return undefined;
    }
    const FADE_WINDOW_MS = 10_000;
    const timer = window.setInterval(() => {
      const current = Date.now();
      const remainingMs = sleepEndAt - current;
      setNowMs(current);
      if (remainingMs <= 0) {
        playerStore.pause();
        getAudiusPlayer().pause();
        if (fadeStartVolumeRef.current !== null) {
          playerStore.setVolume(fadeStartVolumeRef.current);
          getAudiusPlayer().setVolume(fadeStartVolumeRef.current);
          fadeStartVolumeRef.current = null;
        }
        setSleepEndAt(null);
      } else if (remainingMs <= FADE_WINDOW_MS) {
        if (fadeStartVolumeRef.current === null) {
          const audiusSnap = getAudiusPlayer().getSnapshot();
          fadeStartVolumeRef.current = audiusSnap.track ? audiusSnap.volume : playerStore.getSnapshot().volume;
        }
        const ratio = Math.max(0, remainingMs / FADE_WINDOW_MS);
        const nextVol = Number((fadeStartVolumeRef.current * ratio).toFixed(3));
        playerStore.setVolume(nextVol);
        getAudiusPlayer().setVolume(nextVol);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [sleepEndAt]);

  const sleepRemainingSeconds = sleepEndAt === null
    ? null
    : Math.max(0, (sleepEndAt - nowMs) / 1000);

  const handleSetSleepTimer = (minutes: number): void => {
    if (fadeStartVolumeRef.current !== null) {
      playerStore.setVolume(fadeStartVolumeRef.current);
      fadeStartVolumeRef.current = null;
    }
    if (minutes <= 0) {
      setSleepEndAt(null);
      return;
    }
    const current = Date.now();
    setNowMs(current);
    setSleepEndAt(current + minutes * 60_000);
  };

  return (
    <div className={panelOpen ? "app-shell panel-visible" : "app-shell"}>
      <nav className="sidebar" aria-label="Navegación principal">
        <RouteLink href="/" navigate={navigate}>
          <span className="brand-mark" aria-hidden="true">
            <SoundVaultLogo size={34} />
          </span>
          <span className="brand-name">SoundVault</span>
        </RouteLink>
        <div className="nav-links">
          {navigation.map(({ href, label, Icon }) => {
            const isActive = pathname === href;
            return (
              <RouteLink
                href={href}
                navigate={navigate}
                key={href}
              >
                <span className={isActive ? "nav-item is-active" : "nav-item"} aria-current={isActive ? "page" : undefined}>
                  <Icon size={20} />
                  <span className="nav-label">{label}</span>
                </span>
              </RouteLink>
            );
          })}
        </div>
        <button
          type="button"
          className="sidebar-feedback-btn"
          onClick={() => setFeedbackOpen(true)}
        >
          Feedback y soporte
        </button>
      </nav>
      <main className={panelOpen ? "main-content with-panel" : "main-content"}>
        {!offline.isOnline && (
          <p className="network-banner" role="status">
            <IconWifiOff size={16} />
            <span>Sin conexión. Las pistas descargadas y verificadas siguen disponibles.</span>
          </p>
        )}
        <MainRoute pathname={pathname} navigate={navigate} />
      </main>
      {panelOpen && <QueuePanel onClose={() => setPanelOpen(false)} />}
      <BottomPlayer
        onTogglePanel={() => setPanelOpen((open) => !open)}
        onOpenExpanded={() => setExpandedOpen(true)}
        onOpenEqualizer={() => setEqualizerOpen(true)}
        equalizerEnabled={equalizer.enabled}
        sleepRemainingSeconds={sleepRemainingSeconds}
        audius={audiusState}
      />
      <NowPlayingSheet
        open={expandedOpen}
        onClose={() => setExpandedOpen(false)}
        onNavigate={navigate}
        sleepRemainingSeconds={sleepRemainingSeconds}
        onSetSleepTimer={handleSetSleepTimer}
        onOpenEqualizer={() => setEqualizerOpen(true)}
        equalizerEnabled={equalizer.enabled}
        audiusState={audiusState}
      />
      <EqualizerSheet
        open={equalizerOpen}
        onClose={() => setEqualizerOpen(false)}
      />
      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
      />
    </div>
  );
}
