import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    marginBottom: 12,
    padding: 16,
  },
  heading: { color: "#57606a", fontSize: 13, fontWeight: "600", marginBottom: 8 },
  muted: { color: "#57606a", fontSize: 13, marginTop: 4 },
  code: {
    backgroundColor: "#f6f8fa",
    borderRadius: 6,
    fontFamily: "monospace",
    fontSize: 12,
    marginTop: 4,
    padding: 8,
  },
  button: {
    alignItems: "center",
    backgroundColor: "#0969da",
    borderRadius: 8,
    marginTop: 12,
    paddingVertical: 10,
  },
  buttonDisabled: { backgroundColor: "#8c959f" },
  buttonText: { color: "#ffffff", fontWeight: "600" },
});
