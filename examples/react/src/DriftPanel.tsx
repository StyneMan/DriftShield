import type { Issue } from "driftshield-react";
import { useDriftLog } from "./drift";

/**
 * Developer-only view of what drifted. Rendered only when `import.meta.env.DEV` (or `force`),
 * so production builds drop it.
 */
export function DriftPanel({ issues, force = false }: { issues: Issue[]; force?: boolean }) {
  const log = useDriftLog();
  if (!import.meta.env.DEV && !force) return null;
  return (
    <aside className="drift-panel" aria-label="Drift panel">
      <h2>Drift panel (dev only)</h2>
      <h3>Latest response</h3>
      {issues.length === 0 ? (
        <p>No drift.</p>
      ) : (
        <ul data-testid="latest-issues">
          {issues.map((issue, i) => (
            <li key={i}>
              <IssueText issue={issue} />
            </li>
          ))}
        </ul>
      )}
      <h3>First seen this session</h3>
      <ul data-testid="drift-log">
        {log.map((entry) => (
          <li key={entry.id}>
            <time>{entry.at}</time> {entry.schemaName}: <IssueText issue={entry.issue} />
          </li>
        ))}
      </ul>
    </aside>
  );
}

function IssueText({ issue }: { issue: Issue }) {
  return (
    <>
      <code>{issue.path || "<root>"}</code> <strong>{issue.kind}</strong>
      {issue.receivedKey ? ` (sent as "${issue.receivedKey}")` : ""} {issue.message}
    </>
  );
}
