import {
  DriftBoundary as BaseDriftBoundary,
  type DriftBoundaryProps,
  type DriftFallbackProps,
} from "driftshield-react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { isDev } from "./env";

function IssueList({ error }: Pick<DriftFallbackProps, "error">): ReactNode {
  const { issues, schemaName } = error;
  return (
    <View style={styles.box} testID="driftshield-issues">
      <Text style={styles.summary}>
        DriftShield: {issues.length} issue{issues.length === 1 ? "" : "s"} in {schemaName}
      </Text>
      {issues.map((issue, i) => (
        <Text key={i} style={styles.issue}>
          {issue.path || "<root>"} {issue.kind}: {issue.message}
        </Text>
      ))}
    </View>
  );
}

/**
 * `DriftBoundary` from driftshield-react with the same props, but the issue list is drawn with
 * `View` and `Text` (the web version uses `<details>`, which React Native cannot render).
 * `showIssues` defaults to `__DEV__`.
 */
export function DriftBoundary({ fallback, showIssues = isDev(), ...rest }: DriftBoundaryProps) {
  const render = (props: DriftFallbackProps): ReactNode => (
    <>
      {typeof fallback === "function" ? fallback(props) : fallback}
      {showIssues ? <IssueList error={props.error} /> : null}
    </>
  );
  return <BaseDriftBoundary {...rest} showIssues={false} fallback={render} />;
}
DriftBoundary.displayName = "DriftBoundary";

const styles = StyleSheet.create({
  box: { backgroundColor: "#fff4f4", borderRadius: 6, marginTop: 8, padding: 8 },
  summary: { color: "#8a1c1c", fontWeight: "600", marginBottom: 4 },
  issue: { color: "#5a1010", fontFamily: "monospace", fontSize: 12 },
});
