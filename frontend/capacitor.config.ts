import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.soundvault.app",
  appName: "SoundVault",
  webDir: "dist",
  backgroundColor: "#0c0d10",
  server: {
    androidScheme: "https",
    iosScheme: "capacitor",
  },
  ios: {
    contentInset: "automatic",
    backgroundColor: "#0c0d10",
    allowsLinkPreview: false,
  },
  android: {
    backgroundColor: "#0c0d10",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0c0d10",
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: "#0c0d10",
      showSpinner: false,
    },
  },
};

export default config;
