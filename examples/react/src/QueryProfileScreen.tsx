import { useQuery } from "@tanstack/react-query";
import type { Guard } from "driftshield-react";
import { guardSelect } from "driftshield-react/query";
import { useMemo } from "react";
import { DriftPanel } from "./DriftPanel";
import { PROFILE_URL } from "./api";
import { ProfileCard } from "./ProfileCard";
import { Profile } from "./schemas";

async function fetchProfile(): Promise<unknown> {
  const response = await fetch(PROFILE_URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** The same screen with TanStack Query: the raw JSON is parsed in `select` by `guardSelect`. */
export function QueryProfileScreen({ guard, pollMs = 3000 }: { guard: Guard; pollMs?: number }) {
  // Stable select function, so TanStack only re-parses when the response changes.
  const select = useMemo(() => guardSelect(guard, Profile), [guard]);
  const query = useQuery({
    queryKey: ["profile"],
    queryFn: fetchProfile,
    select,
    refetchInterval: pollMs > 0 ? pollMs : false,
  });

  return (
    <section>
      <h1>Profile (TanStack Query + guardSelect)</h1>
      <p>
        Status: <span data-testid="status">{query.status}</span>{" "}
        <button onClick={() => void query.refetch()}>Fetch again</button>
      </p>
      {query.isError && <p role="alert">Could not load the profile: {query.error.message}</p>}
      {query.data && <ProfileCard profile={query.data} />}
      {/* guardSelect returns data only; the panel shows the session log from onDrift. */}
      <DriftPanel issues={[]} />
    </section>
  );
}
