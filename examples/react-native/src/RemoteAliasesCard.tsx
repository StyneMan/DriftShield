import { useRemoteAliases } from "driftshield-react-native";
import { Pressable, Text, View } from "react-native";
import { aliasesFetch, aliasesUrl, usingRealAliases } from "./config";
import { ALIAS_FIX, publishAliasFix, useMockServer } from "./mockServer";
import { styles } from "./styles";

/**
 * Keeps the guard's aliases in sync with the JSON on the server. Cached aliases (AsyncStorage)
 * apply at startup, before the network answers; the map refreshes on foreground and every
 * 30 seconds, or right away with the button.
 */
export function RemoteAliasesCard({ onUpdated }: { onUpdated?: () => void }) {
  const remote = useRemoteAliases({
    url: aliasesUrl,
    fetch: aliasesFetch,
    refreshIntervalMs: 30_000,
  });
  const server = useMockServer();
  const fixPublished = Object.keys(server.aliases).length > 0;

  const refresh = async () => {
    await remote.refresh();
    onUpdated?.();
  };

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Remote aliases</Text>
      <Text testID="aliases-status">
        Status: {remote.status} ({remote.source}, {remote.registered} entr
        {remote.registered === 1 ? "y" : "ies"})
      </Text>
      <Text style={styles.muted}>
        Updated: {remote.lastUpdated ? remote.lastUpdated.toLocaleTimeString() : "never"}
      </Text>
      {remote.error ? <Text style={styles.muted}>Last error: {remote.error}</Text> : null}

      {usingRealAliases ? (
        <Text style={styles.muted}>Fetching {aliasesUrl}. Edit that file to change aliases.</Text>
      ) : (
        <>
          <Text style={styles.muted}>Alias JSON on the (mock) server:</Text>
          <Text style={styles.code} testID="server-aliases">
            {JSON.stringify(server.aliases)}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={fixPublished}
            onPress={publishAliasFix}
            style={[styles.button, fixPublished && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>
              {fixPublished
                ? "Fix published"
                : `Publish ${JSON.stringify(ALIAS_FIX)} on the server`}
            </Text>
          </Pressable>
        </>
      )}
      <Pressable accessibilityRole="button" onPress={refresh} style={styles.button}>
        <Text style={styles.buttonText}>Refresh aliases now</Text>
      </Pressable>
    </View>
  );
}
