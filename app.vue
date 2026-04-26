<template>
  <div>
    <NuxtPage />
  </div>
</template>

<script setup lang="ts">
// app.vue is the root of every page.
// We run checkAuth() here so that if a user refreshes the page,
// their session is restored from localStorage before anything renders.
const { checkAuth } = useAuth()

onMounted(async () => {
  await checkAuth()
})
</script>
