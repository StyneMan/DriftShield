import { d, type Infer } from "driftshield-angular";

/** What the screen expects. DriftShield maps the drifting wire format onto this. */
export const User = d.object(
  {
    id: d.int(),
    name: d.string(),
    emailAddress: d.string(),
    age: d.int({ optional: true }),
    role: d.enum(["admin", "editor", "viewer"], { fallback: "viewer" }),
  },
  { name: "User" },
);

export type User = Infer<typeof User>;
