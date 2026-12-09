import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { d, DriftDevPanel, DriftShieldProvider } from "../src";
import { guardWith } from "./helpers";

const User = d.object(
  { emailAddress: d.string(), age: d.int({ optional: true }) },
  { name: "User" },
);

function setDev(value: boolean) {
  (globalThis as { __DEV__?: boolean }).__DEV__ = value;
}

describe("DriftDevPanel", () => {
  it("renders nothing when __DEV__ is false", async () => {
    setDev(false);
    const guard = guardWith();
    guard.safeParse(User, { email_address: "a@b.c" });
    const { toJSON } = await render(
      <DriftShieldProvider guard={guard}>
        <DriftDevPanel />
      </DriftShieldProvider>,
    );
    expect(toJSON()).toBeNull();
    expect(screen.queryByTestId("driftshield-dev-panel")).toBeNull();
  });

  it("lists the guard's issues, newest first, and picks up new ones", async () => {
    const guard = guardWith();
    guard.safeParse(User, { email_address: "a@b.c" });
    await render(
      <DriftShieldProvider guard={guard}>
        <DriftDevPanel pollIntervalMs={20} />
      </DriftShieldProvider>,
    );
    expect(screen.getByText("DriftShield: 1 issue (1 unique)")).toBeTruthy();
    expect(
      screen.getByText('Read emailAddress from key "email_address" (normalized)'),
    ).toBeTruthy();

    guard.safeParse(User, { emailAddress: "a@b.c", age: "36" });
    await waitFor(() => expect(screen.getByText("DriftShield: 2 issues (2 unique)")).toBeTruthy());
    const messages = screen.getAllByText(/^(Read emailAddress|Coerced age)/);
    expect(messages.map((m) => m.props.children)).toEqual([
      "Coerced age from string to int",
      'Read emailAddress from key "email_address" (normalized)',
    ]);

    await fireEvent.press(screen.getByRole("button"));
    expect(screen.queryByText(/^Read emailAddress/)).toBeNull();
  });

  it("takes a guard prop outside a provider", async () => {
    const guard = guardWith();
    await render(<DriftDevPanel guard={guard} />);
    expect(screen.getByText("No drift yet.")).toBeTruthy();
  });
});
