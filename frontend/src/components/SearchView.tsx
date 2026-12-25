import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { getAudiusPlayer } from "../audio/audius-player";
import type { AudiusTrackItem } from "../schemas/audius";
import {
  SearchTypeSchema,
  searchTrackToPublicTrack,
  type SearchItem,
  type SearchPage,
  type SearchType,
} from "../schemas/search";
import { ApiRequestError } from "../services/api-client";
import { getAudiusService } from "../services/audius-service";
import { DebouncedSearch } from "../services/debounced-search";
import { searchOfflineTracks } from "../services/offline-search";
import { getSearchService } from "../services/search-service";
import { getOfflineStore } from "../stores/offlineStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import {
  addSearchHistory,
  clearSearchHistory,
  loadSearchHistory,
  removeSearchHistoryItem,
} from "../utils/search-history";
import {
  IconDisc,
  IconDownload,
  IconPause,
  IconPlay,
  IconX,
} from "./Icons";
import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";

type SearchSource = "audius" | "catalog";

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

function SearchResult({
  item,
  navigate,
}: {
  item: SearchItem;
  navigate: (path: string) => void;
}) {
  if (item.type === "track") {
    return <TrackRow track={searchTrackToPublicTrack(item)} />;
  }
  const href = item.type === "artist"
    ? `/artists/${item.id}`
    : item.type === "album"
      ? `/albums/${item.id}`
      : `/playlists/${item.id}`;
  const title = item.type === "album" ? item.title : item.name;
  const subtitle = item.type === "artist"
    ? "Artista"
    : item.type === "album"
      ? item.artist.name
      : item.description ?? "Playlist";

  return (
    <li className="search-result">
      <RouteLink href={href} navigate={navigate}>
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </RouteLink>
    </li>
  );
}

