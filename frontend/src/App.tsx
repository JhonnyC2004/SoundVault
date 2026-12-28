import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { getAudiusPlayer, type AudiusPlayerState } from "./audio/audius-player";
import { getLocalFilePlayer, type LocalPlayerState } from "./audio/local-file-player";
import {
  getPlaybackCoordinator,
  type ActivePlaybackSource,
} from "./audio/playback-coordinator";
import ActionMenu from "./components/ActionMenu";
import AddToPlaylistSheet from "./components/AddToPlaylistSheet";
import AlbumView from "./components/AlbumView";
import ArtistView from "./components/ArtistView";
import ConfirmDialog from "./components/ConfirmDialog";
import DiscoverSection from "./components/DiscoverSection";
import DownloadsView from "./components/DownloadsView";
import EqualizerSheet from "./components/EqualizerSheet";
import FavoritesView from "./components/FavoritesView";
import FeedbackModal from "./components/FeedbackModal";
import HelpModal, { OPEN_HELP_EVENT } from "./components/HelpModal";
import {
  IconChevronDown,
  IconChevronUp,
  IconDisc,
  IconDownload,
  IconGrid,
  IconHeart,
  IconHeartFilled,
  IconHelpCircle,
  IconHome,
  IconLibrary,
  IconList,
  IconListPlus,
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
  IconVolume,
  IconVolumeMute,
  IconWifiOff,
  IconX,
  SoundVaultLogo,
} from "./components/Icons";
import LocalAudioView from "./components/LocalAudioView";
import OfflineDownloadButton from "./components/OfflineDownloadButton";
import LoginView from "./components/LoginView";
import LyricsView from "./components/LyricsView";
import NowPlayingSheet from "./components/NowPlayingSheet";
import PlaylistImportView from "./components/PlaylistImportView";
import { LibraryView, PlaylistDetailView } from "./components/PlaylistViews";
import RecentHistory from "./components/RecentHistory";
import RouteLink from "./components/RouteLink";
import SearchView from "./components/SearchView";
import ShortcutsModal from "./components/ShortcutsModal";
import SyncedLyricsPanel from "./components/SyncedLyricsPanel";
import ToastHost from "./components/ToastHost";
import TrackRow from "./components/TrackRow";
import { useAccessibleDialog } from "./hooks/useAccessibleDialog";
import type { PublicTrack } from "./schemas/track";
import { getAuthService } from "./services/auth-service";
import { getCatalogService } from "./services/catalog-service";
import { installPlayerShortcuts } from "./services/keyboard-shortcuts";
import { useAuthStore } from "./stores/authStore";
import { useEqualizerStore } from "./stores/equalizerStore";
import { getFavoritesStore, useFavoritesStore } from "./stores/favoritesStore";
import { getOfflineStore, useOfflineStore } from "./stores/offlineStore";
import { playerStore, usePlayerStore } from "./stores/playerStore";
import { showToast } from "./stores/toastStore";
import { deriveAmbientPalette } from "./utils/artwork-palette";
import { groupOfflineTracksByAlbum } from "./utils/offline-albums";
import { formatPlaybackError, formatRepeatMode } from "./utils/labels";
import { getOpenModalCount } from "./utils/modal-manager";
import { handleTabListKeyDown } from "./utils/tablist";

const navigation = [
  { href: "/", label: "Inicio", Icon: IconHome },
  { href: "/search", label: "Buscar", Icon: IconSearch },
  { href: "/library", label: "Biblioteca", Icon: IconLibrary },
  { href: "/favorites", label: "Favoritos", Icon: IconHeart },
  { href: "/downloads", label: "Descargas", Icon: IconDownload },
];

type SidePanelTab = "queue" | "lyrics";
const PANEL_TABS: readonly SidePanelTab[] = ["queue", "lyrics"];

