import { useState, type ReactNode } from "react";

import { IconDisc } from "./Icons";

export interface TrackCoverProps {
  src?: string | null;
  alt?: string;
  className?: string;
  loading?: "lazy" | "eager";
  fallback?: ReactNode;
  fallbackSize?: number;
}

/**
 * Renders album/track artwork with graceful fallback when external mirrors fail
 * or the app is offline. Automatically retries when `src` changes.
 */
export default function TrackCover({
  src,
  alt = "",
  className,
  loading,
  fallback,
  fallbackSize = 22,
}: TrackCoverProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return fallback !== undefined
      ? <>{fallback}</>
      : <IconDisc size={fallbackSize} className="catalog-card-disc" />;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading={loading}
      onError={() => setFailedSrc(src)}
    />
  );
}
