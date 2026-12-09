import { useSafeFetch } from "driftshield-react-native";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { mockFetch, PROFILE_URL, useMockServer } from "./mockServer";
import { User } from "./schemas";
import { styles as shared } from "./styles";

/**
 * The profile, from a backend whose email key keeps changing. The screen reads
 * `profile.emailAddress.toLowerCase()`, which would crash on the raw JSON whenever the key is
 * not exactly "emailAddress".
 */
export function ProfileScreen({ pollMs = 3000 }: { pollMs?: number }) {
  const { status, data, issues, refetch } = useSafeFetch(User, PROFILE_URL, undefined, {
    fetch: mockFetch,
  });
  const server = useMockServer();

  useEffect(() => {
    if (pollMs <= 0) return;
    const timer = setInterval(refetch, pollMs);
    return () => clearInterval(timer);
  }, [refetch, pollMs]);

  const missing = issues.some((i) => i.path === "emailAddress" && i.kind === "missing");

  return (
    <View style={shared.card}>
      <Text style={shared.heading}>Profile</Text>
      {status === "error" ? <Text style={styles.bad}>Could not load the profile.</Text> : null}
      {data ? (
        <>
          <Text style={styles.name}>{data.name}</Text>
          {missing ? (
            <Text style={styles.bad} testID="email">
              Email unavailable: the API sent an unknown key
            </Text>
          ) : (
            <Text style={styles.email} testID="email">
              {data.emailAddress.toLowerCase()}
            </Text>
          )}
        </>
      ) : (
        <Text style={shared.muted}>Loading…</Text>
      )}
      <Text style={shared.muted} testID="wire-key">
        Last response sent the email as: {server.lastEmailKey ?? "-"}
      </Text>
      <Pressable accessibilityRole="button" onPress={refetch} style={shared.button}>
        <Text style={shared.buttonText}>Fetch the profile again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 20, fontWeight: "600", marginBottom: 4 },
  email: { color: "#1a7f37", fontSize: 16, marginBottom: 8 },
  bad: { color: "#b42318", fontSize: 16, marginBottom: 8 },
});
