import { d, type Infer } from "driftshield-react";

/** What the screens expect. DriftShield maps the drifting wire format onto this. */
export const Profile = d.object(
  {
    id: d.int(),
    name: d.string(),
    emailAddress: d.string(),
    age: d.int({ optional: true }),
    role: d.enum(["admin", "editor", "viewer"], { fallback: "viewer" }),
  },
  { name: "Profile" },
);

export type Profile = Infer<typeof Profile>;
