import { useEffect, useState } from "react";

import type { PublicTrack } from "../schemas/track";
import { getCatalogService, type DiscoverResponse } from "../services/catalog-service";
import { playerStore, usePlayerStore } from "../stores/playerStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { formatIsoDateEs } from "../utils/labels";
import { IconDisc, IconPause, IconPlay, IconRadio } from "./Icons";
import RouteLink from "./RouteLink";
import TrackCover from "./TrackCover";

function MixRow({
  title,
  eyebrow,
  tracks,
  navigate,
}: {
  title: string;
  eyebrow: string;
  tracks: PublicTrack[];
  navigate: (path: string) => void;
}) {
  const player = usePlayerStore();
  if (tracks.length === 0) {
    return null;
  }

  const playMix = (): void => {
    if (tracks.length === 0) {
      return;
    }
    void playerStore.setQueue(tracks, 0).catch((error: unknown) => {
      console.error("Mix playback failed.", error instanceof Error ? error.message : String(error));
      showToast("No se pudo reproducir el mix.");
    });
  };

  return (
    <div className="discover-block">
      <div className="discover-block-heading">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <button
          type="button"
          className="button button-secondary discover-play-all"
          aria-label={`Reproducir ${title}`}
          onClick={playMix}
        >
          <IconPlay size={15} />
          <span>Reproducir</span>
        </button>
      </div>
      <div className="discover-strip">
        {tracks.slice(0, 8).map((track) => {
          const palette = deriveAmbientPalette(track.album?.title ?? track.artist.name ?? track.title);
          const isCurrent = player.track?.id === track.id;
          const isPlayingCurrent = isCurrent && player.isPlaying;
          return (
            <article key={track.id} className={isCurrent ? "discover-card is-current" : "discover-card"}>
                <div
                  className="discover-card-cover"
                  style={{
                    background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.coverEnd})`,
                  }}
                >
                  {track.coverUrl ? (
                    <TrackCover
                      src={track.coverUrl}
                      loading="lazy"
                      fallback={<IconDisc size={38} className="catalog-card-disc" />}
                    />
                  ) : (
                    <IconDisc size={38} className="catalog-card-disc" />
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
                      void playerStore.play(track).catch((error: unknown) => {
                        console.error("Discover track playback failed.", error);
                        showToast("No se pudo reproducir la pista.");
                      });
                    }}
                  >
                    {isPlayingCurrent ? <IconPause size={18} /> : <IconPlay size={18} />}
                  </button>
                </div>
                <RouteLink
                  href={track.album ? `/albums/${track.album.id}` : `/artists/${track.artist.id}`}
                  navigate={navigate}
                  className="catalog-card-title catalog-card-title-link"
                >
                  <strong>{track.title}</strong>
                </RouteLink>
              <RouteLink href={`/artists/${track.artist.id}`} navigate={navigate}>
                <span className="catalog-card-sub discover-artist-link">{track.artist.name}</span>
              </RouteLink>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export default function DiscoverSection({
  navigate,
}: {
  navigate: (path: string) => void;
}) {
  const [discover, setDiscover] = useState<DiscoverResponse | null>(null);
  const [startingRadio, setStartingRadio] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getCatalogService().getDiscover(controller.signal).then((data) => {
      if (!controller.signal.aborted) {
        setDiscover(data);
      }
    }).catch(() => {
      // Discover section degrades silently when offline.
    });
    return () => controller.abort();
  }, []);

  if (!discover || discover.dailyMix.length === 0) {
    return null;
  }

  const startRadio = (): void => {
    const seed = discover.dailyMix[0];
    if (!seed || startingRadio) {
      return;
    }
    setStartingRadio(true);
    void getCatalogService().getRadio(seed.id).then((radio) => (
      playerStore.setQueue([seed, ...radio.items], 0).then(() => {
        showToast(`Radio iniciada (${radio.items.length + 1} pistas).`);
      }).catch((error: unknown) => {
        console.error("Radio playback failed.", error);
        showToast("No se pudo iniciar la reproducción de la radio.");
      })
    )).catch(() => {
      showToast("No se pudo iniciar la radio.");
    }).finally(() => setStartingRadio(false));
  };

  return (
    <section className="discover-section" aria-label="Descubrimiento personalizado">
      <div className="discover-hero-row">
        <div>
          <p className="eyebrow">Mix del día · {formatIsoDateEs(discover.dateKey)}</p>
          <h2 className="discover-main-title">Para ti hoy</h2>
        </div>
        <button
          type="button"
          className="button button-primary discover-radio-btn"
          disabled={startingRadio}
          onClick={startRadio}
        >
          <IconRadio size={17} />
          <span>{startingRadio ? "Creando radio…" : "Iniciar radio"}</span>
        </button>
      </div>
      <MixRow
        eyebrow="Selección diaria"
        title="Mix Diario"
        tracks={discover.dailyMix}
        navigate={navigate}
      />
      {discover.becauseYouListen && (
        <MixRow
          eyebrow="Basado en tu historial"
          title={`Porque escuchas a ${discover.becauseYouListen.artist.name}`}
          tracks={discover.becauseYouListen.tracks}
          navigate={navigate}
        />
      )}
    </section>
  );
}
