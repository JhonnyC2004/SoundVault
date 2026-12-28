import { useId, type SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function SvgIcon({
  size = 20,
  children,
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function SoundVaultLogo({ size = 24 }: { size?: number }) {
  const gradientId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill={`url(#${gradientId})`} />
      <path
        d="M9.5 18.5C9.5 14.91 12.41 12 16 12C19.59 12 22.5 14.91 22.5 18.5"
        stroke="#14110C"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <rect x="8" y="17.5" width="4" height="7" rx="2" fill="#14110C" />
      <rect x="20" y="17.5" width="4" height="7" rx="2" fill="#14110C" />
      <circle cx="16" cy="9" r="1.8" fill="#14110C" />
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E6BF7E" />
          <stop offset="1" stopColor="#B8843B" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function IconHome(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </SvgIcon>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </SvgIcon>
  );
}

export function IconLibrary(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 19V5" />
      <path d="M8.5 19V5" />
      <path d="M13 19V8" />
      <path d="m17 6 3 13" />
    </SvgIcon>
  );
}

export function IconHeart(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M12 20.4s-7.4-4.7-9.2-8.7C1.5 8.7 3.3 5.5 6.8 5.5c2 0 3.5 1 5.2 2.9 1.7-1.9 3.2-2.9 5.2-2.9 3.5 0 5.3 3.2 4 6.2-1.8 4-9.2 8.7-9.2 8.7Z" />
    </SvgIcon>
  );
}

export function IconHeartFilled(props: IconProps) {
  return (
    <SvgIcon {...props} fill="currentColor" stroke="currentColor">
      <path d="M12 20.4s-7.4-4.7-9.2-8.7C1.5 8.7 3.3 5.5 6.8 5.5c2 0 3.5 1 5.2 2.9 1.7-1.9 3.2-2.9 5.2-2.9 3.5 0 5.3 3.2 4 6.2-1.8 4-9.2 8.7-9.2 8.7Z" />
    </SvgIcon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M5 19.5h14" />
    </SvgIcon>
  );
}

export function IconPlay(props: IconProps) {
  return (
    <SvgIcon {...props} fill="currentColor" stroke="none">
      <path d="M7 5.2v13.6a1 1 0 0 0 1.52.86l10.8-6.8a1 1 0 0 0 0-1.72l-10.8-6.8A1 1 0 0 0 7 5.2Z" />
    </SvgIcon>
  );
}

export function IconPause(props: IconProps) {
  return (
    <SvgIcon {...props} fill="currentColor" stroke="none">
      <rect x="6" y="4.5" width="4.5" height="15" rx="1.4" />
      <rect x="13.5" y="4.5" width="4.5" height="15" rx="1.4" />
    </SvgIcon>
  );
}

export function IconPrev(props: IconProps) {
  return (
    <SvgIcon {...props} fill="currentColor" stroke="none">
      <rect x="5" y="5.5" width="2.4" height="13" rx="1" />
      <path d="M18.5 6.1v11.8a.9.9 0 0 1-1.4.75L9 12.75a.9.9 0 0 1 0-1.5l8.1-5.9a.9.9 0 0 1 1.4.75Z" />
    </SvgIcon>
  );
}

export function IconNext(props: IconProps) {
  return (
    <SvgIcon {...props} fill="currentColor" stroke="none">
      <rect x="16.6" y="5.5" width="2.4" height="13" rx="1" />
      <path d="M5.5 6.1v11.8a.9.9 0 0 0 1.4.75l8.1-5.9a.9.9 0 0 0 0-1.5L6.9 5.35a.9.9 0 0 0-1.4.75Z" />
    </SvgIcon>
  );
}

export function IconShuffle(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M17 4h3v3" />
      <path d="M4 18 20 4" />
      <path d="M20 17v3h-3" />
      <path d="m14.5 14.5 5.5 5.5" />
      <path d="M4 6l5.5 5.5" />
    </SvgIcon>
  );
}

export function IconRepeat(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m17 3 3.5 3.5L17 10" />
      <path d="M4 11V9a2.5 2.5 0 0 1 2.5-2.5H20" />
      <path d="m7 21-3.5-3.5L7 14" />
      <path d="M20 13v2a2.5 2.5 0 0 1-2.5 2.5H4" />
    </SvgIcon>
  );
}

export function IconRepeatOne(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m17 3 3 3-3 3" />
      <path d="M4 11V8.5A2.5 2.5 0 0 1 6.5 6H20" />
      <path d="m7 21-3-3 3-3" />
      <path d="M20 13v2.5a2.5 2.5 0 0 1-2.5 2.5H4" />
      <path d="M12.2 9.4v5.2" />
      <path d="m10.7 10.6 1.5-1.2" />
    </SvgIcon>
  );
}

