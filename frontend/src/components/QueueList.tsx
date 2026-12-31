import { useState } from "react";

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
      const singleItem = audius.queue.length === 1 ? audius.queue[0] : null;
      audiusPlayer.clearQueue();
      onQueueCleared?.("audius");
      if (singleItem) {
        showToast("Cola de Audius vaciada.", {
          action: {
            label: "Deshacer",
            onAction: () => {
              audiusPlayer.restoreQueueEntry(singleItem, 0);
              showToast(`Restaurada en la cola: ${singleItem.title}`);
            },
          },
        });
      } else {
        showToast("Cola de Audius vaciada.");
      }
    } else if (isLocal) {
      const singleItem = local.tracks.length === 1 ? local.tracks[0] : null;
      if (singleItem) {
        localPlayer.removeTrack(singleItem.id, true);
        onQueueCleared?.("local");
        showToast("Lista local vaciada.", {
          action: {
            label: "Deshacer",
            onAction: () => {
              localPlayer.restoreTrack(singleItem, 0);
              showToast(`Restaurada en lista local: ${singleItem.title}`);
            },
          },
        });
      } else {
        localPlayer.clearQueue();
        onQueueCleared?.("local");
        showToast("Lista local vaciada.");
      }
    } else {
      const singleEntry = player.queue.length === 1 ? player.queue[0] : null;
      playerStore.clearQueue();
      onQueueCleared?.("catalog");
      if (singleEntry) {
        showToast("Cola vaciada.", {
          action: {
            label: "Deshacer",
            onAction: () => {
              playerStore.restoreQueueEntry(singleEntry.track, 0);
              showToast(`Restaurada en la cola: ${singleEntry.track.title}`);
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
                          audiusPlayer.removeFromQueue(item.id);
                          showToast(`Quitada de la cola: ${item.title}`, {
                            action: {
                              label: "Deshacer",
                              onAction: () => {
                                audiusPlayer.restoreQueueEntry(item, index);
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
                          localPlayer.removeTrack(item.id, true);
                          showToast(`Quitada de la lista local: ${item.title}`, {
                            action: {
                              label: "Deshacer",
                              onAction: () => {
                                localPlayer.restoreTrack(item, index);
                                showToast(`Restaurada en lista local: ${item.title}`);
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
                          void playerStore.removeFromQueue(entry.entryId).then(() => {
                            showToast(`Quitada de la cola: ${removedTrack.title}`, {
                              action: {
                                label: "Deshacer",
                                onAction: () => {
                                  playerStore.restoreQueueEntry(removedTrack, index);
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
                );
              })}
            </ol>
          )}
        </>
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
    </>
  );
}
