import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { d, DriftShieldProvider, useSafeFetch } from "../src";
import { controlledFetch, guardWith } from "./helpers";

const User = d.object(
  { id: d.int(), name: d.string(), emailAddress: d.string() },
  { name: "User" },
);

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

function Profile({ fetchImpl }: { fetchImpl: FetchImpl }) {
  const { data } = useSafeFetch(User, "https://api.example.com/user", undefined, {
    fetch: fetchImpl,
  });
  if (!data) return <Text>loading</Text>;
  return <Text testID="email">{data.emailAddress.toLowerCase()}</Text>;
}

describe("useSafeFetch on React Native", () => {
  it.each(["emailAddress", "email_address", "emailaddress"])(
    "renders the email in a Text when the key is %s",
    async (key) => {
      const { fn, calls } = controlledFetch();
      const onDrift = jest.fn();
      await render(
        <DriftShieldProvider guard={guardWith({ onDrift })}>
          <Profile fetchImpl={fn} />
        </DriftShieldProvider>,
      );
      expect(screen.getByText("loading")).toBeTruthy();

      await act(() => calls[0]!.respond({ id: 1, name: "Ada", [key]: "Ada@Example.com" }));

      // A host <Text> (RNTL queries return host elements) holding the parsed email.
      const email = screen.getByTestId("email");
      expect(email.type).toBe("Text");
      expect(email.props.children).toBe("ada@example.com");
      expect(screen.getByText("ada@example.com")).toBe(email);
      if (key === "emailAddress") expect(onDrift).not.toHaveBeenCalled();
      else {
        expect(onDrift).toHaveBeenCalledWith(
          expect.objectContaining({ path: "emailAddress", receivedKey: key }),
          { schemaName: "User", url: "https://api.example.com/user" },
        );
      }
    },
  );
});
