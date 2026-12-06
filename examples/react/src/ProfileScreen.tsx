import { useSafeFetch } from "driftshield-react";
import { useEffect } from "react";
import { DriftPanel } from "./DriftPanel";
import { PROFILE_URL } from "./api";
import { ProfileCard } from "./ProfileCard";
import { Profile } from "./schemas";

/** Profile screen built on `useSafeFetch`. Refetches every `pollMs` to show the drift. */
export function ProfileScreen({ pollMs = 3000 }: { pollMs?: number }) {
  const result = useSafeFetch(Profile, PROFILE_URL);
  const { refetch } = result;

  useEffect(() => {
    if (pollMs <= 0) return;
    const id = setInterval(refetch, pollMs);
    return () => clearInterval(id);
  }, [refetch, pollMs]);

  return (
    <section>
      <h1>Profile (useSafeFetch)</h1>
      <p>
        Status: <span data-testid="status">{result.status}</span>{" "}
        <button onClick={refetch}>Fetch again</button>
      </p>
      {result.status === "error" && (
        <p role="alert">Could not load the profile: {result.error.message}</p>
      )}
      {result.data && <ProfileCard profile={result.data} />}
      <DriftPanel issues={result.issues} />
    </section>
  );
}
