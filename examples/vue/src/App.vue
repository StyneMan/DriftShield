<script setup lang="ts">
import { DriftBoundary } from "driftshield-vue";
import ProfileScreen from "./components/ProfileScreen.vue";

withDefaults(defineProps<{ pollMs?: number }>(), { pollMs: 3000 });
</script>

<template>
  <nav>
    mode: <strong>{{ $driftShield.mode }}</strong> (add <code>?strict</code> to the URL to try
    strict mode)
  </nav>
  <!-- Only matters in strict mode: safe mode never raises a DriftError. -->
  <DriftBoundary>
    <ProfileScreen :poll-ms="pollMs" />
    <template #fallback="{ reset }">
      <p role="alert">
        The API response drifted. <button type="button" @click="reset">Try again</button>
      </p>
    </template>
  </DriftBoundary>
</template>
