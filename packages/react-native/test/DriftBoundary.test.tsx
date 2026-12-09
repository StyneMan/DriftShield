import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { createGuard, d, DriftBoundary, DriftShieldProvider, useParsed } from "../src";

const User = d.object({ emailAddress: d.string() }, { name: "User" });

function Email({ raw }: { raw: unknown }) {
  const { data } = useParsed(User, raw);
  return <Text>{data.emailAddress}</Text>;
}

describe("DriftBoundary on React Native", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("renders the fallback and a View/Text issue list in __DEV__", async () => {
    const guard = createGuard({ mode: "strict" });
    const onError = jest.fn();
    await render(
      <DriftShieldProvider guard={guard}>
        <DriftBoundary
          onError={onError}
          fallback={({ issues, reset }) => (
            <Pressable onPress={reset}>
              <Text>Fallback with {issues.length} issue</Text>
            </Pressable>
          )}
        >
          <Email raw={{ mail: "a@b.c" }} />
        </DriftBoundary>
      </DriftShieldProvider>,
    );
    expect(screen.getByText("Fallback with 1 issue")).toBeTruthy();
    const list = screen.getByTestId("driftshield-issues");
    expect(list.type).toBe("View");
    expect(screen.getByText(/DriftShield: 1 issue in User/)).toBeTruthy();
    expect(screen.getByText(/emailAddress missing/)).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);

    await act(() => fireEvent.press(screen.getByText("Fallback with 1 issue")));
    expect(screen.getByText("Fallback with 1 issue")).toBeTruthy();
  });

  it("hides the issue list when showIssues is false or __DEV__ is false", async () => {
    const guard = createGuard({ mode: "strict" });
    const tree = (props: { showIssues?: boolean }) => (
      <DriftShieldProvider guard={guard}>
        <DriftBoundary fallback={<Text>Oops</Text>} {...props}>
          <Email raw={{}} />
        </DriftBoundary>
      </DriftShieldProvider>
    );
    const { unmount } = await render(tree({ showIssues: false }));
    expect(screen.getByText("Oops")).toBeTruthy();
    expect(screen.queryByTestId("driftshield-issues")).toBeNull();
    await unmount();

    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    await render(tree({}));
    expect(screen.getByText("Oops")).toBeTruthy();
    expect(screen.queryByTestId("driftshield-issues")).toBeNull();
  });
});
