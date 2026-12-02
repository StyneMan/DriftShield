// @ts-check
import { createGuardedLoader, createMockApi, installMockApi, loadUserNaive } from "./api.js";

const POLL_MS = 1000;

const api = createMockApi({ intervalMs: 3000 });
installMockApi(api);

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {string} tag @param {string} text @param {string} [className] */
function el(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

const reported = $("reported");
const log = $("log");

const { guard, load } = createGuardedLoader((issue, context) => {
  const item = el("li", `${issue.kind} · ${issue.path} ← "${issue.receivedKey ?? "?"}"`);
  item.title = `${context.schemaName} ${context.url ?? ""}: ${issue.message}`;
  reported.prepend(item);
});

let lastKey = "";

async function tick() {
  const key = api.variant();
  $("variant").textContent = key;

  // Naive panel: reads json.emailAddress directly.
  try {
    const user = await loadUserNaive(fetch);
    $("naive-email").textContent = user.email;
    $("naive").classList.remove("broken");
    $("naive-error").textContent = "";
  } catch (error) {
    $("naive-email").textContent = "—";
    $("naive").classList.add("broken");
    $("naive-error").textContent = `💥 ${error instanceof Error ? error.message : String(error)}`;
  }

  // DriftShield panel: same request, through safeFetch.
  const result = await load();
  $("safe-email").textContent = result.email;
  $("safe-status").textContent = result.ok ? "ok" : "degraded";

  if (key !== lastKey) {
    lastKey = key;
    const kinds = result.issues.map((i) => `${i.kind}(${i.receivedKey ?? i.path})`).join(", ");
    const time = new Date().toLocaleTimeString();
    log.prepend(el("li", `${time} key "${key}" → ${kinds || "no drift"}`));
    while (log.children.length > 20) log.lastElementChild?.remove();
  }

  const summary = guard.getIssuesSummary();
  $("summary").textContent = Object.entries(summary.byKind)
    .map(([kind, count]) => `${kind}: ${count}`)
    .join(" · ");
}

void tick();
setInterval(() => void tick(), POLL_MS);