export function IconQueue(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h9" />
      <path d="m16.5 15.2 4 2.8-4 2.8v-5.6Z" />
    </SvgIcon>
  );
}

export function IconLyrics(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M8 9.5h8" />
      <path d="M8 13h6" />
      <path d="M8 16.5h3.5" />
    </SvgIcon>
  );
}

export function IconVolume(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 10v4h3.5l4.5 4V6L7.5 10H4Z" />
      <path d="M15.8 9.2a4 4 0 0 1 0 5.6" />
      <path d="M18.6 6.8a7.4 7.4 0 0 1 0 10.4" />
    </SvgIcon>
  );
}

export function IconVolumeMute(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 10v4h3.5l4.5 4V6L7.5 10H4Z" />
      <path d="m16 9.5 5 5" />
      <path d="m21 9.5-5 5" />
    </SvgIcon>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m6 9 6 6 6-6" />
    </SvgIcon>
  );
}

export function IconChevronUp(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m6 15 6-6 6 6" />
    </SvgIcon>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </SvgIcon>
  );
}

export function IconX(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </SvgIcon>
  );
}

export function IconTimer(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 9.5v4l2.8 1.8" />
      <path d="M9.5 3h5" />
      <path d="M12 3v3" />
    </SvgIcon>
  );
}

export function IconGrid(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
    </SvgIcon>
  );
}

export function IconList(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M9 6h11" />
      <path d="M9 12h11" />
      <path d="M9 18h11" />
      <circle cx="5" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="5" cy="18" r="1" fill="currentColor" stroke="none" />
    </SvgIcon>
  );
}

export function IconListPlus(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 6h12" />
      <path d="M4 12h12" />
      <path d="M4 18h7" />
      <path d="M18 14v6" />
      <path d="M15 17h6" />
    </SvgIcon>
  );
}

export function IconExpand(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M14 5h5v5" />
      <path d="m19 5-6 6" />
      <path d="M10 19H5v-5" />
      <path d="m5 19 6-6" />
    </SvgIcon>
  );
}

export function IconDisc(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 3.5a8.5 8.5 0 0 1 6 2.5" opacity="0.5" />
    </SvgIcon>
  );
}

export function IconWifiOff(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m3 3 18 18" />
      <path d="M8.5 16.5a5 5 0 0 1 5.2-1" />
      <path d="M5 12.6a10 10 0 0 1 4.4-2.3" />
      <path d="M14.8 10.6a10 10 0 0 1 4.2 2" />
      <path d="M2 8.8A14.5 14.5 0 0 1 6.7 6" />
      <path d="M11 5.2a14.5 14.5 0 0 1 11 3.6" />
      <circle cx="12" cy="19.2" r="1" fill="currentColor" stroke="none" />
    </SvgIcon>
  );
}

export function IconSliders(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 21v-7" />
      <path d="M4 10V3" />
      <path d="M12 21v-9" />
      <path d="M12 8V3" />
      <path d="M20 21v-5" />
      <path d="M20 12V3" />
      <path d="M1.5 14h5" />
      <path d="M9.5 8h5" />
      <path d="M17.5 16h5" />
    </SvgIcon>
  );
}

export function IconRotateCcw(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </SvgIcon>
  );
}

export function IconEdit(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </SvgIcon>
  );
}

export function IconShare(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M12 15V3" />
      <path d="m7.5 7.5 4.5-4.5 4.5 4.5" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </SvgIcon>
  );
}

export function IconRadio(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <path d="M7.8 16.2a6 6 0 0 1 0-8.4" />
      <path d="M16.2 7.8a6 6 0 0 1 0 8.4" />
      <path d="M4.9 19.1a10 10 0 0 1 0-14.2" />
      <path d="M19.1 4.9a10 10 0 0 1 0 14.2" />
    </SvgIcon>
  );
}

export function IconUpload(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M12 16V4" />
      <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
      <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </SvgIcon>
  );
}

export function IconFolder(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-10Z" />
    </SvgIcon>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </SvgIcon>
  );
}

export function IconMoreHorizontal(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </SvgIcon>
  );
}

export function IconHelpCircle(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.4 9.5a2.7 2.7 0 0 1 5.1 1c0 1.8-2.5 2.3-2.5 3.8" />
      <circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none" />
    </SvgIcon>
  );
}
