import { useEffect, useState, type ChangeEvent } from "react";

import { ApiRequestError } from "../services/api-client";
import { getCatalogService } from "../services/catalog-service";
import {
  matchImportedTracks,
  parsePlaylistImportText,
  type TrackMatchResult,
} from "../services/playlist-importer";
import { getPlaylistService } from "../services/playlist-service";
import { useAuthStore } from "../stores/authStore";
import { IconCheck, IconUpload } from "./Icons";
import RouteLink from "./RouteLink";

const IMPORT_DRAFT_KEY = "sv.importDraft";

function loadImportDraft(): { playlistName: string; rawText: string } {
  try {
    const raw = window.sessionStorage.getItem(IMPORT_DRAFT_KEY);
    if (!raw) {
      return { playlistName: "Lista importada", rawText: "" };
    }
    const parsed = JSON.parse(raw) as { playlistName?: unknown; rawText?: unknown };
    return {
      playlistName: typeof parsed.playlistName === "string" ? parsed.playlistName : "Lista importada",
      rawText: typeof parsed.rawText === "string" ? parsed.rawText : "",
    };
  } catch {
    return { playlistName: "Lista importada", rawText: "" };
  }
}

function clearImportDraft(): void {
  try {
    window.sessionStorage.removeItem(IMPORT_DRAFT_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export default function PlaylistImportView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const auth = useAuthStore();
  const [rawText, setRawText] = useState(() => loadImportDraft().rawText);
  const [playlistName, setPlaylistName] = useState(() => loadImportDraft().playlistName);
  const [results, setResults] = useState<TrackMatchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canRetryAnalyze, setCanRetryAnalyze] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!rawText.trim() && playlistName === "Lista importada") {
        clearImportDraft();
        return;
      }
      try {
        window.sessionStorage.setItem(IMPORT_DRAFT_KEY, JSON.stringify({ playlistName, rawText }));
      } catch {
        // Ignore storage quota errors.
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [playlistName, rawText]);

  const resetForm = (): void => {
    setRawText("");
    setPlaylistName("Lista importada");
    setResults(null);
    setError(null);
    setCanRetryAnalyze(false);
    clearImportDraft();
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    void file.text().then((content) => {
      setRawText(content);
      setPlaylistName(file.name.replace(/\.[^.]+$/, "").trim() || "Lista importada");
      setError(null);
      setResults(null);
    }).catch(() => {
      setError("No se pudo leer el archivo seleccionado.");
    });
  };

  const analyze = (): void => {
    const imported = parsePlaylistImportText(rawText);
    if (imported.length === 0) {
      setError("No se detectaron pistas. Usa CSV, JSON o líneas 'Artista - Título'.");
      setCanRetryAnalyze(false);
      return;
    }
    setBusy(true);
    setError(null);
    setCanRetryAnalyze(false);
    void getCatalogService().listTracks().then((catalog) => {
      const matched = matchImportedTracks(imported, catalog);
      setResults(matched);
    }).catch(() => {
      setError("No se pudo consultar el catálogo autorizado de SoundVault.");
      setCanRetryAnalyze(true);
    }).finally(() => setBusy(false));
  };

  const matchedTracks = (results ?? [])
    .map((item) => item.matchedTrack)
    .filter((track): track is NonNullable<typeof track> => track !== null);
  const uniqueMatchedIds = [...new Set(matchedTracks.map((track) => track.id))];

  const createFromMatches = (): void => {
    if (uniqueMatchedIds.length === 0) {
      return;
    }
    setCreating(true);
    setError(null);
    void getPlaylistService().create({
      name: playlistName.trim() || "Lista importada",
      description: "Creada a partir de metadatos coincidentes del catálogo autorizado.",
      visibility: "PRIVATE",
    }).then(async (playlist) => {
      await getPlaylistService().addTracks(playlist.id, uniqueMatchedIds);
      clearImportDraft();
      navigate(`/playlists/${playlist.id}`);
    }).catch((requestError: unknown) => {
      setError(
        requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo crear la playlist.",
      );
    }).finally(() => setCreating(false));
  };

  return (
    <section aria-labelledby="import-heading">
      <p className="eyebrow">Solo metadatos · Catálogo autorizado</p>
      <h1 id="import-heading">Importar playlist</h1>
      <p className="section-description">
        Sube un archivo CSV/JSON exportado de Spotify o Apple Music (o pega líneas{" "}
        <code>Artista - Título</code>). SoundVault busca coincidencias exclusivamente en su catálogo autorizado.
      </p>
      {auth.status !== "authenticated" && (
        <p className="notice" role="status">
          Puedes buscar coincidencias sin iniciar sesión; para guardar la playlist necesitarás tu cuenta.{" "}
          <RouteLink
            href="/login?next=/import"
            navigate={(path) => {
              try {
                window.sessionStorage.setItem(IMPORT_DRAFT_KEY, JSON.stringify({ playlistName, rawText }));
              } catch {
                // Ignore storage quota errors.
              }
              navigate(path);
            }}
          >
            Iniciar sesión
          </RouteLink>
        </p>
      )}

      <div className="playlist-create-form">
        <label>
          Nombre de la nueva playlist
          <input
            type="text"
            value={playlistName}
            maxLength={120}
            onChange={(event) => setPlaylistName(event.currentTarget.value)}
          />
        </label>

        <label className="button button-secondary import-file-btn">
          <IconUpload size={17} />
          <span>Cargar archivo CSV, JSON o TXT</span>
          <input
            type="file"
            accept=".csv,.json,.txt,text/csv,application/json,text/plain"
            className="visually-hidden"
            onChange={handleFile}
          />
        </label>

        <label>
          Lista de pistas (metadatos)
          <textarea
            rows={7}
            placeholder={"Sol Nocturno - Luz de Madrugada\nTrack Name,Artist Name(s)\nAurora,Echoes"}
            value={rawText}
            onChange={(event) => setRawText(event.currentTarget.value)}
          />
        </label>

        {error && (
          <div className={canRetryAnalyze ? "notice notice-error notice-with-action" : "notice notice-error"} role="alert">
            <span>{error}</span>
            {canRetryAnalyze && (
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={analyze}
              >
                Reintentar
              </button>
            )}
          </div>
        )}

        <div className="form-actions">
          <button
            type="button"
            className="button button-primary"
            disabled={busy || !rawText.trim()}
            onClick={analyze}
          >
            {busy ? "Comparando…" : "Buscar coincidencias"}
          </button>
          {(rawText.trim() || results !== null || playlistName !== "Lista importada") && (
            <button
              type="button"
              className="button button-ghost"
              disabled={busy || creating}
              onClick={resetForm}
            >
              Limpiar
            </button>
          )}
          <RouteLink href="/library" navigate={navigate} className="button button-secondary">
            Volver a Biblioteca
          </RouteLink>
        </div>
      </div>

      {results && (
        <div className="hero-section">
          <div className="collection-heading">
            <h2>
              Coincidencias: {uniqueMatchedIds.length} de {results.length}
            </h2>
            {auth.status === "authenticated" && uniqueMatchedIds.length > 0 && (
              <button
                type="button"
                className="button button-primary"
                disabled={creating}
                onClick={createFromMatches}
              >
                <IconCheck size={16} />
                <span>{creating ? "Creando…" : "Crear playlist con coincidencias"}</span>
              </button>
            )}
          </div>
          {auth.status !== "authenticated" && uniqueMatchedIds.length > 0 && (
            <p className="notice" role="status">
              Inicia sesión para guardar esta selección como playlist en tu cuenta.
            </p>
          )}
          <ul className="import-result-list">
            {results.map((item, index) => (
              <li
                key={`${item.input.title}-${index}`}
                className={item.matchedTrack ? "import-result-row is-matched" : "import-result-row"}
              >
                <div>
                  <strong>{item.input.title}</strong>
                  <span>{item.input.artist || "Artista no indicado"}</span>
                </div>
                {item.matchedTrack ? (
                  <span className="playlist-badge import-badge-ok">
                    Encontrado ({Math.round(item.confidence * 100)}%) · {item.matchedTrack.title}
                  </span>
                ) : (
                  <span className="playlist-badge">
                    Sin coincidencia en el catálogo
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
