import { useEffect, useState } from "react";

import type { PublicTrack } from "../schemas/track";
import { getCatalogService, type DiscoverResponse } from "../services/catalog-service";
import { playerStore } from "../stores/playerStore";
import { showToast } from "../stores/toastStore";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { formatIsoDateEs } from "../utils/labels";
import { IconDisc, IconPlay, IconRadio } from "./Icons";
import RouteLink from "./RouteLink";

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
  if (tracks.length === 0) {
    return null;
  }

  const playMix = (): void => {
    if (tracks.length === 0) {
      return;
    }
    void playerStore.setQueue(tracks, 0).catch((error: unknown) => {
      console.error("Mix playback failed.", error);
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
        <button className="button button-secondary discover-play-all" onClick={playMix}>
          <IconPlay size={15} />
          <span>Reproducir</span>
        </button>
      </div>
      <div className="discover-strip">
        {tracks.slice(0, 8).map((track) => {
          const palette = deriveAmbientPalette(track.album?.title ?? track.artist.name ?? track.title);
          return (
            <article key={track.id} className="discover-card">
                <div
                  className="discover-card-cover"
                  style={{
                    background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.coverEnd})`,
                  }}
                >
                  {track.coverUrl ? (
                    <img src={track.coverUrl} alt="" loading="lazy" />
                  ) : (
                    <IconDisc size={38} className="catalog-card-disc" />
                  )}
                  <button
                    type="button"
                    className="catalog-card-play"
                    aria-label={`Reproducir ${track.title}`}
                    onClick={() => {
                      void playerStore.play(track).catch((error: unknown) => {
                        console.error("Discover track playback failed.", error);
                        showToast("No se pudo reproducir la pista.");
                      });
                    }}
                  >
                    <IconPlay size={18} />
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
  const [radioStatus, setRadioStatus] = useState<string | null>(null);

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
    if (!seed) {
      return;
    }
    setRadioStatus("Creando radio…");
    void getCatalogService().getRadio(seed.id).then((radio) => {
      void playerStore.setQueue([seed, ...radio.items], 0).catch((error: unknown) => {
        console.error("Radio playback failed.", error);
        showToast("No se pudo iniciar la reproducción de la radio.");
      });
      setRadioStatus(`Radio iniciada (${radio.items.length + 1} pistas)`);
    }).catch(() => {
      setRadioStatus("No se pudo iniciar la radio.");
    });
  };

  return (
    <section className="discover-section" aria-label="Descubrimiento personalizado">
      <div className="discover-hero-row">
        <div>
          <p className="eyebrow">Mix del día · {formatIsoDateEs(discover.dateKey)}</p>
          <h2 className="discover-main-title">Para ti hoy</h2>
        </div>
        <button className="button button-primary discover-radio-btn" onClick={startRadio}>
          <IconRadio size={17} />
          <span>Iniciar radio</span>
        </button>
      </div>
      {radioStatus && <p className="status-feedback" role="status">{radioStatus}</p>}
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
