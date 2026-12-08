import { HttpClient } from "@angular/common/http";
import { Component, DestroyRef, inject, input, signal, type OnInit } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { isDriftError, withSchema, type Issue } from "driftshield-angular";
import { catchError, EMPTY, interval, map, merge, of, startWith, Subject, switchMap } from "rxjs";
import { PROFILE_URL } from "./mock-backend";
import { ProfileCard } from "./profile-card";
import { User } from "./schemas";

type State =
  | { status: "loading" }
  | { status: "success"; user: User }
  | { status: "error"; message: string; issues: Issue[] };

@Component({
  selector: "app-profile-screen",
  imports: [ProfileCard],
  template: `
    <section>
      <h1>Profile (HttpClient + withSchema)</h1>
      <p>
        Status: <span data-testid="status">{{ state().status }}</span>
        <button type="button" (click)="refetch()">Fetch again</button>
      </p>
      @switch (state().status) {
        @case ("error") {
          <div role="alert">
            <p>{{ errorMessage() }}</p>
            <ul>
              @for (issue of errorIssues(); track $index) {
                <li>
                  <code>{{ issue.path || "(root)" }}</code> {{ issue.kind }}
                </li>
              }
            </ul>
          </div>
        }
      }
      @if (user(); as u) {
        <app-profile-card [user]="u" />
      }
    </section>
  `,
})
export class ProfileScreen implements OnInit {
  /** Refetches every `pollMs`; 0 turns polling off. */
  readonly pollMs = input(3000);

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();

  readonly state = signal<State>({ status: "loading" });
  /** The last profile loaded; kept while refetching. */
  readonly user = signal<User | undefined>(undefined);

  ngOnInit(): void {
    const ticks = this.pollMs() > 0 ? interval(this.pollMs()) : EMPTY;
    merge(this.refresh, ticks)
      .pipe(
        startWith(undefined),
        switchMap(() => this.load()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((state) => {
        this.state.set(state);
        if (state.status === "success") this.user.set(state.user);
        if (state.status === "error") this.user.set(undefined);
      });
  }

  refetch(): void {
    this.refresh.next();
  }

  errorMessage(): string {
    const s = this.state();
    return s.status === "error" ? s.message : "";
  }

  errorIssues(): Issue[] {
    const s = this.state();
    return s.status === "error" ? s.issues : [];
  }

  /**
   * The interceptor has already parsed the body into a `User` by the time it gets here. In safe
   * mode drift never errors; in strict mode it arrives as a `DriftError`.
   */
  private load() {
    return this.http.get<User>(PROFILE_URL, { context: withSchema(User) }).pipe(
      map((user): State => ({ status: "success", user })),
      catchError((error: unknown) =>
        of<State>(
          isDriftError(error)
            ? {
                status: "error",
                message: "The API response drifted (strict mode).",
                issues: error.issues,
              }
            : {
                status: "error",
                message: `Could not load the profile: ${String(error)}`,
                issues: [],
              },
        ),
      ),
    );
  }
}
