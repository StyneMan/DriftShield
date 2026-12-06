<script setup lang="ts">
import type { Issue } from "driftshield-vue";
import { driftLog } from "../drift";

/**
 * Developer-only view of what drifted. Rendered only when `import.meta.env.DEV` (or `force`),
 * so production builds show nothing.
 */
withDefaults(defineProps<{ issues: Issue[]; force?: boolean }>(), { force: false });

const isDev = import.meta.env.DEV;

function pathOf(issue: Issue): string {
  return issue.path || "(root)";
}

function describe(issue: Issue): string {
  const sentAs = issue.receivedKey ? ` (sent as "${issue.receivedKey}")` : "";
  return `${issue.kind}${sentAs} ${issue.message}`;
}
</script>

<template>
  <aside v-if="isDev || force" class="drift-panel" aria-label="Drift panel">
    <h2>Drift panel (dev only)</h2>
    <h3>Latest response</h3>
    <p v-if="issues.length === 0">No drift.</p>
    <ul v-else data-testid="latest-issues">
      <li v-for="(issue, i) in issues" :key="i">
        <code>{{ pathOf(issue) }}</code> {{ describe(issue) }}
      </li>
    </ul>
    <h3>First seen this session</h3>
    <ul data-testid="drift-log">
      <li v-for="entry in driftLog" :key="entry.id">
        <time>{{ entry.at }}</time> {{ entry.schemaName }}: <code>{{ pathOf(entry.issue) }}</code>
        {{ describe(entry.issue) }}
      </li>
    </ul>
  </aside>
</template>
