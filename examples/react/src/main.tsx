import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { createAppGuard } from "./drift";
import "./styles.css";

async function start() {
  // The mock backend runs in a service worker; start it before the first request.
  const { worker } = await import("./mocks/browser");
  await worker.start({ onUnhandledRequest: "bypass" });

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App guard={createAppGuard()} />
    </StrictMode>,
  );
}

void start();
