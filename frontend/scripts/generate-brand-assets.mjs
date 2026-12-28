import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";

const FRONTEND_DIR = resolve(import.meta.dirname, "..");
const ASSETS_DIR = resolve(FRONTEND_DIR, "assets");
const PUBLIC_ICONS_DIR = resolve(FRONTEND_DIR, "public", "icons");

mkdirSync(ASSETS_DIR, { recursive: true });
mkdirSync(PUBLIC_ICONS_DIR, { recursive: true });

// Ícono completo opaco 1024×1024 (iOS App Store, PWA y fallback Android)
const iconOnlySvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <radialGradient id="bg" cx="50%" cy="32%" r="74%">
      <stop offset="0%" stop-color="#1D1F27"/>
      <stop offset="58%" stop-color="#12141A"/>
      <stop offset="100%" stop-color="#0C0D10"/>
    </radialGradient>
    <radialGradient id="aura" cx="50%" cy="46%" r="44%">
      <stop offset="0%" stop-color="#D4A359" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#D4A359" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="brass" x1="256" y1="220" x2="768" y2="800" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F0CFA0"/>
      <stop offset="48%" stop-color="#D4A359"/>
      <stop offset="100%" stop-color="#A9742E"/>
    </linearGradient>
    <linearGradient id="cup" x1="256" y1="540" x2="768" y2="790" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F2D4A6"/>
      <stop offset="100%" stop-color="#C69145"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#aura)"/>
  <rect x="64" y="64" width="896" height="896" rx="196" stroke="#D4A359" stroke-opacity="0.24" stroke-width="14"/>
  <circle cx="512" cy="296" r="46" fill="url(#brass)"/>
  <path
    d="M308 588C308 475.334 399.334 384 512 384C624.666 384 716 475.334 716 588"
    stroke="url(#brass)"
    stroke-width="68"
    stroke-linecap="round"
  />
  <rect x="260" y="556" width="128" height="224" rx="64" fill="url(#cup)"/>
  <rect x="636" y="556" width="128" height="224" rx="64" fill="url(#cup)"/>
</svg>
`;

// Capa frontal adaptativa Android 1024×1024 (centrada dentro de la zona segura de 66 %)
const iconForegroundSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <linearGradient id="brass" x1="320" y1="300" x2="704" y2="730" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F0CFA0"/>
      <stop offset="50%" stop-color="#D4A359"/>
      <stop offset="100%" stop-color="#A9742E"/>
    </linearGradient>
    <linearGradient id="cup" x1="320" y1="530" x2="704" y2="720" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F2D4A6"/>
      <stop offset="100%" stop-color="#C69145"/>
    </linearGradient>
  </defs>
  <circle cx="512" cy="364" r="32" fill="url(#brass)"/>
  <path
    d="M368 566C368 486.471 432.471 422 512 422C591.529 422 656 486.471 656 566"
    stroke="url(#brass)"
    stroke-width="48"
    stroke-linecap="round"
  />
  <rect x="334" y="544" width="90" height="158" rx="45" fill="url(#cup)"/>
  <rect x="600" y="544" width="90" height="158" rx="45" fill="url(#cup)"/>
</svg>
`;

// Fondo adaptativo Android 1024×1024
const iconBackgroundSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <radialGradient id="bg" cx="50%" cy="34%" r="72%">
      <stop offset="0%" stop-color="#1E2028"/>
      <stop offset="60%" stop-color="#12141A"/>
      <stop offset="100%" stop-color="#0C0D10"/>
    </radialGradient>
    <radialGradient id="aura" cx="50%" cy="50%" r="44%">
      <stop offset="0%" stop-color="#D4A359" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#D4A359" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#aura)"/>
</svg>
`;

// Splash screen 2732×2732 (zona segura central para todos los ratios de Android e iOS)
const splashSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732" fill="none">
  <defs>
    <radialGradient id="splashBg" cx="50%" cy="44%" r="58%">
      <stop offset="0%" stop-color="#181A22"/>
      <stop offset="55%" stop-color="#101116"/>
      <stop offset="100%" stop-color="#0C0D10"/>
    </radialGradient>
    <radialGradient id="splashAura" cx="50%" cy="47%" r="28%">
      <stop offset="0%" stop-color="#D4A359" stop-opacity="0.15"/>
      <stop offset="100%" stop-color="#D4A359" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="tile" x1="1146" y1="1066" x2="1586" y2="1506" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1D2029"/>
      <stop offset="100%" stop-color="#12141A"/>
    </linearGradient>
    <linearGradient id="brass" x1="1200" y1="1130" x2="1532" y2="1440" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F0CFA0"/>
      <stop offset="50%" stop-color="#D4A359"/>
      <stop offset="100%" stop-color="#A9742E"/>
    </linearGradient>
  </defs>
  <rect width="2732" height="2732" fill="url(#splashBg)"/>
  <rect width="2732" height="2732" fill="url(#splashAura)"/>

  <!-- Emblema central -->
  <rect x="1146" y="1066" width="440" height="440" rx="108" fill="url(#tile)" stroke="#D4A359" stroke-opacity="0.32" stroke-width="6"/>
  <circle cx="1366" cy="1186" r="22" fill="url(#brass)"/>
  <path
    d="M1268 1326C1268 1271.876 1311.876 1228 1366 1228C1420.124 1228 1464 1271.876 1464 1326"
    stroke="url(#brass)"
    stroke-width="32"
    stroke-linecap="round"
  />
  <rect x="1245" y="1310" width="60" height="106" rx="30" fill="url(#brass)"/>
  <rect x="1427" y="1310" width="60" height="106" rx="30" fill="url(#brass)"/>

  <!-- Palabra de marca y acento editorial -->
  <text
    x="1366"
    y="1612"
    text-anchor="middle"
    fill="#F2EEE8"
    font-family="Georgia, 'Times New Roman', serif"
    font-size="84"
    font-weight="600"
    letter-spacing="-1.5"
  >SoundVault</text>
  <rect x="1314" y="1648" width="104" height="5" rx="2.5" fill="#D4A359" fill-opacity="0.8"/>
</svg>
`;

async function renderPng(svg, outputPath, width, height) {
  await sharp(Buffer.from(svg))
    .resize(width, height)
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
}

await Promise.all([
  renderPng(iconOnlySvg, resolve(ASSETS_DIR, "icon-only.png"), 1024, 1024),
  renderPng(iconForegroundSvg, resolve(ASSETS_DIR, "icon-foreground.png"), 1024, 1024),
  renderPng(iconBackgroundSvg, resolve(ASSETS_DIR, "icon-background.png"), 1024, 1024),
  renderPng(splashSvg, resolve(ASSETS_DIR, "splash.png"), 2732, 2732),
  renderPng(splashSvg, resolve(ASSETS_DIR, "splash-dark.png"), 2732, 2732),
  renderPng(iconOnlySvg, resolve(PUBLIC_ICONS_DIR, "icon-192.png"), 192, 192),
  renderPng(iconOnlySvg, resolve(PUBLIC_ICONS_DIR, "icon-512.png"), 512, 512),
  renderPng(iconOnlySvg, resolve(PUBLIC_ICONS_DIR, "apple-touch-icon.png"), 180, 180),
]);

console.log("Generated SoundVault brand assets in frontend/assets and frontend/public/icons.");
