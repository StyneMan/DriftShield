import { createGuard, type Guard, type GuardConfig } from "driftshield";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const GuardContext = createContext<Guard | null>(null);

/** Newest `onDrift` for each guard a provider created from config. */
const latestOnDrift = new WeakMap<Guard, GuardConfig["onDrift"]>();
GuardContext.displayName = "DriftShieldContext";

/** Props for `<DriftShieldProvider>`: pass an existing guard, or a config to create one. */
export type DriftShieldProviderProps =
  | { guard: Guard; config?: never; children?: ReactNode }
  | { guard?: never; config?: GuardConfig; children?: ReactNode };

/**
 * Provides one `Guard` to every hook below it.
 *
 * With `config`, the guard is created once on mount. Later changes to `mode`, `coerce` or
 * `reportUnknownKeys` are ignored; `onDrift` always calls the latest function passed.
 * With `guard`, that instance is used as is.
 */
export function DriftShieldProvider(props: DriftShieldProviderProps): ReactNode {
  const { guard, config, children } = props;
  // Created once. Its onDrift looks up the newest callback, so it is never recreated.
  const [own] = useState<Guard>(() => {
    if (guard) return guard;
    const created: Guard = createGuard({
      ...config,
      onDrift: (issue, context) => latestOnDrift.get(created)?.(issue, context),
    });
    latestOnDrift.set(created, config?.onDrift);
    return created;
  });

  const onDrift = config?.onDrift;
  useEffect(() => {
    if (own !== guard) latestOnDrift.set(own, onDrift);
  }, [own, guard, onDrift]);

  return <GuardContext.Provider value={guard ?? own}>{children}</GuardContext.Provider>;
}

/** Returns the guard from the nearest `<DriftShieldProvider>`. Throws outside one. */
export function useGuard(): Guard {
  const guard = useContext(GuardContext);
  if (!guard) {
    throw new Error(
      "driftshield-react: useGuard() was called outside <DriftShieldProvider>. " +
        "Wrap your app (or the part that uses DriftShield hooks) in " +
        "<DriftShieldProvider config={{ ... }}> or <DriftShieldProvider guard={guard}>.",
    );
  }
  return guard;
}
