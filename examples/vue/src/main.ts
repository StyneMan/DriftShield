import { DriftShieldPlugin } from "driftshield-vue";
import { createApp } from "vue";
import App from "./App.vue";
import { createAppGuard } from "./drift";
import "./styles.css";

async function start() {
  // The mock backend runs in a service worker; start it before the first request.
  const { worker } = await import("./mocks/browser");
  await worker.start({ onUnhandledRequest: "bypass" });

  createApp(App).use(DriftShieldPlugin, { guard: createAppGuard() }).mount("#app");
}

void start();
