import type { CapacitorConfig } from "@capacitor/cli";

/*
 * The mobile app: the same web app, packaged with Capacitor so it runs as a native iOS app.
 *
 * `bun run app:build` builds the web app in "app" mode (see .env.example) and copies it into the
 * iOS project. While developing, set CAP_SERVER_URL to the Vite dev server so the simulator loads
 * it live, with hot reload:  CAP_SERVER_URL=http://localhost:5180 bunx cap run ios
 */
const devServer = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  // The bundle id. Change it to one registered to your Apple developer account before shipping.
  appId: "com.folio.app",
  appName: "Folio",
  webDir: "dist",
  // Shown behind the web view while it loads; the app paints its own themed background on top.
  backgroundColor: "#f6f3ee",
  ios: {
    // The page draws under the status bar and home indicator and pads itself with safe-area insets.
    contentInset: "never",
  },
  plugins: {
    // The app resizes the web view for the keyboard itself (see ios/App/App/App.swift), so the
    // plugin must not also do it. It still stops iOS from scrolling the whole page out of place.
    Keyboard: { resize: "none" },
    // The app hides the launch screen itself as soon as its first screen is ready (lib/platform.ts).
    // This is only the limit, for the day something stops it from getting that far.
    SplashScreen: { launchAutoHide: true, launchShowDuration: 4000, launchFadeOutDuration: 220 },
  },
  ...(devServer ? { server: { url: devServer, cleartext: true } } : {}),
};

export default config;
