import type { DriftError, Issue } from "driftshield";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { isDevelopment, isDriftError } from "./strict";

/** Passed to a function `fallback`. */
export interface DriftFallbackProps {
  error: DriftError;
  issues: Issue[];
  /** Clears the error and renders the children again. */
  reset: () => void;
}

export interface DriftBoundaryProps {
  children?: ReactNode;
  /** Rendered instead of the children after a `DriftError`. */
  fallback: ReactNode | ((props: DriftFallbackProps) => ReactNode);
  /** Called once per caught `DriftError`. Other errors are not reported here. */
  onError?: (error: DriftError, info: ErrorInfo) => void;
  /** When any value changes (shallow compare), a caught error is cleared. */
  resetKeys?: readonly unknown[];
  /** Render the issue list under the fallback. Defaults to true unless NODE_ENV is "production". */
  showIssues?: boolean;
}

interface State {
  caught: boolean;
  error: unknown;
}

function changed(a: readonly unknown[] = [], b: readonly unknown[] = []): boolean {
  return a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
}

/**
 * Error boundary for `DriftError`s thrown by DriftShield hooks in strict mode.
 * Any other error is re-thrown to the next boundary up the tree.
 */
export class DriftBoundary extends Component<DriftBoundaryProps, State> {
  static displayName = "DriftBoundary";
  override state: State = { caught: false, error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { caught: true, error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    if (isDriftError(error)) this.props.onError?.(error, info);
  }

  override componentDidUpdate(prev: DriftBoundaryProps): void {
    if (this.state.caught && changed(prev.resetKeys, this.props.resetKeys)) this.reset();
  }

  reset = (): void => {
    this.setState({ caught: false, error: null });
  };

  override render(): ReactNode {
    const { caught, error } = this.state;
    if (!caught) return this.props.children;
    // Not ours: let the parent boundary handle it.
    if (!isDriftError(error)) throw error;

    const { fallback, showIssues = isDevelopment() } = this.props;
    const content =
      typeof fallback === "function"
        ? fallback({ error, issues: error.issues, reset: this.reset })
        : fallback;
    if (!showIssues) return content;
    return (
      <>
        {content}
        <details data-driftshield-issues="" open>
          <summary>
            DriftShield: {error.issues.length} issue{error.issues.length === 1 ? "" : "s"} in{" "}
            {error.schemaName}
          </summary>
          <ul>
            {error.issues.map((issue, i) => (
              <li key={i}>
                <code>{issue.path || "<root>"}</code> {issue.kind}: {issue.message}
              </li>
            ))}
          </ul>
        </details>
      </>
    );
  }
}
