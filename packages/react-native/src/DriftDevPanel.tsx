import type { Guard, IssueSummaryEntry } from "driftshield";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { isDev, useOptionalGuard } from "./env";

export interface DriftDevPanelProps {
  /** Defaults to the guard from `<DriftShieldProvider>`. */
  guard?: Guard;
  /** How many issues to list, newest first. Default 20. */
  maxItems?: number;
  /**
   * How often to re-read `guard.getIssuesSummary()`. Default 1000 ms. `0` turns polling off:
   * the list then updates only when the panel re-renders.
   */
  pollIntervalMs?: number;
  /** Start collapsed to a one-line header. Default false. */
  initiallyCollapsed?: boolean;
  title?: string;
  style?: StyleProp<ViewStyle>;
}

interface Snapshot {
  total: number;
  entries: IssueSummaryEntry[];
}

const EMPTY: Snapshot = { total: 0, entries: [] };

/**
 * Polls the guard's issue summary. The summary only grows, and every new or repeated issue
 * bumps `total`, so an unchanged total means an unchanged list.
 */
function useIssues(guard: Guard | null, pollIntervalMs: number): Snapshot {
  const [store] = useState(() => {
    let cached = EMPTY;
    let source: Guard | null = null;
    return {
      read(g: Guard | null): Snapshot {
        if (!g) return EMPTY;
        if (g !== source) cached = EMPTY;
        source = g;
        const summary = g.getIssuesSummary();
        if (summary.total !== cached.total || cached === EMPTY) {
          cached = { total: summary.total, entries: summary.entries.reverse() };
        }
        return cached;
      },
    };
  });
  const [subscribe] = useState(() => (onChange: () => void) => {
    if (!(pollIntervalMs > 0)) return () => {};
    const timer = setInterval(onChange, pollIntervalMs);
    return () => clearInterval(timer);
  });
  const read = () => store.read(guard);
  return useSyncExternalStore(subscribe, read, read);
}

function Panel({
  guard: guardProp,
  maxItems = 20,
  pollIntervalMs = 1000,
  initiallyCollapsed = false,
  title = "DriftShield",
  style,
}: DriftDevPanelProps): ReactNode {
  const contextGuard = useOptionalGuard();
  const guard = guardProp ?? contextGuard;
  const { total, entries } = useIssues(guard, pollIntervalMs);
  const [collapsed, setCollapsed] = useState(initiallyCollapsed);
  const shown = entries.slice(0, maxItems);

  return (
    <View style={[styles.panel, style]} testID="driftshield-dev-panel">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        onPress={() => setCollapsed((c) => !c)}
        style={styles.header}
      >
        <Text style={styles.title}>
          {title}: {total} issue{total === 1 ? "" : "s"}
          {entries.length > 0 ? ` (${entries.length} unique)` : ""}
        </Text>
        <Text style={styles.toggle}>{collapsed ? "show" : "hide"}</Text>
      </Pressable>
      {collapsed ? null : !guard ? (
        <Text style={styles.empty}>No guard: pass `guard` or wrap in DriftShieldProvider.</Text>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(e) => `${e.schemaName}\u0000${e.path}\u0000${e.kind}`}
          scrollEnabled={shown.length > 4}
          style={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>No drift yet.</Text>}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <Text style={styles.rowTitle}>
                <Text style={styles.kind}>{item.kind}</Text> {item.schemaName}.
                {item.path || "<root>"} ×{item.count}
              </Text>
              <Text style={styles.message} numberOfLines={3}>
                {item.lastMessage}
              </Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

/**
 * A development-only list of the drift a guard has seen, newest first. Renders `null` when
 * `__DEV__` is false, so it can stay in the tree of a release build.
 */
export function DriftDevPanel(props: DriftDevPanelProps): ReactNode {
  if (!isDev()) return null;
  return <Panel {...props} />;
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: "#1f2430",
    borderRadius: 8,
    margin: 8,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  title: { color: "#ffd479", fontWeight: "600" },
  toggle: { color: "#9aa4b2" },
  list: { maxHeight: 240 },
  empty: { color: "#9aa4b2", paddingHorizontal: 12, paddingBottom: 8 },
  row: {
    borderTopColor: "#2d3444",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  rowTitle: { color: "#e6e9ef", fontFamily: "monospace", fontSize: 12 },
  kind: { color: "#ff8a8a", fontWeight: "600" },
  message: { color: "#9aa4b2", fontSize: 12, marginTop: 2 },
});
