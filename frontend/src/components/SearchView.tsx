import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import ExternalEmbedPlayer from "./ExternalEmbedPlayer";
import { IconPlay } from "./Icons";
import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";
import {
  parseExternalEmbedUrl,
  type ParsedExternalEmbed,
} from "../utils/embed-urls";
import {
  SearchTypeSchema,
  searchTrackToPublicTrack,
  type SearchItem,
  type SearchPage,
  type SearchType,
} from "../schemas/search";
import {
  ExternalSearchSourceSchema,
  type ExternalSearchItem,
  type ExternalSearchPage,
  type ExternalSearchProvider,
  type ExternalSearchStatus,
} from "../schemas/external-search";
import { ApiRequestError } from "../services/api-client";
import { DebouncedSearch } from "../services/debounced-search";
import { getExternalSearchService } from "../services/external-search-service";
import { getSearchService } from "../services/search-service";
import { getOfflineStore } from "../stores/offlineStore";
import { searchOfflineTracks } from "../services/offline-search";
import {
  addSearchHistory,
  clearSearchHistory,
  loadSearchHistory,
  removeSearchHistoryItem,
} from "../utils/search-history";

const SearchSourceSchema = z.union([
  z.literal("catalog"),
  ExternalSearchSourceSchema,
]);

type SearchSource = z.infer<typeof SearchSourceSchema>;

function decodeHtmlEntities(value: string): string {
  if (typeof document === "undefined") {
    return value;
  }
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
}

function providerName(source: ExternalSearchProvider): string {
  return source === "youtube" ? "YouTube" : "Spotify";
}

function providerStatusLabel(status: ExternalSearchStatus): string {
  switch (status) {
    case "ready":
      return "Consultado";
    case "not_configured":
      return "No configurado en el servidor";
    default:
      return "No disponible";
  }
}

