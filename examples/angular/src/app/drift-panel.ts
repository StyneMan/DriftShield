import { DatePipe } from "@angular/common";
import { Component, inject, input, isDevMode } from "@angular/core";
import { DriftShieldService, type RecordedIssue } from "driftshield-angular";

/**
 * Developer-only view of what drifted, bound to `DriftShieldService.issues`. Rendered only in
 * dev mode (or with `force`), so production builds show nothing.
 */
@Component({
  selector: "app-drift-panel",
  imports: [DatePipe],
  template: `
    @if (visible()) {
      <aside class="drift-panel" aria-label="Drift panel">
        <h2>
          Drift panel (dev only)
          <button type="button" (click)="drift.clearIssues()">Clear</button>
        </h2>
        @if (drift.issues().length === 0) {
          <p>No drift yet.</p>
        } @else {
          <ul data-testid="drift-log">
            @for (issue of drift.issues(); track issue.id) {
              <li>
                <time>{{ issue.at | date: "mediumTime" }}</time>
                {{ issue.schemaName }}: <code>{{ issue.path || "(root)" }}</code>
                {{ describe(issue) }}
              </li>
            }
          </ul>
        }
      </aside>
    }
  `,
})
export class DriftPanel {
  readonly force = input(false);
  protected readonly drift = inject(DriftShieldService);
  private readonly dev = isDevMode();

  visible(): boolean {
    return this.dev || this.force();
  }

  describe(issue: RecordedIssue): string {
    const sentAs = issue.receivedKey ? ` (sent as "${issue.receivedKey}")` : "";
    return `${issue.kind}${sentAs} ${issue.message}`;
  }
}
