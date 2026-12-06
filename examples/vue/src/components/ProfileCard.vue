<script setup lang="ts">
import type { Profile } from "../schemas";

defineProps<{ profile: Profile }>();
</script>

<template>
  <dl class="profile">
    <dt>Name</dt>
    <dd>{{ profile.name }}</dd>
    <dt>Email</dt>
    <dd data-testid="email">{{ profile.emailAddress.toLowerCase() }}</dd>
    <dt>Age</dt>
    <dd>{{ profile.age === undefined ? "unknown" : profile.age.toFixed(0) }}</dd>
    <dt>Role</dt>
    <dd data-testid="role">{{ profile.role.toUpperCase() }}</dd>
  </dl>
</template>
