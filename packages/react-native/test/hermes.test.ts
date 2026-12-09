// Hermes builds without full Unicode data may lack String.prototype.normalize (or throw for
// "NFKC"). The core must keep working there: it skips NFKC and still folds case and separators.
// This runs the published core build, as an app would.
import { d } from "../src";
import { guardWith } from "./helpers";

const User = d.object({ id: d.int(), emailAddress: d.string() }, { name: "User" });
const original = Object.getOwnPropertyDescriptor(String.prototype, "normalize")!;

afterEach(() => {
  Object.defineProperty(String.prototype, "normalize", original);
});

describe("Hermes compatibility: String.prototype.normalize", () => {
  it.each([
    ["missing", () => delete (String.prototype as { normalize?: unknown }).normalize],
    [
      "throwing",
      () =>
        Object.defineProperty(String.prototype, "normalize", {
          ...original,
          value() {
            throw new RangeError("Invalid normalization form");
          },
        }),
    ],
  ])("parses drifted keys when normalize is %s", (_label, simulate) => {
    simulate();
    expect(typeof "".normalize === "function" ? "throwing" : "missing").toBe(_label);

    const guard = guardWith();
    for (const key of ["emailAddress", "email_address", "EmailAddress", "email-address"]) {
      const result = guard.safeParse(User, { id: "1", [key]: "a@b.c" });
      expect(result).toMatchObject({ ok: true, data: { id: 1, emailAddress: "a@b.c" } });
    }
  });

  it("uses NFKC when normalize is available", () => {
    const guard = guardWith();
    // Full-width letters fold to ASCII only with NFKC.
    const result = guard.safeParse(User, { id: 1, ｅｍａｉｌ＿ａｄｄｒｅｓｓ: "a@b.c" });
    expect(result.data.emailAddress).toBe("a@b.c");
  });
});
