import { useEffect } from "react";

import type { ParsedExternalEmbed } from "../utils/embed-urls";
import { playerStore } from "../stores/playerStore";
import { IconX } from "./Icons";

export default function ExternalEmbedPlayer({
  embed,
  onClose,
}: {
  embed: ParsedExternalEmbed | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (embed) {
      // Avoid dual playback between SoundVault's internal AudioEngine and the official embed.
      playerStore.pause();
    }
  }, [embed]);

  if (!embed) {
    return null;
  }

  const label = embed.provider === "youtube" ? "YouTube" : "Spotify";
  const isSpotify = embed.provider === "spotify";

  return (
    <section
      className={isSpotify ? "embed-player is-spotify" : "embed-player"}
      aria-label={`Reproductor oficial de ${label}`}
    >
      <header className="embed-player-header">
        <div className="embed-player-meta">
          <span className="eyebrow">Reproductor oficial · {label}</span>
          <strong>{embed.title ?? `Reproduciendo desde ${label}`}</strong>
          {embed.creator && <span>{embed.creator}</span>}
        </div>
        <div className="embed-player-actions">
          <a
            className="button button-secondary"
            href={embed.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir en {label}
          </a>
          <button
            type="button"
            className="icon-button"
            aria-label={`Cerrar reproductor de ${label}`}
            onClick={onClose}
          >
            <IconX size={18} />
          </button>
        </div>
      </header>
      <div className={isSpotify ? "embed-frame-wrap is-spotify" : "embed-frame-wrap"}>
        <iframe
          key={`${embed.provider}-${embed.id}`}
          src={embed.embedUrl}
          title={embed.title ? `${embed.title} (${label})` : `Reproductor ${label}`}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <p className="embed-disclaimer">
        Streaming oficial online sin extracción ni descarga de audio.
        {isSpotify && " En Spotify verás un preview de 30s o la pista completa según tu sesión."}
      </p>
    </section>
  );
}