function usePathname(): [string, (path: string) => void] {
  const [pathname, setPathname] = useState(window.location.pathname);

  useEffect(() => {
    const handlePopState = (): void => {
      setPathname(window.location.pathname);
      window.scrollTo({ top: 0, behavior: "auto" });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = (path: string): void => {
    if (path !== window.location.pathname) {
      window.history.pushState(null, "", path);
      setPathname(path);
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  };
  return [pathname, navigate];
}

function resolveRouteTitle(pathname: string): string {
  if (pathname === "/") {
    return "Inicio";
  }
  if (pathname === "/search") {
    return "Buscar";
  }
  if (pathname === "/library") {
    return "Biblioteca";
  }
  if (pathname === "/import") {
    return "Importar playlist";
  }
  if (pathname === "/local") {
    return "Música local";
  }
  if (pathname === "/favorites") {
    return "Favoritos";
  }
  if (pathname === "/downloads") {
    return "Descargas offline";
  }
  if (pathname === "/login") {
    return "Tu cuenta";
  }
  if (pathname.startsWith("/playlists/")) {
    return "Playlist";
  }
  if (pathname.startsWith("/artists/")) {
    return "Artista";
  }
  if (pathname.startsWith("/albums/")) {
    return "Álbum";
  }
  return "SoundVault";
}

function isNavHrefActive(pathname: string, href: string): boolean {
  if (pathname === href) {
    return true;
  }
  if (href === "/library") {
    return pathname.startsWith("/playlists/") || pathname === "/import" || pathname === "/local";
  }
  if (href === "/") {
    return pathname.startsWith("/artists/") || pathname.startsWith("/albums/");
  }
  return false;
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function resolveActiveSource(
  activeSource: ActivePlaybackSource | null,
  hasCatalog: boolean,
  hasAudius: boolean,
  hasLocal: boolean,
  clearedSource: ActivePlaybackSource | null = null,
): ActivePlaybackSource | "none" {
  if (activeSource === "audius" && hasAudius) {
    return "audius";
  }
  if (activeSource === "local" && hasLocal) {
    return "local";
  }
  if (activeSource === "catalog" && hasCatalog) {
    return "catalog";
  }
  if (clearedSource !== null) {
    return clearedSource;
  }
  if (hasCatalog) {
    return "catalog";
  }
  if (hasAudius) {
    return "audius";
  }
  if (hasLocal) {
    return "local";
  }
  return "none";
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
  const [layout, setLayout] = useState<"list" | "grid">(() => {
    try {
      return window.localStorage.getItem("sv.catalogLayout") === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });
  const [retryKey, setRetryKey] = useState(0);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<PublicTrack | null>(null);
  const player = usePlayerStore();
  const auth = useAuthStore();
  const favorites = useFavoritesStore();

  const updateLayout = (next: "list" | "grid"): void => {
    setLayout(next);
    try {
      window.localStorage.setItem("sv.catalogLayout", next);
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  };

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
  }, [retryKey]);

  return (
    <section aria-labelledby="catalog-heading">
      <div className="section-heading">
        <h1 id="catalog-heading">Inicio</h1>
      </div>
      {loading && (
        <div className="skeleton-list" role="status" aria-label="Cargando catálogo">
          <div className="skeleton-row" />
          <div className="skeleton-row" />
          <div className="skeleton-row" />
          <div className="skeleton-row" />
        </div>
      )}
      {error && (
        <div className="notice notice-error notice-with-action" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setRetryKey((prev) => prev + 1)}
          >
            Reintentar
          </button>
        </div>
      )}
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
      {!loading && !error && tracks.length > 0 && (
        <div className="collection-heading">
          <h2>
            {usingOfflineCatalog
              ? `Pistas disponibles offline (${tracks.length})`
              : "Todas las pistas"}
          </h2>
          <div className="layout-toggle" role="group" aria-label="Vista del catálogo">
            <button
              type="button"
              className={layout === "list" ? "layout-toggle-btn active" : "layout-toggle-btn"}
              aria-label="Vista de lista"
              aria-pressed={layout === "list"}
              onClick={() => updateLayout("list")}
            >
              <IconList size={17} />
            </button>
            <button
              type="button"
              className={layout === "grid" ? "layout-toggle-btn active" : "layout-toggle-btn"}
              aria-label="Vista de cuadrícula"
              aria-pressed={layout === "grid"}
              onClick={() => updateLayout("grid")}
            >
              <IconGrid size={17} />
            </button>
          </div>
        </div>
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
              navigate={onNavigate}
              showAddToQueue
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
                  {track.coverUrl ? (
                    <img src={track.coverUrl} alt="" loading="lazy" />
                  ) : (
                    <IconDisc size={44} className="catalog-card-disc" />
                  )}
                  <button
                    type="button"
                    className="catalog-card-play"
                    aria-label={isPlayingCurrent ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
                    onClick={() => {
                      if (isCurrent) {
                        playerStore.togglePlayback();
                        return;
                      }
                      void playerStore.play(track).catch((playError: unknown) => {
                        console.error("Track playback failed.", playError);
                        showToast("No se pudo reproducir la pista.");
                      });
                    }}
                  >
                    {isPlayingCurrent ? <IconPause size={20} /> : <IconPlay size={20} />}
                  </button>
                </div>
                <RouteLink
                  href={track.album ? `/albums/${track.album.id}` : `/artists/${track.artist.id}`}
                  navigate={onNavigate}
                  className="catalog-card-title catalog-card-title-link"
                >
                  <strong>{track.title}</strong>
                </RouteLink>
                <span className="catalog-card-sub">
                  {track.artist.name}
                  {track.album ? ` · ${track.album.title}` : ""}
                </span>
                <div className="catalog-card-actions">
                  {auth.status === "authenticated" && (() => {
                    const isFav = favorites.ids.has(track.id);
                    return (
                      <button
                        type="button"
                        className={isFav ? "icon-button active-control" : "icon-button"}
                        aria-label={isFav ? `Quitar ${track.title} de favoritos` : `Añadir ${track.title} a favoritos`}
                        aria-pressed={isFav}
                        disabled={favorites.pendingIds.has(track.id)}
                        onClick={() => void getFavoritesStore().toggle(track.id).catch(() => {
                          showToast("No se pudo actualizar favoritos.");
                        })}
                      >
                        {isFav ? <IconHeartFilled size={18} /> : <IconHeart size={18} />}
                      </button>
                    );
                  })()}
                  <OfflineDownloadButton track={track} />
                  <ActionMenu
                    label={`Más acciones para ${track.title}`}
                    items={[
                      ...(auth.status === "authenticated"
                        ? [{
                            id: "add-to-playlist",
                            label: "Añadir a una playlist",
                            icon: <IconListPlus size={16} />,
                            onSelect: () => setPlaylistTargetTrack(track),
                          }]
                        : []),
                      {
                        id: "add-to-queue",
                        label: "Añadir a la cola",
                        icon: <IconPlus size={16} />,
                        onSelect: () => {
                          playerStore.addToQueue(track);
                          showToast(`Añadida a la cola: ${track.title}`);
                        },
                      },
                    ]}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {playlistTargetTrack && (
        <AddToPlaylistSheet
          open={playlistTargetTrack !== null}
          track={playlistTargetTrack}
          onClose={() => setPlaylistTargetTrack(null)}
        />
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
    return <DownloadsView navigate={navigate} />;
  }
  if (pathname === "/login") {
    return <LoginView navigate={navigate} />;
  }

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

  return (
    <section>
      <h1>Página no encontrada</h1>
      <p className="section-description">
        La ruta solicitada no existe o fue movida.
      </p>
      <RouteLink href="/" navigate={navigate} className="button button-secondary">
        Volver al inicio
      </RouteLink>
    </section>
  );
}

function useIsCompactPanel(): boolean {
  const [compact, setCompact] = useState<boolean>(() => (
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 1000px)").matches
      : false
  ));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const query = window.matchMedia("(max-width: 1000px)");
    const onChange = (event: MediaQueryListEvent): void => setCompact(event.matches);
    setCompact(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return compact;
}

function QueuePanel({
  onClose,
  onNavigate,
  activeSource,
  clearedSource,
  onQueueCleared,
  audiusState: audius,
  localState: local,
}: {
  onClose: () => void;
  onNavigate: (path: string) => void;
  activeSource: ActivePlaybackSource | null;
  clearedSource: ActivePlaybackSource | null;
  onQueueCleared: (source: ActivePlaybackSource) => void;
  audiusState: AudiusPlayerState;
  localState: LocalPlayerState;
}) {
  const player = usePlayerStore();
  const audiusPlayer = getAudiusPlayer();
  const localPlayer = getLocalFilePlayer();
  const isCompactPanel = useIsCompactPanel();
  const drawerRef = useAccessibleDialog({ open: isCompactPanel, onClose });
  const [tab, setTab] = useState<SidePanelTab>("queue");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const resolvedSource = resolveActiveSource(
    activeSource,
    player.track !== null,
    audius.track !== null,
    local.track !== null,
    clearedSource,
  );
  const isAudius = resolvedSource === "audius";
  const isLocal = resolvedSource === "local";
  const currentQueueLength = isAudius
    ? audius.queue.length
    : isLocal
      ? local.tracks.length
      : player.queue.length;

  const executeClearQueue = (): void => {
    setConfirmClearOpen(false);
    if (isAudius) {
      audiusPlayer.clearQueue();
      onQueueCleared("audius");
      showToast("Cola de Audius vaciada.");
    } else if (isLocal) {
      localPlayer.clearQueue();
      onQueueCleared("local");
      showToast("Lista local vaciada.");
    } else {
      playerStore.clearQueue();
      onQueueCleared("catalog");
      showToast("Cola vaciada.");
    }
  };

  const requestClearQueue = (): void => {
    if (currentQueueLength >= 2) {
      setConfirmClearOpen(true);
    } else {
      executeClearQueue();
    }
  };

  const panelContent = (
    <aside
      ref={isCompactPanel ? drawerRef : undefined}
      tabIndex={isCompactPanel ? -1 : undefined}
      role={isCompactPanel ? "dialog" : undefined}
      aria-modal={isCompactPanel ? "true" : undefined}
      className="side-panel"
      aria-label="Panel del reproductor"
    >
      <div className="panel-heading">
        <div
          className="panel-tabs"
          role="tablist"
          aria-label="Panel lateral"
          onKeyDown={(event) => handleTabListKeyDown(event, PANEL_TABS, tab, setTab)}
        >
          <button
            type="button"
            id="panel-tab-queue"
            role="tab"
            aria-selected={tab === "queue"}
            aria-controls="panel-content-queue"
            tabIndex={tab === "queue" ? 0 : -1}
            className={tab === "queue" ? "panel-tab active" : "panel-tab"}
            onClick={() => setTab("queue")}
          >
            Cola
          </button>
          <button
            type="button"
            id="panel-tab-lyrics"
            role="tab"
            aria-selected={tab === "lyrics"}
            aria-controls="panel-content-lyrics"
            tabIndex={tab === "lyrics" ? 0 : -1}
            className={tab === "lyrics" ? "panel-tab active" : "panel-tab"}
            onClick={() => setTab("lyrics")}
          >
            Letras
          </button>
        </div>
        <button type="button" className="icon-button" aria-label="Cerrar panel" onClick={onClose}>
          <IconX size={18} />
        </button>
      </div>
      {tab === "queue" ? (
        <div
          id="panel-content-queue"
          role="tabpanel"
          aria-labelledby="panel-tab-queue"
          className="queue-content"
        >
          {isAudius ? (
            <>
              <div className="queue-panel-header">
                <h2>Siguiente en Audius ({audius.queue.length})</h2>
                {audius.queue.length > 0 && (
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    onClick={requestClearQueue}
                  >
                    Vaciar cola
                  </button>
                )}
              </div>
              {audius.queue.length === 0 && <p className="empty-state">La cola está vacía.</p>}
              <ol className="queue-list">
                {audius.queue.map((item, index) => (
                  <li
                    className={index === audius.currentIndex ? "queue-entry current" : "queue-entry"}
                    key={item.id}
                  >
                    <button
                      type="button"
                      className="queue-track"
                      aria-current={index === audius.currentIndex ? "true" : undefined}
                      onClick={() => audiusPlayer.playFromQueue(audius.queue, index)}
                    >
                      <strong>{item.title}</strong>
                      <span>{item.artist}</span>
                    </button>
                    <div className="queue-actions">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover ${item.title} arriba`}
                        disabled={index === 0}
                        onClick={() => audiusPlayer.moveQueueEntry(index, index - 1)}
                      >
                        <IconChevronUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover ${item.title} abajo`}
                        disabled={index === audius.queue.length - 1}
                        onClick={() => audiusPlayer.moveQueueEntry(index, index + 1)}
                      >
                        <IconChevronDown size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${item.title} de la cola`}
                        onClick={() => {
                          audiusPlayer.removeFromQueue(item.id);
                          showToast(`Quitada de la cola: ${item.title}`, {
                            action: {
                              label: "Deshacer",
                              onAction: () => {
                                audiusPlayer.addToQueue(item);
                                showToast(`Restaurada en la cola: ${item.title}`);
                              },
                            },
                          });
                        }}
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          ) : isLocal ? (
            <>
              <div className="queue-panel-header">
                <h2>Lista local ({local.tracks.length})</h2>
                {local.tracks.length > 0 && (
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    onClick={requestClearQueue}
                  >
                    Vaciar cola
                  </button>
                )}
              </div>
              {local.tracks.length === 0 && <p className="empty-state">La lista local está vacía.</p>}
              <ol className="queue-list">
                {local.tracks.map((item, index) => (
                  <li
                    className={item.id === local.activeTrackId ? "queue-entry current" : "queue-entry"}
                    key={item.id}
                  >
                    <button
                      type="button"
                      className="queue-track"
                      aria-current={item.id === local.activeTrackId ? "true" : undefined}
                      onClick={() => localPlayer.playTrack(item)}
                    >
                      <strong>{item.title}</strong>
                      <span>{item.artist}</span>
                    </button>
                    <div className="queue-actions">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover ${item.title} arriba`}
                        disabled={index === 0}
                        onClick={() => localPlayer.moveTrack(index, index - 1)}
                      >
                        <IconChevronUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover ${item.title} abajo`}
                        disabled={index === local.tracks.length - 1}
                        onClick={() => localPlayer.moveTrack(index, index + 1)}
                      >
                        <IconChevronDown size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${item.title} de la lista`}
                        onClick={() => {
                          localPlayer.removeTrack(item.id);
                          showToast(`Quitada de la lista local: ${item.title}`);
                        }}
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <div className="queue-panel-header">
                <h2>Siguiente en la cola</h2>
                {player.queue.length > 0 && (
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    onClick={requestClearQueue}
                  >
                    Vaciar cola
                  </button>
                )}
              </div>
              {player.queue.length === 0 && <p className="empty-state">La cola está vacía.</p>}
              <ol className="queue-list">
                {player.queue.map((entry, index) => (
                  <li
                    className={entry.entryId === player.currentEntryId ? "queue-entry current" : "queue-entry"}
                    key={entry.entryId}
                  >
                    <button
                      type="button"
                      className="queue-track"
                      aria-current={entry.entryId === player.currentEntryId ? "true" : undefined}
                      onClick={() => {
                        void playerStore.playEntry(entry.entryId).catch((error: unknown) => {
                          console.error("Queue playback failed.", error);
                          showToast("No se pudo reproducir la pista de la cola.");
                        });
                      }}
                    >
                      <strong>{entry.track.title}</strong>
                      <span>{entry.track.artist.name}</span>
                    </button>
                    <div className="queue-actions">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover ${entry.track.title} arriba`}
                        disabled={index === 0}
                        onClick={() => playerStore.moveQueueEntry(entry.entryId, index - 1)}
                      >
                        <IconChevronUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Mover ${entry.track.title} abajo`}
                        disabled={index === player.queue.length - 1}
                        onClick={() => playerStore.moveQueueEntry(entry.entryId, index + 1)}
                      >
                        <IconChevronDown size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${entry.track.title} de la cola`}
                        onClick={() => {
                          const removedTrack = entry.track;
                          void playerStore.removeFromQueue(entry.entryId).then(() => {
                            showToast(`Quitada de la cola: ${removedTrack.title}`, {
                              action: {
                                label: "Deshacer",
                                onAction: () => {
                                  playerStore.addToQueue(removedTrack);
                                  showToast(`Restaurada en la cola: ${removedTrack.title}`);
                                },
                              },
                            });
                          }).catch((error: unknown) => {
                            console.error("Queue update failed.", error);
                            showToast("No se pudo actualizar la cola.");
                          });
                        }}
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      ) : (
        <div
          id="panel-content-lyrics"
          role="tabpanel"
          aria-labelledby="panel-tab-lyrics"
          className="queue-content side-lyrics-content"
        >
          {isAudius ? (
            <div className="lyrics-empty">
              <h3>Letras no disponibles</h3>
              <p>Las letras sincronizadas aplican a pistas del catálogo y archivos locales con <code>.lrc</code>.</p>
            </div>
          ) : isLocal && local.track?.lyricsContent ? (
            <SyncedLyricsPanel
              compact
              content={local.track.lyricsContent}
              format={local.track.lyricsFormat ?? "PLAIN"}
              currentTime={local.currentTime}
              onSeek={(sec) => localPlayer.seek(sec)}
              ariaLabel="Letras de la pista local"
            />
          ) : isLocal ? (
            <div className="lyrics-empty">
              <h3>Sin letras cargadas</h3>
              <p>Abre Música local para adjuntar un archivo <code>.lrc</code>.</p>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => onNavigate("/local")}
              >
                Abrir Música local
              </button>
            </div>
          ) : (
            <LyricsView track={player.track} compact />
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmClearOpen}
        title="¿Vaciar la cola?"
        message={`Se quitarán las ${currentQueueLength} pistas de la cola actual y se detendrá la reproducción.`}
        confirmLabel="Vaciar cola"
        danger
        onConfirm={executeClearQueue}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </aside>
  );

  if (isCompactPanel) {
    return createPortal(
      <div
        className="side-panel-backdrop"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
      >
        {panelContent}
      </div>,
      document.body,
    );
  }

  return panelContent;
}

function BottomPlayer({
  panelOpen,
  onTogglePanel,
  onOpenExpanded,
  onOpenEqualizer,
  onCancelSleepTimer,
  equalizerEnabled,
  sleepRemainingSeconds,
  activeSource,
  clearedSource,
  audius,
  local,
}: {
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOpenExpanded: () => void;
  onOpenEqualizer: () => void;
  onCancelSleepTimer: () => void;
  equalizerEnabled: boolean;
  sleepRemainingSeconds: number | null;
  activeSource: ActivePlaybackSource | null;
  clearedSource: ActivePlaybackSource | null;
  audius: AudiusPlayerState;
  local: LocalPlayerState;
}) {
  const player = usePlayerStore();
  const auth = useAuthStore();
  const favorites = useFavoritesStore();
  const audiusPlayer = getAudiusPlayer();
  const localPlayer = getLocalFilePlayer();

  const resolvedSource = resolveActiveSource(
    activeSource,
    player.track !== null,
    audius.track !== null,
    local.track !== null,
    clearedSource,
  );
  const isAudius = resolvedSource === "audius" && audius.track !== null;
  const isLocal = resolvedSource === "local" && local.track !== null;
  const isCatalog = resolvedSource === "catalog" && player.track !== null;
  const hasActiveTrack = isAudius || isLocal || isCatalog;

  const title = isAudius
    ? audius.track!.title
    : isLocal
      ? local.track!.title
      : (player.track?.title ?? "Selecciona una pista");
  const artist = isAudius
    ? audius.track!.artist
    : isLocal
      ? local.track!.artist
      : (player.track?.artist.name ?? "SoundVault");
  const coverUrl = isAudius
    ? audius.track!.artworkUrl
    : isLocal
      ? (local.track!.coverUrl ?? null)
      : (player.track?.coverUrl ?? null);
  const isPlaying = isAudius ? audius.isPlaying : isLocal ? local.isPlaying : player.isPlaying;
  const isLoading = isAudius ? audius.isLoading : isCatalog ? player.isLoading : false;
  const currentTime = isAudius ? audius.currentTime : isLocal ? local.currentTime : player.currentTime;
  const duration = isAudius
    ? (audius.duration || audius.track!.durationSeconds)
    : isLocal
      ? local.duration
      : (player.duration || (player.track?.durationMs ?? 0) / 1000);
  const volume = isAudius ? audius.volume : isLocal ? local.volume : player.volume;
  const muted = isAudius ? audius.muted : isLocal ? local.muted : player.muted;
  const error = isAudius ? audius.error : isLocal ? local.error : player.error;
  const seed = isAudius
    ? (audius.track!.artist || audius.track!.title)
    : isLocal
      ? (local.track!.album ?? local.track!.artist ?? local.track!.title)
      : (player.track?.album?.title ?? player.track?.artist.name ?? player.track?.title ?? "soundvault");
  const palette = deriveAmbientPalette(seed);
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleTogglePlay = (): void => {
    if (isAudius) {
      audiusPlayer.togglePlayback();
    } else if (isLocal) {
      localPlayer.togglePlayback();
    } else {
      playerStore.togglePlayback();
    }
  };

  const handlePrev = (): void => {
    if (isAudius) {
      audiusPlayer.previousTrack();
    } else if (isLocal) {
      localPlayer.previousTrack();
    } else {
      playerStore.previousTrack();
    }
  };

  const handleNext = (): void => {
    if (isAudius) {
      audiusPlayer.nextTrack();
    } else if (isLocal) {
      localPlayer.nextTrack();
    } else {
      playerStore.nextTrack();
    }
  };

  const handleRetryPlayback = (): void => {
    if (isAudius && audius.track) {
      audiusPlayer.togglePlayback();
    } else if (isLocal && local.track) {
      localPlayer.togglePlayback();
    } else if (player.track) {
      void playerStore.play(player.track).catch(() => undefined);
    }
  };

  return (
    <footer
      className={hasActiveTrack ? "bottom-player" : "bottom-player is-empty"}
      aria-label="Reproductor"
    >
      <div className="mini-progress-bar" aria-hidden="true">
        <div
          className="mini-progress-fill"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      <button
        type="button"
        className="now-playing now-playing-trigger"
        disabled={!hasActiveTrack}
        aria-label={hasActiveTrack
          ? "Expandir reproductor a pantalla completa"
          : "Selecciona una pista para expandir el reproductor"}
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
          <span>
            {isLoading ? `${artist} · Cargando…` : artist}
            {sleepRemainingSeconds !== null && (
              <span className="mobile-sleep-badge"> · {Math.ceil(sleepRemainingSeconds / 60)}m</span>
            )}
          </span>
          {isCatalog && player.sourceKind === "offline" && (
            <span className="offline-badge">Disponible sin conexión</span>
          )}
          {isLocal && <span className="offline-badge">Archivo local</span>}
        </div>
        <span className="mini-expand-cue" aria-hidden="true">
          <IconChevronUp size={16} />
        </span>
      </button>
      <div className="player-controls">
        <div className="control-buttons">
          <button
            type="button"
            className={isCatalog && player.shuffle ? "icon-button active-control" : "icon-button"}
            aria-label="Alternar reproducción aleatoria"
            aria-pressed={isCatalog && player.shuffle}
            title={isCatalog ? "Reproducción aleatoria" : "Disponible solo en el catálogo de SoundVault"}
            disabled={!isCatalog}
            onClick={() => playerStore.setShuffle(!player.shuffle)}
          >
            <IconShuffle size={18} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Pista anterior"
            disabled={!hasActiveTrack}
            onClick={handlePrev}
          >
            <IconPrev size={20} />
          </button>
          <button
            type="button"
            className="play-button"
            aria-label={isLoading ? "Cargando pista" : isPlaying ? "Pausar" : "Reproducir"}
            aria-busy={isLoading || undefined}
            disabled={!hasActiveTrack}
            onClick={handleTogglePlay}
          >
            {isPlaying ? <IconPause size={20} /> : <IconPlay size={20} />}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Pista siguiente"
            disabled={!hasActiveTrack}
            onClick={handleNext}
          >
            <IconNext size={20} />
          </button>
          <button
            type="button"
            className={isCatalog && player.repeatMode !== "off" ? "icon-button active-control" : "icon-button"}
            aria-label={`Repetir: ${formatRepeatMode(player.repeatMode)}`}
            title={isCatalog
              ? `Repetir: ${formatRepeatMode(player.repeatMode)}`
              : "Disponible solo en el catálogo de SoundVault"}
            disabled={!isCatalog}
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
            disabled={!hasActiveTrack}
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
              } else if (isLocal) {
                localPlayer.seek(nextTime);
              } else {
                playerStore.seek(nextTime);
              }
            }}
          />
          <span>{formatTime(duration)}</span>
        </div>
        {error && (
          <span className="player-error player-error-row" role="alert">
            <span>{formatPlaybackError(error)}</span>
            <button
              type="button"
              className="player-error-retry"
              onClick={handleRetryPlayback}
            >
              Reintentar
            </button>
          </span>
        )}
        {!error && isCatalog && player.storageError && (
          <span className="player-error" role="status">
            No se pudo restaurar todo el estado offline. Revisa las descargas.
          </span>
        )}
      </div>
      <div className="player-extras">
        {sleepRemainingSeconds !== null && (
          <button
            type="button"
            className="sleep-pill"
            aria-label={`Temporizador activo (${Math.ceil(sleepRemainingSeconds / 60)} min). Clic para cancelar`}
            title="Cancelar temporizador de apagado"
            onClick={onCancelSleepTimer}
          >
            <IconTimer size={14} />
            {Math.ceil(sleepRemainingSeconds / 60)}m
            <IconX size={12} />
          </button>
        )}
        <button
          type="button"
          className={equalizerEnabled ? "icon-button active-control" : "icon-button"}
          aria-label="Abrir ecualizador y transiciones"
          title="Ecualizador y transiciones"
          onClick={onOpenEqualizer}
        >
          <IconSliders size={18} />
        </button>
        {isCatalog && player.track && auth.status === "authenticated" && (() => {
          const trackId = player.track!.id;
          const isFav = favorites.ids.has(trackId);
          return (
            <button
              type="button"
              className={isFav ? "icon-button active-control" : "icon-button"}
              aria-label={isFav ? "Quitar de favoritos" : "Añadir a favoritos"}
              aria-pressed={isFav}
              disabled={favorites.pendingIds.has(trackId)}
              onClick={() => void getFavoritesStore().toggle(trackId).catch(() => {
                showToast("No se pudo actualizar favoritos.");
              })}
            >
              {isFav ? <IconHeartFilled size={18} /> : <IconHeart size={18} />}
            </button>
          );
        })()}
        <button
          type="button"
          className={panelOpen ? "icon-button queue-toggle active-control" : "icon-button queue-toggle"}
          aria-label={panelOpen ? "Ocultar cola y letras" : "Mostrar cola y letras"}
          aria-expanded={panelOpen}
          onClick={onTogglePanel}
        >
          <IconQueue size={19} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={muted ? "Activar sonido" : "Silenciar"}
          onClick={() => {
            if (isAudius) {
              audiusPlayer.toggleMute();
            } else if (isLocal) {
              localPlayer.toggleMute();
            } else {
              playerStore.toggleMute();
            }
          }}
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
            } else if (isLocal) {
              localPlayer.setVolume(nextVol);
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
  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const equalizer = useEqualizerStore();
  const offline = useOfflineStore();
  const auth = useAuthStore();
  const player = usePlayerStore();
  const audiusPlayer = getAudiusPlayer();
  const localPlayer = getLocalFilePlayer();
  const coordinator = getPlaybackCoordinator();

  const audiusState = useSyncExternalStore(
    audiusPlayer.subscribe,
    audiusPlayer.getSnapshot,
    audiusPlayer.getSnapshot,
  );
  const localState = useSyncExternalStore(
    localPlayer.subscribe,
    localPlayer.getSnapshot,
    localPlayer.getSnapshot,
  );
  const activeSource = useSyncExternalStore(
    coordinator.subscribe,
    coordinator.getActiveSource,
    coordinator.getActiveSource,
  );
  const [clearedSource, setClearedSource] = useState<ActivePlaybackSource | null>(null);
  const routeTitle = resolveRouteTitle(pathname);

  useEffect(() => {
    document.title = routeTitle === "SoundVault" ? "SoundVault" : `${routeTitle} — SoundVault`;
  }, [routeTitle]);

  useEffect(() => {
    if (activeSource !== null && clearedSource !== null) {
      setClearedSource(null);
    }
  }, [activeSource, clearedSource]);

  useEffect(() => {
    void getAuthService().initialize().then(() => {
      void getFavoritesStore().hydrate();
    });
  }, []);

  useEffect(() => installPlayerShortcuts(window, {
    togglePlayback: () => getPlaybackCoordinator().togglePlayback(),
    seekBy: (seconds) => getPlaybackCoordinator().seekBy(seconds),
    changeVolumeBy: (amount) => getPlaybackCoordinator().changeVolumeBy(amount),
    toggleMute: () => getPlaybackCoordinator().toggleMute(),
    cycleRepeatMode: () => getPlaybackCoordinator().cycleRepeatMode(),
  }), []);

  useEffect(() => {
    const onOpenHelp = (): void => setHelpOpen(true);
    window.addEventListener(OPEN_HELP_EVENT, onOpenHelp);
    return () => window.removeEventListener(OPEN_HELP_EVENT, onOpenHelp);
  }, []);

  useEffect(() => {
    const onQuestionKey = (event: KeyboardEvent): void => {
      if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (getOpenModalCount() > 0) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && target.closest("input, textarea, select, [contenteditable='true']")) {
        return;
      }
      event.preventDefault();
      setShortcutsOpen(true);
    };
    window.addEventListener("keydown", onQuestionKey);
    return () => window.removeEventListener("keydown", onQuestionKey);
  }, []);

  useEffect(() => {
    if (sleepEndAt === null) {
      return undefined;
    }
    const FADE_WINDOW_MS = 10_000;
    const resetFades = (): void => {
      playerStore.setFadeMultiplier(1);
      getAudiusPlayer().setFadeMultiplier(1);
      getLocalFilePlayer().setFadeMultiplier(1);
    };
    const timer = window.setInterval(() => {
      const current = Date.now();
      const remainingMs = sleepEndAt - current;
      setNowMs(current);
      if (remainingMs <= 0) {
        playerStore.pause();
        getAudiusPlayer().pause();
        getLocalFilePlayer().pause();
        resetFades();
        setSleepEndAt(null);
      } else if (remainingMs <= FADE_WINDOW_MS) {
        const ratio = Math.max(0, remainingMs / FADE_WINDOW_MS);
        const source = getPlaybackCoordinator().getActiveSource();
        if (source === "audius") {
          getAudiusPlayer().setFadeMultiplier(ratio);
        } else if (source === "local") {
          getLocalFilePlayer().setFadeMultiplier(ratio);
        } else {
          playerStore.setFadeMultiplier(ratio);
        }
      }
    }, 500);
    return () => {
      window.clearInterval(timer);
      resetFades();
    };
  }, [sleepEndAt]);

  // Keep OS MediaSession controls and metadata aligned with Audius/Local sources.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    if (activeSource !== "audius" && activeSource !== "local") {
      return;
    }
    const session = navigator.mediaSession;
    const isAudiusActive = activeSource === "audius" && audiusState.track !== null;
    const isLocalActive = activeSource === "local" && localState.track !== null;
    if (!isAudiusActive && !isLocalActive) {
      return;
    }
    const meta = isAudiusActive
      ? {
        title: audiusState.track!.title,
        artist: audiusState.track!.artist,
        album: audiusState.track!.genre ?? "Audius",
        artwork: audiusState.track!.artworkUrl
          ? [{ src: audiusState.track!.artworkUrl, sizes: "512x512" }]
          : [],
      }
      : {
        title: localState.track!.title,
        artist: localState.track!.artist,
        album: localState.track!.album ?? "Música local",
        artwork: localState.track!.coverUrl
          ? [{ src: localState.track!.coverUrl, sizes: "512x512" }]
          : [],
      };
    if (typeof MediaMetadata !== "undefined") {
      session.metadata = new MediaMetadata(meta);
    }
    const playing = isAudiusActive ? audiusState.isPlaying : localState.isPlaying;
    session.playbackState = playing ? "playing" : "paused";
    const coord = getPlaybackCoordinator();
    const bind = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler,
    ): void => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions in current browser.
      }
    };
    bind("play", () => coord.togglePlayback());
    bind("pause", () => coord.togglePlayback());
    bind("previoustrack", () => coord.previousTrack());
    bind("nexttrack", () => coord.nextTrack());
    bind("seekbackward", (details) => coord.seekBy(-Math.abs(details.seekOffset ?? 5)));
    bind("seekforward", (details) => coord.seekBy(Math.abs(details.seekOffset ?? 5)));
  }, [activeSource, audiusState.track, audiusState.isPlaying, localState.track, localState.isPlaying]);

  const sleepRemainingSeconds = sleepEndAt === null
    ? null
    : Math.max(0, (sleepEndAt - nowMs) / 1000);

  const handleSetSleepTimer = (minutes: number): void => {
    playerStore.setFadeMultiplier(1);
    getAudiusPlayer().setFadeMultiplier(1);
    getLocalFilePlayer().setFadeMultiplier(1);
    if (minutes <= 0) {
      setSleepEndAt(null);
      showToast("Temporizador de apagado cancelado.");
      return;
    }
    const current = Date.now();
    setNowMs(current);
    setSleepEndAt(current + minutes * 60_000);
    showToast(`Temporizador activado: ${minutes} min.`);
  };

  const hasActiveTrack = (
    player.track !== null
    || audiusState.track !== null
    || localState.track !== null
  );
  const shellClassName = [
    "app-shell",
    panelOpen ? "panel-visible" : "",
    hasActiveTrack ? "" : "player-empty",
  ].filter(Boolean).join(" ");

  return (
    <>
      <a href="#main-content" className="skip-link">
        Saltar al contenido principal
      </a>
      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {routeTitle}
      </div>
      <div
        className={shellClassName}
        data-modal-inert-root=""
      >
        <nav className="sidebar" aria-label="Navegación principal">
          <RouteLink
            href="/"
            navigate={navigate}
            ariaLabel="SoundVault — Inicio"
            title="SoundVault — Inicio"
          >
            <span className="brand-mark" aria-hidden="true">
              <SoundVaultLogo size={34} />
            </span>
            <span className="brand-name">SoundVault</span>
          </RouteLink>
          <div className="nav-links">
            {navigation.map(({ href, label, Icon }) => {
              const isActive = isNavHrefActive(pathname, href);
              return (
                <RouteLink
                  href={href}
                  navigate={navigate}
                  key={href}
                  ariaCurrent={isActive ? "page" : undefined}
                  ariaLabel={label}
                  title={label}
                >
                  <span className={isActive ? "nav-item is-active" : "nav-item"}>
                    <Icon size={20} />
                    <span className="nav-label">{label}</span>
                  </span>
                </RouteLink>
              );
            })}
          </div>
          <div className="sidebar-footer-actions">
            <RouteLink
              href="/login"
              navigate={navigate}
              ariaCurrent={pathname === "/login" ? "page" : undefined}
              className="sidebar-feedback-btn sidebar-account-link"
            >
              {auth.status === "authenticated" && auth.user
                ? auth.user.displayName
                : "Iniciar sesión"}
            </RouteLink>
            <button
              type="button"
              className="sidebar-feedback-btn"
              onClick={() => setHelpOpen(true)}
            >
              Ayuda y guía
            </button>
            <button
              type="button"
              className="sidebar-feedback-btn"
              onClick={() => setShortcutsOpen(true)}
            >
              Atajos de teclado
            </button>
            <button
              type="button"
              className="sidebar-feedback-btn"
              onClick={() => setFeedbackOpen(true)}
            >
              Feedback y soporte
            </button>
          </div>
        </nav>
        <main
          id="main-content"
          tabIndex={-1}
          className={panelOpen ? "main-content with-panel" : "main-content"}
        >
          <div className="compact-utilities" aria-label="Accesos de cuenta y ayuda">
            <RouteLink
              href="/"
              navigate={navigate}
              className="mobile-brand-link"
              ariaLabel="SoundVault — Inicio"
            >
              <span className="mobile-brand-mark" aria-hidden="true">
                <SoundVaultLogo size={26} />
              </span>
              <span>SoundVault</span>
            </RouteLink>
            <div className="compact-utility-actions">
              <RouteLink
                href="/login"
                navigate={navigate}
                ariaCurrent={pathname === "/login" ? "page" : undefined}
                className="compact-utility-link compact-utility-account"
              >
                {auth.status === "authenticated" && auth.user
                  ? auth.user.displayName
                  : "Cuenta"}
              </RouteLink>
              <button
                type="button"
                className="compact-utility-link"
                aria-label="Abrir ayuda y guía rápida"
                onClick={() => setHelpOpen(true)}
              >
                <IconHelpCircle size={16} />
                <span>Ayuda</span>
              </button>
              <button
                type="button"
                className="compact-utility-link compact-utility-shortcuts"
                onClick={() => setShortcutsOpen(true)}
              >
                Atajos
              </button>
              <button
                type="button"
                className="compact-utility-link"
                onClick={() => setFeedbackOpen(true)}
              >
                Soporte
              </button>
            </div>
          </div>
          {!offline.isOnline && (
            <p className="network-banner" role="status">
              <IconWifiOff size={16} />
              <span>Sin conexión. Las pistas descargadas y verificadas siguen disponibles.</span>
            </p>
          )}
          <MainRoute pathname={pathname} navigate={navigate} />
        </main>
        {panelOpen && (
          <QueuePanel
            onClose={() => setPanelOpen(false)}
            onNavigate={navigate}
            activeSource={activeSource}
            clearedSource={clearedSource}
            onQueueCleared={setClearedSource}
            audiusState={audiusState}
            localState={localState}
          />
        )}
        <BottomPlayer
          panelOpen={panelOpen}
          onTogglePanel={() => setPanelOpen((open) => !open)}
          onOpenExpanded={() => setExpandedOpen(true)}
          onOpenEqualizer={() => setEqualizerOpen(true)}
          onCancelSleepTimer={() => handleSetSleepTimer(0)}
          equalizerEnabled={equalizer.enabled}
          sleepRemainingSeconds={sleepRemainingSeconds}
          activeSource={activeSource}
          clearedSource={clearedSource}
          audius={audiusState}
          local={localState}
        />
      </div>
      <NowPlayingSheet
        open={expandedOpen}
        onClose={() => setExpandedOpen(false)}
        onNavigate={navigate}
        sleepRemainingSeconds={sleepRemainingSeconds}
        onSetSleepTimer={handleSetSleepTimer}
        onOpenEqualizer={() => setEqualizerOpen(true)}
        equalizerEnabled={equalizer.enabled}
        activeSource={activeSource}
        clearedSource={clearedSource}
        onQueueCleared={setClearedSource}
        audiusState={audiusState}
        localState={localState}
      />
      <EqualizerSheet
        open={equalizerOpen}
        onClose={() => setEqualizerOpen(false)}
      />
      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
      />
      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenFeedback={() => setFeedbackOpen(true)}
      />
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
      <ToastHost />
    </>
  );
}
