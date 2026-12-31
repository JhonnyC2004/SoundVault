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
import { getOfflineStore, useOfflineStore } from "../stores/offlineStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { handleTabListKeyDown } from "../utils/tablist";
import {
  addSearchHistory,
  clearSearchHistory,
  loadSearchHistory,
  removeSearchHistoryItem,
} from "../utils/search-history";
import { openHelpModal } from "./HelpModal";
import { IconDownload, IconFolder, IconPause, IconPlay, IconPlus, IconX } from "./Icons";
import RouteLink from "./RouteLink";
import TrackCover from "./TrackCover";
import TrackRow from "./TrackRow";

type SearchSource = "audius" | "catalog";
const SEARCH_TABS: readonly SearchSource[] = ["audius", "catalog"];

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
    return (
      <TrackRow
        track={searchTrackToPublicTrack(item)}
        navigate={navigate}
        showAddToQueue
      />
    );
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

export default function SearchView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const offline = useOfflineStore();
  const [source, setSource] = useState<SearchSource>(() => {
    if (!getOfflineStore().getSnapshot().isOnline) {
      return "catalog";
    }
    const param = typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("source")
      : null;
    return param === "catalog" || param === "audius" ? param : "audius";
  });
  const [autoSwitchedOffline, setAutoSwitchedOffline] = useState<boolean>(() => (
    !getOfflineStore().getSnapshot().isOnline
  ));
  const [queryInput, setQueryInput] = useState<string>(() => (
    typeof window !== "undefined"
      ? (new URLSearchParams(window.location.search).get("q") ?? "")
      : ""
  ));
  const [type, setType] = useState<SearchType>(() => {
    const param = typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("type")
      : null;
    const parsed = SearchTypeSchema.safeParse(param);
    return parsed.success ? parsed.data : "all";
  });
  const [onlyDownloadable, setOnlyDownloadable] = useState(false);
  const [audiusRetryKey, setAudiusRetryKey] = useState(0);
  const [catalogRetryKey, setCatalogRetryKey] = useState(0);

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

  // Persist source, type, and query in URL so navigating back restores search context.
  useEffect(() => {
    if (typeof window === "undefined" || window.location.pathname !== "/search") {
      return;
    }
    const params = new URLSearchParams();
    if (source !== "audius") {
      params.set("source", source);
    }
    if (type !== "all") {
      params.set("type", type);
    }
    const trimmed = queryInput.trim();
    if (trimmed.length > 0) {
      params.set("q", trimmed);
    }
    const search = params.toString();
    const nextUrl = search ? `/search?${search}` : "/search";
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [source, type, queryInput]);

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
  }, [queryInput, source, type, catalogRetryKey]);

  // Switch automatically to local catalog search if connection drops while on Audius without results.
  useEffect(() => {
    if (offline.isOnline) {
      setAutoSwitchedOffline(false);
      return;
    }
    if (source === "audius" && audiusItems.length === 0 && !audiusLoading) {
      setSource("catalog");
      setAutoSwitchedOffline(true);
    }
  }, [offline.isOnline, source, audiusItems.length, audiusLoading]);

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
  }, [source, queryInput, onlyDownloadable, audiusRetryKey]);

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
      <div className="section-heading">
        <h1 id="search-heading">Buscar</h1>
        <RouteLink href="/local" navigate={navigate} className="button button-secondary shortcut-pill">
          <IconFolder size={16} />
          <span>Música local</span>
        </RouteLink>
      </div>

      <div
        className="search-source-tabs"
        role="tablist"
        aria-label="Fuente de búsqueda"
        onKeyDown={(event) => handleTabListKeyDown(event, SEARCH_TABS, source, setSource)}
      >
        <button
          type="button"
          id="search-tab-audius"
          role="tab"
          aria-selected={source === "audius"}
          aria-controls="search-panel-audius"
          tabIndex={source === "audius" ? 0 : -1}
          className={source === "audius" ? "source-tab active" : "source-tab"}
          onClick={() => {
            setAutoSwitchedOffline(false);
            setSource("audius");
          }}
        >
          Audius
        </button>
        <button
          type="button"
          id="search-tab-catalog"
          role="tab"
          aria-selected={source === "catalog"}
          aria-controls="search-panel-catalog"
          tabIndex={source === "catalog" ? 0 : -1}
          className={source === "catalog" ? "source-tab active" : "source-tab"}
          onClick={() => setSource("catalog")}
        >
          Catálogo
        </button>
      </div>

      <p className="section-description">
        {source === "audius"
          ? "Streaming abierto de Audius. Los archivos descargables se guardan como MP3 en tu dispositivo, aparte de la bóveda offline verificada."
          : "Catálogo autorizado de SoundVault con descargas offline verificadas dentro de la app. Para archivos propios, usa el acceso a Música local."}{" "}
        <button type="button" className="inline-help-link" onClick={() => openHelpModal("sources")}>
          ¿Cómo funcionan las fuentes?
        </button>
      </p>

      <div className="search-controls">
        <label className="search-field">
          <span className="visually-hidden">
            {source === "audius" ? "Buscar canciones en Audius" : "Buscar en el catálogo"}
          </span>
          <input
            type="search"
            value={queryInput}
            placeholder={source === "audius"
              ? "Canción, artista o género"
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
                  <IconX size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {source === "audius" && (
        <div
          key="audius"
          id="search-panel-audius"
          role="tabpanel"
          aria-labelledby="search-tab-audius"
          className="audius-results-block tab-panel-view"
        >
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
          {audiusError && (
            <div className="notice notice-error notice-with-action" role="alert">
              <span>{audiusError}</span>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setAudiusRetryKey((prev) => prev + 1)}
              >
                Reintentar
              </button>
            </div>
          )}
          {!audiusLoading && !audiusError && audiusItems.length === 0 && (
            <p className="empty-state">
              {onlyDownloadable
                ? "No hay pistas con descarga directa habilitada para esa búsqueda. Prueba desactivar 'Solo descargables'."
                : "No se encontraron canciones en Audius para esa búsqueda."}
            </p>
          )}
          {!audiusLoading && audiusItems.length > 0 && (
            <ul className="track-list" aria-label="Resultados de Audius">
              {audiusItems.map((track, index) => {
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
                      onClick={() => {
                        const prevQueue = [...audiusState.queue];
                        const prevIndex = audiusState.currentIndex;
                        const isDifferentQueue = prevQueue.length > 0 && (
                          prevQueue.length !== audiusItems.length
                          || prevQueue.some((item, itemIdx) => item.id !== audiusItems[itemIdx]?.id)
                        );
                        audiusPlayer.playFromQueue(audiusItems, index);
                        if (isDifferentQueue) {
                          showToast("Cola de Audius actualizada.", {
                            action: {
                              label: "Deshacer",
                              onAction: () => {
                                audiusPlayer.restoreQueueSnapshot(prevQueue, prevIndex);
                                showToast("Cola de Audius anterior restaurada.");
                              },
                            },
                          });
                        }
                      }}
                    >
                      {track.artworkUrl ? (
                        <>
                          <TrackCover
                            src={track.artworkUrl}
                            loading="lazy"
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
                        onClick={() => {
                          const prevQueue = [...audiusState.queue];
                          const prevIndex = audiusState.currentIndex;
                          const isDifferentQueue = prevQueue.length > 0 && (
                            prevQueue.length !== audiusItems.length
                            || prevQueue.some((item, itemIdx) => item.id !== audiusItems[itemIdx]?.id)
                          );
                          audiusPlayer.playFromQueue(audiusItems, index);
                          if (isDifferentQueue) {
                            showToast("Cola de Audius actualizada.", {
                              action: {
                                label: "Deshacer",
                                onAction: () => {
                                  audiusPlayer.restoreQueueSnapshot(prevQueue, prevIndex);
                                  showToast("Cola de Audius anterior restaurada.");
                                },
                              },
                            });
                          }
                        }}
                      >
                        <strong>{track.title}</strong>
                      </button>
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
                        className="icon-button"
                        aria-label={`Añadir ${track.title} a la cola de Audius`}
                        title="Añadir a la cola"
                        onClick={() => {
                          const added = audiusPlayer.addToQueue(track);
                          showToast(
                            added
                              ? `Añadida a la cola: ${track.title}`
                              : `Ya está en la cola: ${track.title}`,
                          );
                        }}
                      >
                        <IconPlus size={18} />
                      </button>
                      {track.isDownloadable && (
                        <a
                          className="button button-secondary button-sm audius-dl-btn"
                          href={getAudiusService().downloadUrl(track.id)}
                          download
                          aria-label={`Guardar archivo MP3 de ${track.title}`}
                        >
                          <IconDownload size={15} />
                          <span><span className="audius-dl-label-full">Guardar </span>MP3</span>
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
        <div
          key="catalog"
          id="search-panel-catalog"
          role="tabpanel"
          aria-labelledby="search-tab-catalog"
          className="tab-panel-view"
        >
          {autoSwitchedOffline && !offline.isOnline && (
            <p className="notice" role="status">
              Sin conexión: cambiamos automáticamente de Audius al Catálogo para buscar en tus descargas.
            </p>
          )}
          {query.length < 2 && (
            <p className="section-description">Escribe al menos dos caracteres para buscar en tu catálogo.</p>
          )}
          {catalogLoading && <p role="status">Buscando…</p>}
          {catalogError && (
            <div className="notice notice-error notice-with-action" role="alert">
              <span>{catalogError}</span>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setCatalogRetryKey((prev) => prev + 1)}
              >
                Reintentar
              </button>
            </div>
          )}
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
              type="button"
              className="button button-secondary load-more"
              disabled={loadingMore}
              onClick={loadMore}
            >
              {loadingMore ? "Cargando…" : "Cargar más"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