function AudiusPlayerBanner() {
  const player = getAudiusPlayer();
  const state = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  if (!state.track) {
    return null;
  }
  const palette = deriveAmbientPalette(state.track.artist || state.track.title);
  const progressPct = state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0;

  return (
    <section
      className="audius-now-playing"
      aria-label="Reproductor Audius"
      style={{
        background: `linear-gradient(135deg, ${palette.coverStart}, ${palette.primary}, #070a10)`,
      }}
    >
      <div className="audius-np-cover">
        {state.track.artworkUrl ? (
          <img src={state.track.artworkUrl} alt={`Portada de ${state.track.title}`} />
        ) : (
          <IconDisc size={34} />
        )}
      </div>
      <div className="audius-np-body">
        <div className="audius-np-head">
          <div className="audius-np-meta">
            <span className="eyebrow">Audius · Audio nativo + EQ</span>
            <strong>{state.track.title}</strong>
            <span>{state.track.artist}</span>
          </div>
          <div className="audius-np-actions">
            <button
              type="button"
              className="play-button"
              aria-label={state.isPlaying ? "Pausar" : "Reproducir"}
              onClick={() => player.playTrack(state.track!)}
            >
              {state.isPlaying ? <IconPause size={18} /> : <IconPlay size={18} />}
            </button>
            {state.track.isDownloadable && (
              <a
                className="button button-secondary audius-dl-btn"
                href={getAudiusService().downloadUrl(state.track.id)}
                download
                aria-label={`Descargar ${state.track.title}`}
              >
                <IconDownload size={16} />
                <span>MP3</span>
              </a>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Cerrar reproductor Audius"
              onClick={() => player.stop()}
            >
              <IconX size={18} />
            </button>
          </div>
        </div>
        <div className="progress-controls">
          <span>{formatDuration(state.currentTime)}</span>
          <input
            type="range"
            aria-label="Progreso de reproducción Audius"
            min={0}
            max={Math.max(state.duration, 0.1)}
            step={0.1}
            value={Math.min(state.currentTime, state.duration)}
            style={{
              background: `linear-gradient(to right, var(--sv-accent) ${progressPct}%, rgb(255 255 255 / 20%) ${progressPct}%)`,
            }}
            onChange={(event) => player.seek(Number(event.currentTarget.value))}
          />
          <span>{formatDuration(state.duration)}</span>
        </div>
        {state.error && <p className="notice-error" role="alert">{state.error}</p>}
      </div>
    </section>
  );
}

export default function SearchView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const [source, setSource] = useState<SearchSource>("audius");
  const [queryInput, setQueryInput] = useState("");
  const [type, setType] = useState<SearchType>("all");
  const [onlyDownloadable, setOnlyDownloadable] = useState(false);

  const [catalogItems, setCatalogItems] = useState<SearchPage["items"]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [usingOfflineResults, setUsingOfflineResults] = useState(false);

  const [audiusItems, setAudiusItems] = useState<AudiusTrackItem[]>([]);
  const [audiusLoading, setAudiusLoading] = useState(false);
  const [audiusError, setAudiusError] = useState<string | null>(null);

  const [recentQueries, setRecentQueries] = useState<string[]>(() => loadSearchHistory());

  const audiusPlayer = getAudiusPlayer();
  const audiusState = useSyncExternalStore(
    audiusPlayer.subscribe,
    audiusPlayer.getSnapshot,
    audiusPlayer.getSnapshot,
  );

  const debouncer = useRef<DebouncedSearch | null>(null);
  const pageController = useRef<AbortController | null>(null);
  const pageRequestId = useRef(0);
  const queryRef = useRef(queryInput);
  const typeRef = useRef(type);
  queryRef.current = queryInput;
  typeRef.current = type;

  // Setup catalog debounced search.
  useEffect(() => {
    const controller = new DebouncedSearch(
      (query, selectedType, signal) => getSearchService().search(
        query,
        selectedType,
        undefined,
        signal,
      ),
      (page) => {
        setCatalogItems(page.items);
        setNextCursor(page.nextCursor);
        setUsingOfflineResults(false);
        const committed = queryRef.current.trim();
        if (committed.length >= 2) {
          setRecentQueries(addSearchHistory(committed));
        }
      },
      (requestError) => {
        const currentOfflineState = getOfflineStore().getSnapshot();
        if (!currentOfflineState.isOnline || requestError instanceof TypeError) {
          const localPage = searchOfflineTracks(
            currentOfflineState.tracks,
            queryRef.current,
            typeRef.current,
          );
          setCatalogItems(localPage.items);
          setNextCursor(null);
          setCatalogError(null);
          setUsingOfflineResults(true);
          return;
        }
        setCatalogError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo realizar la búsqueda.");
      },
      setCatalogLoading,
    );
    debouncer.current = controller;
    return () => {
      controller.cancel();
      pageController.current?.abort();
      pageController.current = null;
      debouncer.current = null;
    };
  }, []);

  // Catalog search effect.
  useEffect(() => {
    const query = queryInput.trim();
    if (source !== "catalog") {
      debouncer.current?.cancel();
      return;
    }
    setCatalogItems([]);
    setNextCursor(null);
    setCatalogError(null);
    setUsingOfflineResults(false);
    pageController.current?.abort();
    pageController.current = null;
    pageRequestId.current += 1;
    setLoadingMore(false);
    if (query.length < 2) {
      debouncer.current?.cancel();
      return;
    }
    debouncer.current?.search(query, type);
  }, [queryInput, source, type]);

  // Audius live search & trending effect.
  useEffect(() => {
    if (source !== "audius") {
      return undefined;
    }
    const controller = new AbortController();
    const query = queryInput.trim();
    setAudiusLoading(true);
    setAudiusError(null);

    const delay = query.length >= 2 ? 320 : 0;
    const timer = setTimeout(() => {
      const request = query.length >= 2
        ? getAudiusService().search(query, onlyDownloadable, controller.signal)
        : getAudiusService().trending(controller.signal);

      void request.then((items) => {
        if (controller.signal.aborted) {
          return;
        }
        const finalItems = onlyDownloadable
          ? items.filter((item) => item.isDownloadable)
          : items;
        setAudiusItems(finalItems);
        if (query.length >= 2) {
          setRecentQueries(addSearchHistory(query));
        }
      }).catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setAudiusItems([]);
          setAudiusError(
            requestError instanceof ApiRequestError
              ? requestError.message
              : "No se pudo conectar con Audius. Verifica tu conexión.",
          );
        }
      }).finally(() => {
        if (!controller.signal.aborted) {
          setAudiusLoading(false);
        }
      });
    }, delay);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, queryInput, onlyDownloadable]);

  const loadMore = (): void => {
    const query = queryInput.trim();
    if (!nextCursor || loadingMore || query.length < 2) {
      return;
    }
    const controller = new AbortController();
    pageController.current?.abort();
    pageController.current = controller;
    const requestId = ++pageRequestId.current;
    setLoadingMore(true);
    setCatalogError(null);
    void getSearchService().search(query, type, nextCursor, controller.signal)
      .then((page) => {
        if (requestId === pageRequestId.current && !controller.signal.aborted) {
          setCatalogItems((current) => [...current, ...page.items]);
          setNextCursor(page.nextCursor);
        }
      }).catch((requestError: unknown) => {
        if (requestId === pageRequestId.current && !controller.signal.aborted) {
          setCatalogError(requestError instanceof ApiRequestError
            ? requestError.message
            : "No se pudieron cargar más resultados.");
        }
      }).finally(() => {
        if (requestId === pageRequestId.current) {
          setLoadingMore(false);
          pageController.current = null;
        }
      });
  };

  const query = queryInput.trim();

  return (
    <section aria-labelledby="search-heading">
      <p className="eyebrow">Música gratis sin embeds · Streaming nativo</p>
      <h1 id="search-heading">Buscar</h1>

      <div className="search-source-tabs" role="tablist" aria-label="Fuente de búsqueda">
        <button
          role="tab"
          aria-selected={source === "audius"}
          className={source === "audius" ? "source-tab active" : "source-tab"}
          onClick={() => setSource("audius")}
        >
          Audius · Gratis y descarga
        </button>
        <button
          role="tab"
          aria-selected={source === "catalog"}
          className={source === "catalog" ? "source-tab active" : "source-tab"}
          onClick={() => setSource("catalog")}
        >
          Catálogo SoundVault
        </button>
      </div>

      <AudiusPlayerBanner />

      <div className="search-controls">
        <label className="search-field">
          <span className="visually-hidden">
            {source === "audius" ? "Buscar canciones en Audius" : "Buscar en el catálogo"}
          </span>
          <input
            type="search"
            value={queryInput}
            placeholder={source === "audius"
              ? "Escribe una canción, artista o género (ej. lofi, electronic, house)"
              : "Pistas, artistas, álbumes o playlists"}
            onChange={(event) => setQueryInput(event.currentTarget.value)}
          />
        </label>
        {source === "audius" ? (
          <label className="downloadable-toggle">
            <input
              type="checkbox"
              checked={onlyDownloadable}
              onChange={(event) => setOnlyDownloadable(event.currentTarget.checked)}
            />
            <span>Solo descargables</span>
          </label>
        ) : (
          <label className="filter-field">
            <span>Tipo</span>
            <select
              value={type}
              onChange={(event) => setType(SearchTypeSchema.parse(event.currentTarget.value))}
            >
              <option value="all">Todo</option>
              <option value="tracks">Pistas</option>
              <option value="artists">Artistas</option>
              <option value="albums">Álbumes</option>
              <option value="playlists">Playlists</option>
            </select>
          </label>
        )}
      </div>

      {query.length < 2 && recentQueries.length > 0 && (
        <div className="recent-searches" aria-label="Búsquedas recientes">
          <div className="recent-searches-header">
            <span>Búsquedas recientes</span>
            <button
              type="button"
              className="lyrics-chip-btn"
              onClick={() => {
                clearSearchHistory();
                setRecentQueries([]);
              }}
            >
              Limpiar
            </button>
          </div>
          <div className="recent-search-chips">
            {recentQueries.map((term) => (
              <div className="recent-chip" key={term}>
                <button
                  type="button"
                  className="recent-chip-query"
                  onClick={() => setQueryInput(term)}
                >
                  {term}
                </button>
                <button
                  type="button"
                  className="recent-chip-remove"
                  aria-label={`Quitar ${term} del historial`}
                  onClick={() => setRecentQueries(removeSearchHistoryItem(term))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {source === "audius" && (
        <div className="audius-results-block">
          <div className="collection-heading">
            <h2>{query.length >= 2 ? `Resultados para "${query}"` : "Tendencias en Audius"}</h2>
            {onlyDownloadable && <span className="playlist-badge import-badge-ok">MP3 permitidos</span>}
          </div>
          {audiusLoading && (
            <div className="skeleton-list" role="status" aria-label="Buscando en Audius">
              <div className="skeleton-row" />
              <div className="skeleton-row" />
              <div className="skeleton-row" />
            </div>
          )}
          {audiusError && <p className="notice notice-error" role="alert">{audiusError}</p>}
          {!audiusLoading && !audiusError && audiusItems.length === 0 && (
            <p className="empty-state">
              {onlyDownloadable
                ? "No hay pistas con descarga directa habilitada para esa búsqueda. Prueba desactivar 'Solo descargables'."
                : "No se encontraron canciones en Audius para esa búsqueda."}
            </p>
          )}
          {!audiusLoading && audiusItems.length > 0 && (
            <ul className="track-list" aria-label="Resultados de Audius">
              {audiusItems.map((track) => {
                const isCurrent = audiusState.track?.id === track.id;
                const isPlayingCurrent = isCurrent && audiusState.isPlaying;
                const palette = deriveAmbientPalette(track.artist || track.title);
                return (
                  <li
                    key={track.id}
                    className={isCurrent ? "track-row is-current audius-track-row" : "track-row audius-track-row"}
                  >
                    <button
                      type="button"
                      className="track-play local-track-thumb"
                      aria-label={isPlayingCurrent ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
                      style={{
                        background: `linear-gradient(135deg, ${palette.coverStart}, ${palette.coverEnd})`,
                      }}
                      onClick={() => audiusPlayer.playTrack(track)}
                    >
                      {track.artworkUrl ? (
                        <img src={track.artworkUrl} alt="" loading="lazy" />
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
                        {track.genre ? ` · ${track.genre}` : ""}
                        {track.isDownloadable ? " · Descargable" : ""}
                      </span>
                    </div>
                    <span className="track-duration">{formatDuration(track.durationSeconds)}</span>
                    <div className="track-actions">
                      <button
                        type="button"
                        className="button button-secondary audius-play-chip"
                        onClick={() => audiusPlayer.playTrack(track)}
                      >
                        {isPlayingCurrent ? <IconPause size={14} /> : <IconPlay size={14} />}
                        <span>{isPlayingCurrent ? "Pausa" : "Escuchar"}</span>
                      </button>
                      {track.isDownloadable && (
                        <a
                          className="button button-primary audius-dl-btn"
                          href={getAudiusService().downloadUrl(track.id)}
                          download
                          aria-label={`Descargar MP3 de ${track.title}`}
                        >
                          <IconDownload size={15} />
                          <span>Descargar</span>
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {source === "catalog" && (
        <>
          {query.length < 2 && (
            <p className="section-description">Escribe al menos dos caracteres para buscar en tu catálogo.</p>
          )}
          {catalogLoading && <p role="status">Buscando…</p>}
          {catalogError && <p className="notice notice-error" role="alert">{catalogError}</p>}
          {usingOfflineResults && (
            <p className="notice" role="status">Sin conexión: resultados limitados a pistas descargadas.</p>
          )}
          {!catalogLoading && query.length >= 2 && catalogItems.length === 0 && !catalogError && (
            <p className="empty-state">No se encontraron resultados.</p>
          )}
          {catalogItems.length > 0 && (
            <ul className="search-results" aria-label="Resultados de búsqueda">
              {catalogItems.map((item) => (
                <SearchResult key={`${item.type}-${item.id}`} item={item} navigate={navigate} />
              ))}
            </ul>
          )}
          {nextCursor && (
            <button
              className="button button-secondary load-more"
              disabled={loadingMore}
              onClick={loadMore}
            >
              {loadingMore ? "Cargando…" : "Cargar más"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
