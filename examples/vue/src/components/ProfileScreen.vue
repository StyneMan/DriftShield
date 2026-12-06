<script setup lang="ts">
import { useSafeFetch } from "driftshield-vue";
import { onMounted, onUnmounted } from "vue";
import { PROFILE_URL } from "../api";
import { Profile } from "../schemas";
import DriftPanel from "./DriftPanel.vue";
import ProfileCard from "./ProfileCard.vue";

/** Refetches every `pollMs` to show the drift; 0 turns polling off. */
const props = withDefaults(defineProps<{ pollMs?: number }>(), { pollMs: 3000 });

const { status, data, error, issues, refetch } = useSafeFetch(Profile, PROFILE_URL);

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  if (props.pollMs > 0) timer = setInterval(refetch, props.pollMs);
});
onUnmounted(() => clearInterval(timer));
</script>

<template>
  <section>
    <h1>Profile (useSafeFetch)</h1>
    <p>
      Status: <span data-testid="status">{{ status }}</span>
      {{ " " }}
      <button type="button" @click="refetch">Fetch again</button>
    </p>
    <p v-if="status === 'error'" role="alert">Could not load the profile: {{ error?.message }}</p>
    <ProfileCard v-if="data" :profile="data" />
    <DriftPanel :issues="issues" />
  </section>
</template>
