import { d, type Infer } from "driftshield-react-native";

/**
 * What the screen expects. The name "User" is what remote aliases refer to:
 * `{ "User.emailAddress": ["mail_addr"] }`.
 */
export const User = d.object(
  {
    id: d.int(),
    name: d.string(),
    emailAddress: d.string(),
  },
  { name: "User" },
);

export type User = Infer<typeof User>;
