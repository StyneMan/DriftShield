import { act, fireEvent, render, screen } from "@testing-library/react-native";
import App, { createAppGuard } from "../App";
import { resetMockServer, setLatency } from "../src/mockServer";

beforeEach(() => {
  setLatency(0);
  resetMockServer();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

async function fetchProfileAgain() {
  await act(() => fireEvent.press(screen.getByText("Fetch the profile again")));
}

function shown() {
  return {
    key: screen.getByTestId("wire-key").props.children[1],
    email: screen.getByTestId("email").props.children,
  };
}

/** Fetches until the backend sends the given email key; returns what the screen shows. */
async function fetchUntil(key: string) {
  for (let i = 0; i < 8 && shown().key !== key; i++) await fetchProfileAgain();
  expect(shown().key).toBe(key);
  return shown().email;
}

describe("React Native example", () => {
  it("shows the email for every key spelling, and for mail_addr once remote aliases have it", async () => {
    const { unmount } = await render(<App guard={createAppGuard()} pollMs={0} />);
    await act(async () => {});

    // Normalisation handles three spellings on its own.
    expect(await fetchUntil("emailAddress")).toBe("ada@example.com");
    expect(await fetchUntil("email_address")).toBe("ada@example.com");
    expect(await fetchUntil("emailaddress")).toBe("ada@example.com");
    // "mail_addr" is a different name: no alias yet, so the screen degrades instead of crashing.
    expect(await fetchUntil("mail_addr")).toBe("Email unavailable: the API sent an unknown key");
    expect(screen.getByTestId("aliases-status").props.children).toEqual(
      expect.arrayContaining(["ready", "remote", 0]),
    );

    // Someone edits the alias JSON on the server. Same app, same bundle.
    await act(() => fireEvent.press(screen.getByText(/^Publish/)));
    expect(screen.getByTestId("server-aliases").props.children).toBe(
      '{"User.emailAddress":["mail_addr"]}',
    );
    await act(() => fireEvent.press(screen.getByText("Refresh aliases now")));
    expect(screen.getByTestId("aliases-status").props.children).toEqual(
      expect.arrayContaining(["ready", "remote", 1]),
    );

    expect(await fetchUntil("mail_addr")).toBe("ada@example.com");
    expect(await fetchUntil("emailAddress")).toBe("ada@example.com");

    // The dev panel lists what drifted, including the missing field before the fix.
    expect(screen.getByText(/missing User\.emailAddress/)).toBeTruthy();
    await unmount();
  });
});
