import { Component, inject, input } from "@angular/core";
import { DriftShieldService } from "driftshield-angular";
import { DriftPanel } from "./drift-panel";
import { ProfileScreen } from "./profile-screen";

@Component({
  selector: "app-root",
  imports: [ProfileScreen, DriftPanel],
  template: `
    <nav>
      mode: <strong>{{ mode }}</strong> (add <code>?strict</code> to the URL to try strict mode)
    </nav>
    <app-profile-screen [pollMs]="pollMs()" />
    <app-drift-panel [force]="forcePanel()" />
  `,
})
export class App {
  readonly pollMs = input(3000);
  readonly forcePanel = input(false);
  protected readonly mode = inject(DriftShieldService).mode;
}
