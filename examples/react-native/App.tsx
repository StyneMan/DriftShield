import {
  createGuard,
  DriftDevPanel,
  DriftShieldProvider,
  type Guard,
} from "driftshield-react-native";
import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { ProfileScreen } from "./src/ProfileScreen";
import { RemoteAliasesCard } from "./src/RemoteAliasesCard";

/** One guard for the app. Safe mode: drift never crashes a screen, it is only reported. */
export function createAppGuard(): Guard {
  return createGuard({
    mode: "safe",
    onDrift(issue, context) {
      console.warn(`[DriftShield] ${context.schemaName}.${issue.path}: ${issue.message}`);
    },
  });
}

export default function App({ guard, pollMs }: { guard?: Guard; pollMs?: number }) {
  const [appGuard] = useState(() => guard ?? createAppGuard());
  // Changing the key remounts the profile, which fetches again with the new aliases.
  const [profileKey, setProfileKey] = useState(0);

  return (
    <DriftShieldProvider guard={appGuard}>
      <ScrollView contentContainerStyle={styles.screen}>
        <Text style={styles.title}>DriftShield on React Native</Text>
        <ProfileScreen key={profileKey} pollMs={pollMs} />
        <RemoteAliasesCard onUpdated={() => setProfileKey((k) => k + 1)} />
        <DriftDevPanel maxItems={10} pollIntervalMs={pollMs === 0 ? 0 : 1000} />
      </ScrollView>
    </DriftShieldProvider>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: "#f0f2f5", padding: 16, paddingTop: 64 },
  title: { fontSize: 22, fontWeight: "700", marginBottom: 16 },
});
