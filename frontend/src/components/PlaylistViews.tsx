import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { playerStore } from "../stores/playerStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { handleTabListKeyDown } from "../utils/tablist";
import ConfirmDialog from "./ConfirmDialog";
import { openHelpModal } from "./HelpModal";
import {
  IconChevronDown,
  IconChevronUp,
  IconFolder,
  IconPlay,
  IconPlus,
  IconUpload,
  IconX,
} from "./Icons";
import RouteLink from "./RouteLink";
import TrackRow from "./TrackRow";
import type { PublicTrack } from "../schemas/track";
import {
  type PlaylistMember,
  type PlaylistSummary,
  type PlaylistTrack,
} from "../schemas/playlist";
import { ApiRequestError } from "../services/api-client";
import { getAuthService } from "../services/auth-service";
import { getCatalogService } from "../services/catalog-service";
import { getPlaylistService } from "../services/playlist-service";
import { persistPlaylistOrder } from "../services/playlist-order";
import { useAuthStore } from "../stores/authStore";
import { getOfflineStore, useOfflineStore } from "../stores/offlineStore";
import { showToast } from "../stores/toastStore";
import { formatPlaylistRole } from "../utils/labels";

function messageFromError(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError ? error.message : fallback;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

async function loadAllTracks(
  playlistId: string,
  signal?: AbortSignal,
): Promise<PlaylistTrack[]> {
  const tracks: PlaylistTrack[] = [];
  let cursor: string | undefined;
  do {
    const page = await getPlaylistService().listTracks(playlistId, 100, cursor, signal);
    tracks.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return tracks;
}

export function LibraryView({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const auth = useAuthStore();
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [loading, setLoading] = useState(auth.status === "checking");
  const [creating, setCreating] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmDiscardCreate, setConfirmDiscardCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [filterText, setFilterText] = useState("");
  const createNameRef = useRef<HTMLInputElement | null>(null);

  const requestCloseCreate = (): void => {
    if (creating) {
      return;
    }
    if (name.trim().length > 0 || description.trim().length > 0) {
      setConfirmDiscardCreate(true);
      return;
    }
    setCreateOpen(false);
    setCreateError(null);
  };

  const createDialogRef = useAccessibleDialog({
    open: createOpen,
    onClose: requestCloseCreate,
  });

  useEffect(() => {
    if (auth.status !== "authenticated") {
      setPlaylists([]);
      setNextCursor(null);
      setLoading(auth.status === "checking");
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void getPlaylistService().list(100, undefined, controller.signal).then((page) => {
      setPlaylists(page.items);
      setNextCursor(page.nextCursor);
      setLoading(false);
    }).catch((requestError: unknown) => {
      if (!controller.signal.aborted) {
        if (requestError instanceof ApiRequestError && requestError.status === 401) {
          getAuthService().markUnauthenticated();
        } else {
          setError(messageFromError(requestError, "No se pudo cargar la biblioteca."));
        }
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [auth.status, retryKey]);

  const openCreateModal = (): void => {
    setName("");
    setDescription("");
    setVisibility("PRIVATE");
    setCreateError(null);
    setCreateOpen(true);
  };

  const createPlaylist = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setCreateError("Escribe un nombre para la playlist.");
      createNameRef.current?.focus();
      return;
    }
    setCreating(true);
    setCreateError(null);
    void getPlaylistService().create({
      name: trimmedName,
      description: description.trim() ? description.trim() : undefined,
      visibility,
    }).then((playlist) => {
      setCreateOpen(false);
      setCreateError(null);
      navigate(`/playlists/${playlist.id}`);
    }).catch((requestError: unknown) => {
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        setCreateOpen(false);
        getAuthService().markUnauthenticated();
      } else {
        setCreateError(messageFromError(requestError, "No se pudo crear la playlist."));
      }
      setCreating(false);
    });
  };

  const loadMore = (): void => {
    if (!nextCursor || loadingMore) {
      return;
    }
    setLoadingMore(true);
    setError(null);
    void getPlaylistService().list(100, nextCursor).then((page) => {
      setPlaylists((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    }).catch((requestError: unknown) => {
      setError(messageFromError(requestError, "No se pudieron cargar más playlists."));
    }).finally(() => setLoadingMore(false));
  };

  return (
    <section aria-labelledby="library-heading">
      <div className="section-heading">
        <div>
          <h1 id="library-heading">Biblioteca</h1>
        </div>
        {auth.status === "authenticated" && (
          <button
            type="button"
            className="button button-primary"
            onClick={openCreateModal}
          >
            <IconPlus size={16} />
            <span>Nueva playlist</span>
          </button>
        )}
      </div>
      <p className="section-description">Organiza tus playlists, importa listas o abre archivos locales.</p>
      <div className="library-toolbar">
        <RouteLink href="/import" navigate={navigate} className="button button-secondary shortcut-pill">
          <IconUpload size={16} />
          <span>Importar playlist</span>
        </RouteLink>
        <RouteLink href="/local" navigate={navigate} className="button button-secondary shortcut-pill">
          <IconFolder size={16} />
          <span>Música local</span>
        </RouteLink>
      </div>
      {auth.status === "anonymous" && (
        <p className="empty-state">
          Inicia sesión para crear y administrar tus playlists.{" "}
          <RouteLink href="/login" navigate={navigate}>Iniciar sesión</RouteLink>
        </p>
      )}
      {auth.status === "unavailable" && (
        <div className="notice notice-error notice-with-action" role="alert">
          <span>No se pudo verificar tu sesión. Comprueba la conexión e inténtalo de nuevo.</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void getAuthService().refresh()}
          >
            Reintentar
          </button>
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

      {auth.status === "authenticated" && (
        <>
          <div className="collection-heading">
            <h2>Playlists disponibles</h2>
          </div>
          {loading && (
            <div className="skeleton-list" role="status" aria-label="Cargando playlists">
              <div className="skeleton-row" />
              <div className="skeleton-row" />
            </div>
          )}
          {!loading && !error && playlists.length === 0 && (
            <p className="empty-state">Todavía no hay playlists en tu biblioteca. Pulsa «Nueva playlist» para empezar.</p>
          )}
        </>
      )}
      {!loading && playlists.length > 0 && (() => {
        const query = filterText.trim().toLocaleLowerCase();
        const visiblePlaylists = query
          ? playlists.filter((playlist) => (
            playlist.name.toLocaleLowerCase().includes(query)
            || (playlist.description ?? "").toLocaleLowerCase().includes(query)
            || formatPlaylistRole(playlist.role).toLocaleLowerCase().includes(query)
          ))
          : playlists;
        return (
          <>
            {playlists.length >= 2 && (
              <div className="library-filter-bar">
                <label className="visually-hidden" htmlFor="library-filter-input">
                  Filtrar playlists
                </label>
                <input
                  id="library-filter-input"
                  type="search"
                  placeholder="Filtrar por nombre o rol…"
                  value={filterText}
                  onChange={(event) => setFilterText(event.currentTarget.value)}
                />
              </div>
            )}
            {visiblePlaylists.length === 0 ? (
              <p className="empty-state">No hay playlists que coincidan con «{filterText.trim()}».</p>
            ) : (
              <ul className="playlist-list">
                {visiblePlaylists.map((playlist) => {
                  const palette = deriveAmbientPalette(playlist.name);
                  return (
                    <li key={playlist.id}>
                      <RouteLink
                        href={`/playlists/${playlist.id}`}
                        navigate={navigate}
                        className="playlist-card-link"
                      >
                        <span
                          className="playlist-cover-thumb"
                          aria-hidden="true"
                          style={{
                            background: `linear-gradient(135deg, ${palette.coverStart}, ${palette.coverEnd})`,
                          }}
                        >
                          <IconFolder size={22} />
                        </span>
                        <span className="playlist-card-body">
                          <strong>{playlist.name}</strong>
                          <span>
                            {playlist.description || "Sin descripción"} · {playlist.trackCount}{" "}
                            {playlist.trackCount === 1 ? "pista" : "pistas"}
                          </span>
                          <span className="playlist-badge">
                            {playlist.visibility === "PUBLIC" ? "Pública" : "Privada"} · {formatPlaylistRole(playlist.role)}
                          </span>
                        </span>
                      </RouteLink>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        );
      })()}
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

      {createOpen && createPortal(
        <div
          className="eq-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-playlist-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              requestCloseCreate();
            }
          }}
        >
          <div ref={createDialogRef} tabIndex={-1} className="eq-sheet">
            <header className="eq-header">
              <div>
                <h2 id="create-playlist-title">Nueva playlist</h2>
                <span className="eq-subtitle">Crea una colección en tu biblioteca</span>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Cerrar creación de playlist"
                onClick={requestCloseCreate}
              >
                <IconX size={20} />
              </button>
            </header>
            <form className="feedback-form" onSubmit={createPlaylist} noValidate>
              <label className="filter-field">
                Nombre
                <input
                  ref={createNameRef}
                  required
                  maxLength={100}
                  placeholder="Ej. Noche acústica"
                  aria-invalid={createError ? "true" : undefined}
                  aria-describedby={createError ? "create-playlist-error" : undefined}
                  value={name}
                  onChange={(event) => {
                    setName(event.currentTarget.value);
                    if (createError) {
                      setCreateError(null);
                    }
                  }}
                />
              </label>
              <label className="lyrics-editor-textarea-label">
                Descripción
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder="Opcional"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                />
              </label>
              <label className="filter-field">
                Visibilidad
                <select
                  value={visibility}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (value === "PRIVATE" || value === "PUBLIC") {
                      setVisibility(value);
                    }
                  }}
                >
                  <option value="PRIVATE">Privada</option>
                  <option value="PUBLIC">Pública</option>
                </select>
              </label>
              {createError && <p id="create-playlist-error" className="notice notice-error" role="alert">{createError}</p>}
              <div className="form-actions">
                <button type="submit" className="button button-primary" disabled={creating}>
                  {creating ? "Creando…" : "Crear playlist"}
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={requestCloseCreate}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
          <ConfirmDialog
            open={confirmDiscardCreate}
            title="¿Descartar nueva playlist?"
            message="Tienes datos sin guardar. Si cierras ahora, se perderá lo escrito."
            confirmLabel="Descartar"
            danger
            onCancel={() => setConfirmDiscardCreate(false)}
            onConfirm={() => {
              setConfirmDiscardCreate(false);
              setCreateOpen(false);
              setCreateError(null);
            }}
          />
        </div>,
        document.body,
      )}
    </section>
  );
}

export function PlaylistDetailView({
  playlistId,
  navigate,
}: {
  playlistId: string;
  navigate: (path: string) => void;
}) {
  const offline = useOfflineStore();
  const [playlist, setPlaylist] = useState<PlaylistSummary | null>(null);
  const [tracks, setTracks] = useState<PlaylistTrack[]>([]);
  const confirmedTracks = useRef<PlaylistTrack[]>([]);
  const draggedTrackId = useRef<string | null>(null);
  const [members, setMembers] = useState<PlaylistMember[]>([]);
  const [availableTracks, setAvailableTracks] = useState<PublicTrack[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<"EDITOR" | "VIEWER">("VIEWER");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [downloadingPlaylist, setDownloadingPlaylist] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracksError, setTracksError] = useState<string | null>(null);
  const [manageError, setManageError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [detailTab, setDetailTab] = useState<"tracks" | "manage" | "members">("tracks");
  const [detailRetryKey, setDetailRetryKey] = useState(0);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    action: () => void;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const load = async (): Promise<void> => {
      try {
        const summary = await getPlaylistService().get(playlistId, controller.signal);
        const loadedTracks = await loadAllTracks(playlistId, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        setPlaylist(summary);
        setName(summary.name);
        setDescription(summary.description ?? "");
        setVisibility(summary.visibility);
        setTracks(loadedTracks);
        confirmedTracks.current = loadedTracks;
        if (summary.role === "OWNER" || summary.role === "EDITOR") {
          try {
            const catalog = await getCatalogService().listTracks(controller.signal);
            if (!controller.signal.aborted) {
              setAvailableTracks(catalog);
            }
          } catch (catalogError: unknown) {
            if (!controller.signal.aborted) {
              setTracksError(messageFromError(catalogError, "No se pudo cargar el catálogo de pistas."));
            }
          }
          try {
            const result = await getPlaylistService().listMembers(
              playlistId,
              controller.signal,
            );
            if (!controller.signal.aborted) {
              setMembers(result.items);
            }
          } catch (membersRequestError: unknown) {
            if (!controller.signal.aborted) {
              setMemberError(messageFromError(membersRequestError, "No se pudieron cargar los miembros de la playlist."));
            }
          }
        }
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      } catch (requestError: unknown) {
        if (!controller.signal.aborted) {
          setError(messageFromError(requestError, "No se pudo cargar la playlist."));
          setLoading(false);
        }
      }
    };
    void load();
    return () => controller.abort();
  }, [playlistId, detailRetryKey]);

  const canEdit = playlist?.role === "OWNER" || playlist?.role === "EDITOR";
  const isOwner = playlist?.role === "OWNER";
  const existingTrackIds = new Set(tracks.map(({ track }) => track.id));

  const refreshTracks = async (): Promise<void> => {
    const loadedTracks = await loadAllTracks(playlistId);
    setTracks(loadedTracks);
    confirmedTracks.current = loadedTracks;
  };

  const moveTrack = (trackId: string, destination: number): void => {
    if (!canEdit || savingOrder) {
      return;
    }
    const currentIndex = tracks.findIndex(({ track }) => track.id === trackId);
    if (currentIndex < 0 || destination < 0 || destination >= tracks.length || currentIndex === destination) {
      return;
    }
    const next = [...tracks];
    const [moved] = next.splice(currentIndex, 1);
    if (!moved) {
      return;
    }
    next.splice(destination, 0, moved);
    setTracks(next);
    setSavingOrder(true);
    setTracksError(null);
    void persistPlaylistOrder(
      tracks,
      currentIndex,
      destination,
      ({ track }) => track.id,
      (trackIds) => getPlaylistService().reorder(playlistId, trackIds),
    ).then((result) => {
      if (result.ok) {
        confirmedTracks.current = result.items;
        setTracks(result.items);
        setAnnouncement(`Pista movida a la posición ${destination + 1} de ${result.items.length}.`);
        return;
      }
      setTracks(result.items);
      setTracksError(messageFromError(result.error, "No se pudo guardar el nuevo orden."));
      setAnnouncement("No se guardó el cambio; se restauró el orden anterior.");
    }).finally(() => setSavingOrder(false));
  };

  const updatePlaylist = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canEdit || saving) {
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      setManageError("El nombre de la playlist no puede estar vacío.");
      return;
    }
    setSaving(true);
    setManageError(null);
    void getPlaylistService().update(playlistId, {
      name: trimmedName,
      description: description.trim() ? description.trim() : null,
      ...(isOwner ? { visibility } : {}),
    }).then((updated) => {
      setPlaylist(updated);
      setAnnouncement("Playlist actualizada.");
      showToast("Cambios de la playlist guardados.");
    }).catch((requestError: unknown) => {
      setManageError(messageFromError(requestError, "No se pudo actualizar la playlist."));
    }).finally(() => setSaving(false));
  };

  const deletePlaylist = (): void => {
    if (!isOwner) {
      return;
    }
    setPendingConfirm({
      title: "Eliminar playlist",
      message: "¿Eliminar esta playlist? Los archivos de audio no se borrarán.",
      confirmLabel: "Eliminar playlist",
      danger: true,
      action: () => {
        setSaving(true);
        setManageError(null);
        void getPlaylistService().delete(playlistId).then(() => {
          navigate("/library");
        }).catch((requestError: unknown) => {
          setManageError(messageFromError(requestError, "No se pudo eliminar la playlist."));
          setSaving(false);
        });
      },
    });
  };

  const addTrack = (): void => {
    if (!canEdit || !selectedTrackId) {
      return;
    }
    const addedTitle = availableTracks.find((track) => track.id === selectedTrackId)?.title;
    setSaving(true);
    setTracksError(null);
    void getPlaylistService().addTracks(playlistId, [selectedTrackId]).then(async () => {
      await refreshTracks();
      setSelectedTrackId("");
      showToast(addedTitle
        ? `Pista añadida: ${addedTitle}`
        : "Pista añadida a la playlist.");
    }).catch((requestError: unknown) => {
      setTracksError(messageFromError(requestError, "No se pudo añadir la pista."));
    }).finally(() => setSaving(false));
  };

  const removeTrack = (trackId: string, title: string): void => {
    if (!canEdit) {
      return;
    }
    setPendingConfirm({
      title: "Quitar pista",
      message: `¿Quitar «${title}» de esta playlist?`,
      confirmLabel: "Quitar pista",
      danger: true,
      action: () => {
        setSaving(true);
        setTracksError(null);
        void getPlaylistService().removeTrack(playlistId, trackId).then(async () => {
          await refreshTracks();
          showToast(`Pista quitada: ${title}`);
        }).catch((requestError: unknown) => {
          setTracksError(messageFromError(requestError, "No se pudo quitar la pista."));
        }).finally(() => setSaving(false));
      },
    });
  };

  const addMember = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!isOwner) {
      return;
    }
    const trimmedEmail = memberEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setMemberError("Introduce un correo electrónico válido.");
      return;
    }
    setSaving(true);
    setMemberError(null);
    void getPlaylistService().inviteMemberByEmail(playlistId, trimmedEmail, memberRole)
      .then(async () => {
        const result = await getPlaylistService().listMembers(playlistId);
        setMembers(result.items);
        setMemberEmail("");
        showToast("Miembro añadido a la playlist.");
      }).catch((requestError: unknown) => {
        setMemberError(messageFromError(requestError, "No se pudo añadir al miembro."));
      }).finally(() => setSaving(false));
  };

  const removeMember = (userId: string): void => {
    if (!isOwner) {
      return;
    }
    setPendingConfirm({
      title: "Quitar miembro",
      message: "¿Quitar a este miembro de la playlist?",
      confirmLabel: "Quitar miembro",
      danger: true,
      action: () => {
        setSaving(true);
        setMemberError(null);
        void getPlaylistService().removeMember(playlistId, userId).then(() => {
          setMembers((current) => current.filter((member) => member.userId !== userId));
          showToast("Miembro quitado de la playlist.");
        }).catch((requestError: unknown) => {
          setMemberError(messageFromError(requestError, "No se pudo quitar al miembro."));
        }).finally(() => setSaving(false));
      },
    });
  };

  const downloadPlaylist = (): void => {
    if (!playlist || tracks.length === 0 || downloadingPlaylist) {
      return;
    }
    const estimatedBytes = tracks.reduce(
      (total, { track }) => total + track.sizeBytes,
      0,
    );
    const freeSpace = offline.storage.availableBytes === null
      ? "desconocido"
      : formatBytes(offline.storage.availableBytes);
    setPendingConfirm({
      title: "Descargar playlist offline",
      message: `Se descargarán ${tracks.length} pistas (${formatBytes(estimatedBytes)} aprox.). Espacio disponible estimado: ${freeSpace}.`,
      confirmLabel: "Descargar",
      danger: false,
      action: () => {
        setDownloadingPlaylist(true);
        setError(null);
        void getOfflineStore().downloadPlaylist({
          id: playlist.id,
          name: playlist.name,
          visibility: playlist.visibility,
          updatedAt: playlist.updatedAt,
        }, tracks.map(({ track }) => track)).catch((downloadError: unknown) => {
          setError(messageFromError(downloadError, "No se pudo completar la descarga offline."));
        }).finally(() => setDownloadingPlaylist(false));
      },
    });
  };

  const available = availableTracks.filter((track) => !existingTrackIds.has(track.id));
  const offlinePlaylist = playlist
    ? offline.playlists.find(({ playlistId }) => playlistId === playlist.id)
    : undefined;
  const playlistProgress = playlist ? offline.playlistProgress[playlist.id] : undefined;

  return (
    <section aria-labelledby={playlist ? "playlist-heading" : undefined}>
      <RouteLink href="/library" navigate={navigate} className="button button-ghost button-sm back-nav-btn">
        ← Biblioteca
      </RouteLink>
      {loading && <p role="status">Cargando playlist…</p>}
      {error && (
        <div className="notice notice-error notice-with-action" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setDetailRetryKey((prev) => prev + 1)}
          >
            Reintentar
          </button>
        </div>
      )}
      {!loading && playlist && (() => {
        const detailTabs: Array<"tracks" | "manage" | "members"> = canEdit
          ? ["tracks", "manage", "members"]
          : ["tracks"];
        const playlistPalette = deriveAmbientPalette(playlist.name);
        const playAll = (): void => {
          if (tracks.length === 0) {
            return;
          }
          void playerStore.setQueue(tracks.map(({ track }) => track), 0).catch(() => {
            setError("No se pudo iniciar la reproducción de la playlist.");
          });
        };
        return (
        <>
          <header
            className="hero-banner"
            style={{
              "--hero-start": playlistPalette.coverStart,
              "--hero-end": playlistPalette.primary,
              "--hero-accent": playlistPalette.accent,
            } as React.CSSProperties}
          >
            <div className="hero-copy">
              <p className="eyebrow">{playlist.visibility === "PUBLIC" ? "Playlist pública" : "Playlist privada"}</p>
              <h1 id="playlist-heading">{playlist.name}</h1>
              <p className="hero-meta">
                {playlist.description || "Sin descripción"} · {tracks.length} pistas · Rol: {formatPlaylistRole(playlist.role)}
              </p>
            </div>
            <button
              type="button"
              className="hero-play-btn"
              aria-label={`Reproducir playlist ${playlist.name}`}
              disabled={tracks.length === 0}
              onClick={playAll}
            >
              <IconPlay size={24} />
            </button>
          </header>

          {tracks.length > 0 && (
            <div className="form-actions playlist-offline-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={downloadingPlaylist}
                onClick={downloadPlaylist}
              >
                {downloadingPlaylist
                  ? `Descargando ${playlistProgress?.completed ?? 0}/${playlistProgress?.total ?? tracks.length}`
                  : offlinePlaylist?.downloadState === "completed"
                    ? "Actualizar descarga offline"
                    : "Descargar playlist offline"}
              </button>
              {offlinePlaylist?.downloadState === "completed" && (
                <span className="playlist-download-status">Disponible offline</span>
              )}
            </div>
          )}

          {announcement && (
            <p className="notice status-feedback" role="status" aria-live="polite">{announcement}</p>
          )}

          {canEdit && (
            <div
              className="search-source-tabs playlist-detail-tabs"
              role="tablist"
              aria-label="Secciones de la playlist"
              onKeyDown={(event) => handleTabListKeyDown(event, detailTabs, detailTab, setDetailTab)}
            >
              <button
                type="button"
                id="playlist-tab-tracks"
                role="tab"
                aria-selected={detailTab === "tracks"}
                aria-controls="playlist-panel-tracks"
                tabIndex={detailTab === "tracks" ? 0 : -1}
                className={detailTab === "tracks" ? "source-tab active" : "source-tab"}
                onClick={() => setDetailTab("tracks")}
              >
                Pistas ({tracks.length})
              </button>
              <button
                type="button"
                id="playlist-tab-manage"
                role="tab"
                aria-selected={detailTab === "manage"}
                aria-controls="playlist-panel-manage"
                tabIndex={detailTab === "manage" ? 0 : -1}
                className={detailTab === "manage" ? "source-tab active" : "source-tab"}
                onClick={() => setDetailTab("manage")}
              >
                Gestionar
              </button>
              <button
                type="button"
                id="playlist-tab-members"
                role="tab"
                aria-selected={detailTab === "members"}
                aria-controls="playlist-panel-members"
                tabIndex={detailTab === "members" ? 0 : -1}
                className={detailTab === "members" ? "source-tab active" : "source-tab"}
                onClick={() => setDetailTab("members")}
              >
                Miembros ({members.length})
              </button>
            </div>
          )}

          {canEdit && detailTab === "manage" && (
            <div
              key="manage"
              id="playlist-panel-manage"
              role="tabpanel"
              aria-labelledby="playlist-tab-manage"
              className="tab-panel-view"
            >
            <form className="playlist-create-form playlist-edit-form" onSubmit={updatePlaylist} noValidate>
              <h2>Detalles</h2>
              <label>
                Nombre
                <input
                  required
                  maxLength={100}
                  aria-invalid={manageError ? "true" : undefined}
                  value={name}
                  onChange={(event) => {
                    setName(event.currentTarget.value);
                    if (manageError) {
                      setManageError(null);
                    }
                  }}
                />
              </label>
              <label>
                Descripción
                <textarea maxLength={500} value={description} onChange={(event) => setDescription(event.currentTarget.value)} />
              </label>
              {isOwner && (
                <label>
                  Visibilidad
                  <select
                    value={visibility}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      if (value === "PRIVATE" || value === "PUBLIC") {
                        setVisibility(value);
                      }
                    }}
                  >
                    <option value="PRIVATE">Privada</option>
                    <option value="PUBLIC">Pública</option>
                  </select>
                </label>
              )}
              {manageError && <p className="notice notice-error" role="alert">{manageError}</p>}
              <div className="form-actions">
                <button className="button button-primary" disabled={saving}>Guardar cambios</button>
                {isOwner && (
                  <button className="button button-danger" type="button" disabled={saving} onClick={deletePlaylist}>
                    Eliminar playlist
                  </button>
                )}
              </div>
            </form>
            </div>
          )}

          {detailTab === "tracks" && (
          <div
            key="tracks"
            id="playlist-panel-tracks"
            role={canEdit ? "tabpanel" : undefined}
            aria-labelledby={canEdit ? "playlist-tab-tracks" : undefined}
            className="tab-panel-view"
          >
          {canEdit && (
            <div className="add-track-form">
              <label htmlFor="playlist-track-select">Añadir una pista</label>
              <select
                id="playlist-track-select"
                value={selectedTrackId}
                onChange={(event) => setSelectedTrackId(event.currentTarget.value)}
              >
                <option value="">Selecciona una pista</option>
                {available.map((track) => (
                  <option value={track.id} key={track.id}>
                    {track.title} — {track.artist.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button button-secondary"
                disabled={saving || savingOrder || !selectedTrackId}
                onClick={addTrack}
              >
                Añadir pista
              </button>
            </div>
          )}
          {tracksError && <p className="notice notice-error" role="alert">{tracksError}</p>}
          <div className="collection-heading">
            <h2>Pistas</h2>
            {savingOrder && <span role="status">Guardando orden…</span>}
          </div>
          <p id="reorder-help" className="section-description">
            {canEdit
              ? "Usa el menú ⋯ para reordenar o quitar pistas; en escritorio también puedes arrastrar o pulsar Alt + ↑/↓."
              : "Orden de reproducción de esta playlist."}
          </p>
          {tracks.length === 0 && <p className="empty-state">Esta playlist todavía no tiene pistas.</p>}
          {tracks.length > 0 && (
            <ul
              className="track-list playlist-track-list"
              aria-label="Pistas de la playlist"
              aria-describedby={canEdit ? "reorder-help" : undefined}
            >
              {tracks.map(({ track }, index) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  navigate={navigate}
                  showFavorite={false}
                  showAddToPlaylist={false}
                  showAddToQueue
                  extraMenuItems={canEdit ? [
                    {
                      id: "move-up",
                      label: "Mover arriba",
                      icon: <IconChevronUp size={16} />,
                      disabled: saving || savingOrder || index === 0,
                      onSelect: () => moveTrack(track.id, index - 1),
                    },
                    {
                      id: "move-down",
                      label: "Mover abajo",
                      icon: <IconChevronDown size={16} />,
                      disabled: saving || savingOrder || index === tracks.length - 1,
                      onSelect: () => moveTrack(track.id, index + 1),
                    },
                    {
                      id: "remove-from-playlist",
                      label: "Quitar de la playlist",
                      icon: <IconX size={16} />,
                      danger: true,
                      disabled: saving || savingOrder,
                      onSelect: () => removeTrack(track.id, track.title),
                    },
                  ] : undefined}
                  rowProps={{
                    draggable: canEdit && !savingOrder,
                    onDragStart: () => { draggedTrackId.current = track.id; },
                    onDragOver: (event) => {
                      if (canEdit && !savingOrder) {
                        event.preventDefault();
                      }
                    },
                    onDrop: (event) => {
                      event.preventDefault();
                      const sourceId = draggedTrackId.current;
                      draggedTrackId.current = null;
                      if (sourceId) {
                        moveTrack(sourceId, index);
                      }
                    },
                    onDragEnd: () => { draggedTrackId.current = null; },
                    onKeyDown: (event) => {
                      if (
                        !canEdit
                        || savingOrder
                        || event.defaultPrevented
                        || !event.altKey
                        || (event.key !== "ArrowUp" && event.key !== "ArrowDown")
                      ) {
                        return;
                      }
                      event.preventDefault();
                      moveTrack(track.id, index + (event.key === "ArrowUp" ? -1 : 1));
                    },
                  }}
                  actions={<span className="track-position" aria-hidden="true">{index + 1}</span>}
                />
              ))}
            </ul>
          )}
          </div>
          )}

          {canEdit && detailTab === "members" && (
            <section
              key="members"
              id="playlist-panel-members"
              role="tabpanel"
              aria-labelledby="playlist-tab-members"
              className="members-section tab-panel-view"
            >
              <h2 id="members-heading">Miembros</h2>
              <p className="section-description">
                Invita colaboradores por correo con rol Lector o Editor.{" "}
                <button
                  type="button"
                  className="inline-help-link"
                  onClick={() => openHelpModal("playlists")}
                >
                  Cómo funcionan los permisos
                </button>
              </p>
              {members.length === 0 && <p className="section-description">No hay miembros añadidos.</p>}
              <ul className="member-list">
                {members.map((member) => (
                  <li key={member.userId}>
                    <span>{member.displayName} · {formatPlaylistRole(member.role)}</span>
                    {isOwner && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar a ${member.displayName} de la playlist`}
                        disabled={saving}
                        onClick={() => removeMember(member.userId)}
                      >
                        <IconX size={16} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {isOwner && (
                <form className="member-form" onSubmit={addMember} noValidate>
                  <label>
                    Correo del colaborador
                    <input
                      type="email"
                      required
                      maxLength={254}
                      placeholder="colaborador@correo.com"
                      aria-invalid={memberError ? "true" : undefined}
                      aria-describedby="member-email-hint"
                      value={memberEmail}
                      onChange={(event) => {
                        setMemberEmail(event.currentTarget.value);
                        if (memberError) {
                          setMemberError(null);
                        }
                      }}
                    />
                    <small id="member-email-hint" className="field-hint">
                      Escribe el correo con el que la persona se registró en SoundVault.
                    </small>
                  </label>
                  <label>
                    Permiso
                    <select
                      value={memberRole}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        if (value === "EDITOR" || value === "VIEWER") {
                          setMemberRole(value);
                        }
                      }}
                    >
                      <option value="VIEWER">Lector</option>
                      <option value="EDITOR">Editor</option>
                    </select>
                  </label>
                  <button className="button button-secondary" disabled={saving}>
                    {saving ? "Invitando…" : "Invitar miembro"}
                  </button>
                  {memberError && (
                    <p className="notice notice-error member-form-error" role="alert">
                      {memberError}
                    </p>
                  )}
                </form>
              )}
            </section>
          )}
        </>
        );
      })()}
      <ConfirmDialog
        open={pendingConfirm !== null}
        title={pendingConfirm?.title ?? ""}
        message={pendingConfirm?.message ?? ""}
        confirmLabel={pendingConfirm?.confirmLabel ?? "Confirmar"}
        danger={pendingConfirm?.danger ?? true}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const action = pendingConfirm?.action;
          setPendingConfirm(null);
          action?.();
        }}
      />
    </section>
  );
}
