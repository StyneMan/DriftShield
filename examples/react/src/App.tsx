import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DriftBoundary, DriftShieldProvider, type Guard } from "driftshield-react";
import { useState, useSyncExternalStore } from "react";
import { ProfileScreen } from "./ProfileScreen";
import { QueryProfileScreen } from "./QueryProfileScreen";

function subscribeHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function useRoute(): string {
  return useSyncExternalStore(subscribeHash, () => window.location.hash.replace(/^#/, "") || "/");
}

export function App({ guard, pollMs }: { guard: Guard; pollMs?: number }) {
  const [queryClient] = useState(() => new QueryClient());
  const route = useRoute();

  return (
    <DriftShieldProvider guard={guard}>
      <QueryClientProvider client={queryClient}>
        <nav>
          <a href="#/">useSafeFetch</a> · <a href="#/query">TanStack Query</a> · mode:{" "}
          <strong>{guard.mode}</strong> (add <code>?strict</code> to the URL to try strict mode)
        </nav>
        {/* Only matters in strict mode: safe mode never throws. */}
        <DriftBoundary
          resetKeys={[route]}
          fallback={({ reset }) => (
            <p role="alert">
              The API response drifted. <button onClick={reset}>Try again</button>
            </p>
          )}
        >
          {route === "/query" ? (
            <QueryProfileScreen guard={guard} pollMs={pollMs} />
          ) : (
            <ProfileScreen pollMs={pollMs} />
          )}
        </DriftBoundary>
      </QueryClientProvider>
    </DriftShieldProvider>
  );
}
