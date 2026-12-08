import { Component, input } from "@angular/core";
import type { User } from "./schemas";

/**
 * Calls `toLowerCase`, `toFixed` and `toUpperCase` on the data: each would throw on the raw JSON
 * the mock backend sends, and never does on what DriftShield hands over.
 */
@Component({
  selector: "app-profile-card",
  template: `
    @let u = user();
    <dl class="profile">
      <dt>Name</dt>
      <dd>{{ u.name }}</dd>
      <dt>Email</dt>
      <dd data-testid="email">{{ u.emailAddress.toLowerCase() }}</dd>
      <dt>Age</dt>
      <dd>{{ u.age === undefined ? "unknown" : u.age.toFixed(0) }}</dd>
      <dt>Role</dt>
      <dd data-testid="role">{{ u.role.toUpperCase() }}</dd>
    </dl>
  `,
})
export class ProfileCard {
  readonly user = input.required<User>();
}
