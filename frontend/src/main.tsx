import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/theme";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "./api/client";
import { OFFLINE_MAX_AGE, startOfflineCache } from "./lib/offline-cache";
import { hideLaunchScreen, isNative } from "./lib/platform";
import { screenTransition } from "./lib/screen-transition";
import { routeTree } from "./routeTree.gen";
import "./index.css";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Kept as long as the offline copy, so pages opened this week still open offline.
      gcTime: OFFLINE_MAX_AGE,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    },
  },
});

// The app: CSS uses this to drop browser habits that feel wrong there (see index.css).
if (isNative) document.documentElement.classList.add("native");
// iOS only shows :active (pressed) styles while something is listening for touches.
document.addEventListener("touchstart", () => undefined, { passive: true });

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  // Phones slide between screens (see lib/screen-transition.ts); desktops switch at once.
  defaultViewTransition: { types: screenTransition },
});

// The app shows its launch screen until the first screen has loaded.
const firstScreen = router.subscribe("onResolved", () => {
  firstScreen();
  requestAnimationFrame(hideLaunchScreen);
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// Load the saved data first, so the app can open offline.
void startOfflineCache(queryClient).then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider delayDuration={300}>
            <RouterProvider router={router} />
            <Toaster position="bottom-center" />
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </StrictMode>,
  ),
);
