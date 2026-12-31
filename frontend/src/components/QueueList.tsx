import { useState, type KeyboardEvent } from "react";

import { getAudiusPlayer, type AudiusPlayerState } from "../audio/audius-player";
import { getLocalFilePlayer, type LocalPlayerState } from "../audio/local-file-player";
import type { ActivePlaybackSource } from "../audio/playback-coordinator";
import { getAudiusService } from "../services/audius-service";
import { playerStore, usePlayerStore } from "../stores/playerStore";
import { showToast } from "../stores/toastStore";
import ActionMenu, { type ActionMenuItem } from "./ActionMenu";
import ConfirmDialog from "./ConfirmDialog";
import {
  IconChevronDown,
  IconChevronUp,
  IconDownload,
  IconX,
} from "./Icons";

export interface QueueListProps {
  source: ActivePlaybackSource | "none";
  audius: AudiusPlayerState;
  local: LocalPlayerState;
  listClassName?: string;
  emptyClassName?: string;
  onQueueCleared?: (source: ActivePlaybackSource) => void;
  onAfterClear?: () => void;
}

export default function QueueList({
  source,
  audius,
  local,
  listClassName = "queue-list",
  emptyClassName = "empty-state",
  onQueueCleared,
  onAfterClear,
}: QueueListProps) {
  const player = usePlayerStore();
  const audiusPlayer = getAudiusPlayer();
  const localPlayer = getLocalFilePlayer();
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");

  const handleQueueKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
    total: number,
    title: string,
    move: (from: number, to: number) => void,
  ): void => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) {
      return;
    }
    const targetIndex = event.key === "ArrowUp" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= total) {
      return;
    }
    event.preventDefault();
    move(index, targetIndex);
    setLiveMessage(`${title} movida a la posición ${targetIndex + 1} de ${total}.`);
  };

  const isAudius = source === "audius";
  const isLocal = source === "local";
  const currentQueueLength = isAudius
    ? audius.queue.length
    : isLocal
      ? local.tracks.length
      : player.queue.length;

  const executeClearQueue = (): void => {
    setConfirmClearOpen(false);
    if (isAudius) {
      const snapshot = [...audius.queue];
      const prevIndex = audius.currentIndex;
      audiusPlayer.clearQueue();
      onQueueCleared?.("audius");
      if (snapshot.length > 0) {
        showToast("Cola de Audius vaciada.", {
          action: {
            label: "Deshacer",
            onAction: () => {
              audiusPlayer.restoreQueueSnapshot(snapshot, prevIndex);
              showToast(
                snapshot.length === 1
                  ? `Restaurada en la cola: ${snapshot[0]!.title}`
                  : `Cola de Audius restaurada (${snapshot.length} pistas).`,
              );
            },
          },
        });
      } else {
        showToast("Cola de Audius vaciada.");
      }
    } else if (isLocal) {
      const snapshot = [...local.tracks];
      const prevActiveId = local.activeTrackId;
      localPlayer.clearQueue(true);
      onQueueCleared?.("local");
      if (snapshot.length > 0) {
        showToast("Lista local vaciada.", {
          action: {
            label: "Deshacer",
            onAction: () => {
              localPlayer.restoreQueueSnapshot(snapshot, prevActiveId);
              showToast(
                snapshot.length === 1
                  ? `Restaurada en lista local: ${snapshot[0]!.title}`
                  : `Lista local restaurada (${snapshot.length} pistas).`,
              );
            },
          },
        });
      } else {
        showToast("Lista local vaciada.");
      }
    } else {
      const snapshot = player.queue.map((entry) => entry.track);
      const prevIndex = player.queue.findIndex((entry) => entry.entryId === player.currentEntryId);
      playerStore.clearQueue();
      onQueueCleared?.("catalog");
      if (snapshot.length > 0) {
        showToast("Cola vaciada.", {
          action: {
            label: "Deshacer",
            onAction: () => {
              playerStore.restoreQueueSnapshot(snapshot, prevIndex);
              showToast(
                snapshot.length === 1
                  ? `Restaurada en la cola: ${snapshot[0]!.title}`
                  : `Cola restaurada (${snapshot.length} pistas).`,
              );
            },
          },
        });
      } else {
        showToast("Cola vaciada.");
      }
    }
    onAfterClear?.();
  };

  const requestClearQueue = (): void => {
    if (currentQueueLength >= 2) {
      setConfirmClearOpen(true);
    } else {
      executeClearQueue();
    }
  };

  const triggerDownload = (url: string): void => {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "";
    anchor.rel = "noopener";
    anchor.click();
  };

  return (
    <>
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
          {audius.queue.length === 0 ? (
            <p className={emptyClassName}>La cola está vacía.</p>
          ) : (
            <ol className={listClassName}>
              {audius.queue.map((item, index) => {
                const menuItems: ActionMenuItem[] = [
                  {
                    id: "move-up",
                    label: "Mover arriba",
                    icon: <IconChevronUp size={16} />,
                    disabled: index === 0,
                    onSelect: () => audiusPlayer.moveQueueEntry(index, index - 1),
                  },
                  {
                    id: "move-down",
                    label: "Mover abajo",
                    icon: <IconChevronDown size={16} />,
                    disabled: index === audius.queue.length - 1,
                    onSelect: () => audiusPlayer.moveQueueEntry(index, index + 1),
                  },
                  ...(item.isDownloadable
                    ? [{
                        id: "download-mp3",
                        label: "Guardar MP3",
                        icon: <IconDownload size={16} />,
                        onSelect: () => triggerDownload(getAudiusService().downloadUrl(item.id)),
                      }]
                    : []),
                ];
                return (
                  <li
                    className={index === audius.currentIndex ? "queue-entry current" : "queue-entry"}
                    key={item.id}
                  >
                    <button
                      type="button"
                      className="queue-track"
                      aria-current={index === audius.currentIndex ? "true" : undefined}
                      onKeyDown={(event) => handleQueueKeyDown(
                        event,
                        index,
                        audius.queue.length,
                        item.title,
                        (from, to) => audiusPlayer.moveQueueEntry(from, to),
                      )}
                      onClick={() => audiusPlayer.playFromQueue(audius.queue, index)}
                    >
                      <strong>{item.title}</strong>
                      <span>{item.artist}</span>
                    </button>
                    <div className="queue-actions">
                      <ActionMenu
                        label={`Más acciones en cola para ${item.title}`}
                        items={menuItems}
                      />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${item.title} de la cola`}
                        onClick={() => {
                          const wasCurrent = index === audius.currentIndex
                            || audius.track?.id === item.id;
                          audiusPlayer.removeFromQueue(item.id);
                          showToast(`Quitada de la cola: ${item.title}`, {
                            action: {
                              label: "Deshacer",
                              onAction: () => {
                                audiusPlayer.restoreQueueEntry(item, index, wasCurrent);
                                showToast(
                                  wasCurrent
                                    ? `Restaurada y lista para reproducir: ${item.title}`
                                    : `Restaurada en la cola: ${item.title}`,
                                );
                              },
                            },
                          });
                        }}
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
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
          {local.tracks.length === 0 ? (
            <p className={emptyClassName}>La lista local está vacía.</p>
          ) : (
            <ol className={listClassName}>
              {local.tracks.map((item, index) => {
                const menuItems: ActionMenuItem[] = [
                  {
                    id: "move-up",
                    label: "Mover arriba",
                    icon: <IconChevronUp size={16} />,
                    disabled: index === 0,
                    onSelect: () => localPlayer.moveTrack(index, index - 1),
                  },
                  {
                    id: "move-down",
                    label: "Mover abajo",
                    icon: <IconChevronDown size={16} />,
                    disabled: index === local.tracks.length - 1,
                    onSelect: () => localPlayer.moveTrack(index, index + 1),
                  },
                ];
                return (
                  <li
                    className={item.id === local.activeTrackId ? "queue-entry current" : "queue-entry"}
                    key={item.id}
                  >
                    <button
                      type="button"
                      className="queue-track"
                      aria-current={item.id === local.activeTrackId ? "true" : undefined}
                      onKeyDown={(event) => handleQueueKeyDown(
                        event,
                        index,
                        local.tracks.length,
                        item.title,
                        (from, to) => localPlayer.moveTrack(from, to),
                      )}
                      onClick={() => localPlayer.playTrack(item)}
                    >
                      <strong>{item.title}</strong>
                      <span>{item.artist}</span>
                    </button>
                    <div className="queue-actions">
                      <ActionMenu
                        label={`Más acciones en lista para ${item.title}`}
                        items={menuItems}
                      />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${item.title} de la lista`}
                        onClick={() => {
                          const wasActive = local.activeTrackId === item.id
                            || local.track?.id === item.id;
                          localPlayer.removeTrack(item.id, true);
                          showToast(`Quitada de la lista local: ${item.title}`, {
                            action: {
                              label: "Deshacer",
                              onAction: () => {
                                localPlayer.restoreTrack(item, index, wasActive);
                                showToast(
                                  wasActive
                                    ? `Restaurada y lista para reproducir: ${item.title}`
                                    : `Restaurada en lista local: ${item.title}`,
                                );
                              },
                            },
                          });
                        }}
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      ) : (
        <>
          <div className="queue-panel-header">
            <h2>Siguiente en la cola ({player.queue.length})</h2>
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
          {player.queue.length === 0 ? (
            <p className={emptyClassName}>La cola está vacía.</p>
          ) : (
            <ol className={listClassName}>
              {player.queue.map((entry, index) => {
                const menuItems: ActionMenuItem[] = [
                  {
                    id: "move-up",
                    label: "Mover arriba",
                    icon: <IconChevronUp size={16} />,
                    disabled: index === 0,
                    onSelect: () => playerStore.moveQueueEntry(entry.entryId, index - 1),
                  },
                  {
                    id: "move-down",
                    label: "Mover abajo",
                    icon: <IconChevronDown size={16} />,
                    disabled: index === player.queue.length - 1,
                    onSelect: () => playerStore.moveQueueEntry(entry.entryId, index + 1),
                  },
                ];
                return (
                  <li
                    className={entry.entryId === player.currentEntryId ? "queue-entry current" : "queue-entry"}
                    key={entry.entryId}
                  >
                    <button
                      type="button"
                      className="queue-track"
                      aria-current={entry.entryId === player.currentEntryId ? "true" : undefined}
                      onKeyDown={(event) => handleQueueKeyDown(
                        event,
                        index,
                        player.queue.length,
                        entry.track.title,
                        (_from, to) => playerStore.moveQueueEntry(entry.entryId, to),
                      )}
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
                      <ActionMenu
                        label={`Más acciones en cola para ${entry.track.title}`}
                        items={menuItems}
                      />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${entry.track.title} de la cola`}
                        onClick={() => {
                          const removedTrack = entry.track;
                          const wasCurrent = entry.entryId === player.currentEntryId;
                          void playerStore.removeFromQueue(entry.entryId).then(() => {
                            showToast(`Quitada de la cola: ${removedTrack.title}`, {
                              action: {
                                label: "Deshacer",
                                onAction: () => {
                                  playerStore.restoreQueueEntry(removedTrack, index, wasCurrent);
                                  showToast(
                                    wasCurrent
                                      ? `Restaurada y lista para reproducir: ${removedTrack.title}`
                                      : `Restaurada en la cola: ${removedTrack.title}`,
                                  );
                                },
                              },
                            });
                          }).catch((error: unknown) => {
                            console.error("Queue update failed.", error instanceof Error ? error.message : String(error));
                            showToast(`Quitada de la cola: ${removedTrack.title} (no se pudo reproducir la siguiente).`, {
                              action: {
                                label: "Deshacer",
                                onAction: () => {
                                  playerStore.restoreQueueEntry(removedTrack, index, wasCurrent);
                                  showToast(
                                    wasCurrent
                                      ? `Restaurada y lista para reproducir: ${removedTrack.title}`
                                      : `Restaurada en la cola: ${removedTrack.title}`,
                                  );
                                },
                              },
                            });
                          });
                        }}
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {liveMessage}
      </p>
      <ConfirmDialog
        open={confirmClearOpen}
        title="¿Vaciar la cola?"
        message={`Se quitarán las ${currentQueueLength} pistas de la cola actual y se detendrá la reproducción.`}
        confirmLabel="Vaciar cola"
        danger
        onConfirm={executeClearQueue}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </>
  );
}
