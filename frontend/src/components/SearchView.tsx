import { useEffect, useRef, useState } from "react";

import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";
import {
  SearchTypeSchema,
  searchTrackToPublicTrack,
  type SearchItem,
  type SearchPage,
  type SearchType,
} from "../schemas/search";
import { ApiRequestError } from "../services/api-client";
import { DebouncedSearch } from "../services/debounced-search";
import { getSearchService } from "../services/search-service";
import { getOfflineStore } from "../stores/offlineStore";
import { searchOfflineTracks } from "../services/offline-search";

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
  const [items, setItems] = useState<SearchPage["items"]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usingOfflineResults, setUsingOfflineResults] = useState(false);
  const debouncer = useRef<DebouncedSearch | null>(null);
  const pageController = useRef<AbortController | null>(null);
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
    if (query.length < 2) {
      debouncer.current?.cancel();
      return;
    }
    debouncer.current?.search(query, type);
    return () => {
      pageController.current?.abort();
      pageController.current = null;
    };
  }, [queryInput, type]);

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

  return (
    <section aria-labelledby="search-heading">
      <p className="eyebrow">Encuentra tu próxima pista</p>
      <h1 id="search-heading">Buscar</h1>
      <div className="search-controls">
        <label className="search-field">
          <span className="visually-hidden">Buscar en el catálogo</span>
          <input
            type="search"
            value={queryInput}
            placeholder="Pistas, artistas, álbumes o playlists"
            onChange={(event) => setQueryInput(event.currentTarget.value)}
          />
        </label>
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
      </div>
      {query.length < 2 && (
        <p className="section-description">Escribe al menos dos caracteres para buscar.</p>
      )}
      {loading && <p role="status">Buscando…</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {usingOfflineResults && (
        <p className="notice" role="status">Sin conexión: resultados limitados a pistas descargadas.</p>
      )}
      {!loading && query.length >= 2 && items.length === 0 && !error && (
        <p className="empty-state">No se encontraron resultados.</p>
      )}
      {items.length > 0 && (
        <ul className="search-results" aria-label="Resultados de búsqueda">
          {items.map((item) => (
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
    </section>
  );
}