function ExternalSearchResult({
  item,
  onPlayEmbed,
}: {
  item: ExternalSearchItem;
  onPlayEmbed: (embed: ParsedExternalEmbed) => void;
}) {
  const sourceName = providerName(item.source);
  const title = decodeHtmlEntities(item.title);
  const creator = decodeHtmlEntities(item.creator);
  const parsedEmbed = parseExternalEmbedUrl(item.url);
  return (
    <li className="search-result external-search-result">
      <div className="external-result-copy">
        <strong>{title}</strong>
        <span>{creator} · {sourceName}</span>
      </div>
      <div className="external-result-actions">
        {parsedEmbed && (
          <button
            type="button"
            className="button button-primary external-play-embed-btn"
            aria-label={`Reproducir ${title} en reproductor oficial de ${sourceName}`}
            onClick={() => onPlayEmbed({
              ...parsedEmbed,
              title,
              creator,
            })}
          >
            <IconPlay size={15} />
            <span>Reproducir aquí</span>
          </button>
        )}
        <a
          className="button button-secondary external-result-link"
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Abrir ${title} en ${sourceName}`}
        >
          Abrir en {sourceName}
        </a>
      </div>
    </li>
  );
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

export default function SearchView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const [queryInput, setQueryInput] = useState("");
  const [type, setType] = useState<SearchType>("all");
  const [source, setSource] = useState<SearchSource>("catalog");
  const [items, setItems] = useState<SearchPage["items"]>([]);
  const [externalPage, setExternalPage] = useState<ExternalSearchPage | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalRetry, setExternalRetry] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [externalError, setExternalError] = useState<string | null>(null);
  const [usingOfflineResults, setUsingOfflineResults] = useState(false);
  const [recentQueries, setRecentQueries] = useState<string[]>(() => loadSearchHistory());
  const [activeEmbed, setActiveEmbed] = useState<ParsedExternalEmbed | null>(null);
  const [embedUrlInput, setEmbedUrlInput] = useState("");
  const [embedUrlError, setEmbedUrlError] = useState<string | null>(null);
  const debouncer = useRef<DebouncedSearch | null>(null);
  const pageController = useRef<AbortController | null>(null);
  const externalController = useRef<AbortController | null>(null);
  const externalRequestId = useRef(0);
  const pageRequestId = useRef(0);
  const queryRef = useRef(queryInput);
  const typeRef = useRef(type);
  queryRef.current = queryInput;
  typeRef.current = type;

  useEffect(() => {
    const controller = new DebouncedSearch(
      (query, selectedType, signal) => getSearchService().search(
        query,
        selectedType,
        undefined,
        signal,
      ),
      (page) => {
        setItems(page.items);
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
          setItems(localPage.items);
          setNextCursor(null);
          setError(null);
          setUsingOfflineResults(true);
          return;
        }
        setError(requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo realizar la búsqueda.");
      },
      setLoading,
    );
    debouncer.current = controller;
    return () => {
      controller.cancel();
      pageController.current?.abort();
      pageController.current = null;
      debouncer.current = null;
    };
  }, []);

  useEffect(() => {
    const query = queryInput.trim();
    setItems([]);
    setNextCursor(null);
    setError(null);
    setUsingOfflineResults(false);
    pageController.current?.abort();
    pageController.current = null;
    pageRequestId.current += 1;
    setLoadingMore(false);
    if (source !== "catalog") {
      debouncer.current?.cancel();
      return;
    }
    if (query.length < 2) {
      debouncer.current?.cancel();
      return;
    }
    debouncer.current?.search(query, type);
    return () => {
      pageController.current?.abort();
      pageController.current = null;
    };
  }, [queryInput, source, type]);

  useEffect(() => {
    const query = queryInput.trim();
    const requestId = ++externalRequestId.current;
    externalController.current?.abort();
    externalController.current = null;
    setExternalPage(null);
    setExternalError(null);
    setExternalLoading(false);

    if (source === "catalog" || query.length < 2) {
      return;
    }
    if (!getOfflineStore().getSnapshot().isOnline) {
      setExternalError("La búsqueda externa requiere conexión a internet.");
      return;
    }

    const controller = new AbortController();
    externalController.current = controller;
    setExternalLoading(true);
    const timer = setTimeout(() => {
      void getExternalSearchService().search(query, source, controller.signal)
        .then((page) => {
          if (requestId === externalRequestId.current && !controller.signal.aborted) {
            setExternalPage(page);
          }
        })
        .catch((requestError: unknown) => {
          if (requestId === externalRequestId.current && !controller.signal.aborted) {
            setExternalError(requestError instanceof ApiRequestError
              ? requestError.message
              : "No se pudieron consultar las fuentes externas.");
          }
        })
        .finally(() => {
          if (requestId === externalRequestId.current) {
            setExternalLoading(false);
            externalController.current = null;
          }
        });
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
      if (externalController.current === controller) {
        externalController.current = null;
      }
    };
  }, [externalRetry, queryInput, source]);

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
    setError(null);
    void getSearchService().search(query, type, nextCursor, controller.signal)
      .then((page) => {
        if (requestId === pageRequestId.current && !controller.signal.aborted) {
          setItems((current) => [...current, ...page.items]);
          setNextCursor(page.nextCursor);
        }
      }).catch((requestError: unknown) => {
        if (requestId === pageRequestId.current && !controller.signal.aborted) {
          setError(requestError instanceof ApiRequestError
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
  const externalItems = externalPage?.items ?? [];
  const hasAvailableExternalProvider = externalPage?.providers.some(
    (provider) => provider.status === "ready",
  ) ?? false;
  const hasUnavailableExternalProvider = externalPage?.providers.some(
    (provider) => provider.status === "unavailable",
  ) ?? false;

  return (
    <section aria-labelledby="search-heading">
      <p className="eyebrow">Encuentra tu próxima pista</p>
      <h1 id="search-heading">Buscar</h1>
      <ExternalEmbedPlayer embed={activeEmbed} onClose={() => setActiveEmbed(null)} />
      <form
        className="quick-embed-form"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = parseExternalEmbedUrl(embedUrlInput);
          if (!parsed) {
            setEmbedUrlError("Pega un enlace válido de YouTube, YouTube Music o Spotify (track/álbum/playlist).");
            return;
          }
          setEmbedUrlError(null);
          setActiveEmbed(parsed);
        }}
      >
        <input
          type="url"
          aria-label="Pegar enlace de YouTube o Spotify"
          placeholder="Pega un enlace de YouTube o Spotify para escuchar aquí (sin API key)"
          value={embedUrlInput}
          onChange={(event) => {
            setEmbedUrlInput(event.currentTarget.value);
            if (embedUrlError) {
              setEmbedUrlError(null);
            }
          }}
        />
        <button type="submit" className="button button-secondary">
          <IconPlay size={15} />
          <span>Escuchar</span>
        </button>
      </form>
      {embedUrlError && <p className="notice notice-error" role="alert">{embedUrlError}</p>}
      <div className="search-controls">
        <label className="search-field">
          <span className="visually-hidden">
            {source === "catalog" ? "Buscar en el catálogo" : "Buscar en fuentes externas"}
          </span>
          <input
            type="search"
            value={queryInput}
            placeholder={source === "catalog"
              ? "Pistas, artistas, álbumes o playlists"
              : "Canción o artista"}
            onChange={(event) => setQueryInput(event.currentTarget.value)}
          />
        </label>
        <label className="filter-field">
          <span>Buscar en</span>
          <select
            value={source}
            onChange={(event) => {
              const selected = event.currentTarget.value;
              setSource(selected === "catalog"
                ? "catalog"
                : SearchSourceSchema.parse(selected));
            }}
          >
            <option value="catalog">Catálogo SoundVault</option>
            <option value="all">YouTube y Spotify</option>
            <option value="youtube">YouTube</option>
            <option value="spotify">Spotify</option>
          </select>
        </label>
        {source === "catalog" && (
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
      {query.length < 2 && (
        <>
          <p className="section-description">Escribe al menos dos caracteres para buscar.</p>
          {recentQueries.length > 0 && (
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
        </>
      )}
      {loading && <p role="status">Buscando…</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {source !== "catalog" && (
        <p className="external-search-note">
          Puedes reproducir resultados oficiales de YouTube o Spotify aquí mismo en streaming.
          Las descargas offline y el ecualizador son exclusivos de pistas autorizadas del catálogo o archivos locales.
        </p>
      )}
      {externalLoading && <p role="status">Consultando fuentes externas…</p>}
      {externalError && <p className="notice notice-error" role="alert">{externalError}</p>}
      {source !== "catalog"
        && !externalLoading
        && (externalError !== null || hasUnavailableExternalProvider) && (
          <button
            className="button button-secondary external-retry"
            onClick={() => setExternalRetry((current) => current + 1)}
          >
            Reintentar búsqueda externa
          </button>
        )}
      {externalPage && (
        <ul
          className="external-provider-status"
          aria-label="Estado de las fuentes externas"
          role="status"
          aria-live="polite"
        >
          {externalPage.providers.map((provider) => (
            <li key={provider.source}>
              <span>{providerName(provider.source)}:</span>{" "}
              {providerStatusLabel(provider.status)}
            </li>
          ))}
        </ul>
      )}
      {usingOfflineResults && (
        <p className="notice" role="status">Sin conexión: resultados limitados a pistas descargadas.</p>
      )}
      {source === "catalog" && !loading && query.length >= 2 && items.length === 0 && !error && (
        <p className="empty-state">No se encontraron resultados.</p>
      )}
      {source === "catalog" && items.length > 0 && (
        <ul className="search-results" aria-label="Resultados de búsqueda">
          {items.map((item) => (
            <SearchResult key={`${item.type}-${item.id}`} item={item} navigate={navigate} />
          ))}
        </ul>
      )}
      {source === "catalog" && nextCursor && (
        <button
          className="button button-secondary load-more"
          disabled={loadingMore}
          onClick={loadMore}
        >
          {loadingMore ? "Cargando…" : "Cargar más"}
        </button>
      )}
      {source !== "catalog"
        && externalPage
        && !externalLoading
        && externalItems.length === 0
        && hasAvailableExternalProvider && (
          <p className="empty-state">No hubo resultados en las fuentes disponibles.</p>
        )}
      {source !== "catalog" && externalItems.length > 0 && (
        <ul className="search-results" aria-label="Resultados de fuentes externas">
          {externalItems.map((item) => (
            <ExternalSearchResult
              key={`${item.source}-${item.id}`}
              item={item}
              onPlayEmbed={setActiveEmbed}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
