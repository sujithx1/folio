import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";

/*
 * Where the app is running: a browser, or the iOS app (the same web app inside Capacitor).
 * Everything that differs between the two goes through here, so screens don't ask themselves.
 */

/** True inside the iOS or Android app, false in a browser. */
export const isNative = Capacitor.isNativePlatform();

/**
 * The website's address, for links people open elsewhere (copied links, emails from sign-up).
 * In the app the page's own address is capacitor://localhost, which nobody else can open, so
 * app builds set VITE_WEB_URL to the real website.
 */
export const WEB_URL: string =
  (import.meta.env.VITE_WEB_URL as string | undefined)?.replace(/\/+$/, "") || window.location.origin;

/** A link to a page that works for anyone with access. */
export const pageUrl = (workspaceId: string, pageId: string) => `${WEB_URL}/w/${workspaceId}/p/${pageId}`;

const PHONE = "(max-width: 767px)";
const phoneQuery = () => window.matchMedia(PHONE);

/** True on phone-sized screens, where Folio shows its touch layout instead of the sidebar. */
export const isPhone = () => phoneQuery().matches;

export function useIsPhone() {
  return useSyncExternalStore(
    (onChange) => {
      const m = phoneQuery();
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    isPhone,
    () => false,
  );
}

const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

/** Small taps you feel on a phone. They do nothing in a browser. */
export const haptic = {
  /** Opening something, pressing a button. */
  tap: () => isNative && quiet(Haptics.impact({ style: ImpactStyle.Light })),
  /** A long press taking hold, a sheet snapping. */
  press: () => isNative && quiet(Haptics.impact({ style: ImpactStyle.Medium })),
  /** Something was created or saved. */
  success: () => isNative && quiet(Haptics.notification({ type: NotificationType.Success })),
  /** Something was removed, or didn't work. */
  warning: () => isNative && quiet(Haptics.notification({ type: NotificationType.Warning })),
};

/** Status bar text that stays readable on the current theme (app only). */
export function setSystemBars(theme: "light" | "dark") {
  if (!isNative) return;
  quiet(SystemBars.setStyle({ style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light }));
}

/**
 * Takes the launch screen away once the first screen is drawn, so the app goes straight from its
 * logo to its content with no blank moment between. (If this is never called, the launch screen
 * leaves by itself after a few seconds: see capacitor.config.ts.)
 */
export function hideLaunchScreen() {
  if (!isNative) return;
  quiet(
    import("@capacitor/splash-screen").then(({ SplashScreen }) =>
      SplashScreen.hide({ fadeOutDuration: 220 }),
    ),
  );
}

export async function copyText(text: string, message = "Link copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    toast.error("Couldn't copy. Your browser blocked it.");
  }
}

/** Opens the phone's share sheet for a link. Where there isn't one, the link is copied instead. */
export async function shareLink(title: string, url: string) {
  try {
    if (isNative) {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title, url });
      return;
    }
    if (isPhone() && typeof navigator.share === "function") {
      await navigator.share({ title, url });
      return;
    }
  } catch (e) {
    // Closing the share sheet without picking anything isn't an error.
    const name = (e as Error)?.name;
    const msg = String((e as Error)?.message ?? "");
    if (name === "AbortError" || /cancel/i.test(msg)) return;
  }
  await copyText(url);
}
