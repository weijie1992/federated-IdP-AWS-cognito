<template>
  <div class="page callback-page">
    <div class="callback-card">
      <div v-if="error" class="error-state">
        <div class="error-icon">❌</div>
        <h2>Authentication Failed</h2>
        <p class="error-msg">{{ error }}</p>
        <NuxtLink to="/" class="btn btn-primary">Back to Home</NuxtLink>
      </div>
      <div v-else class="loading-state">
        <div class="spinner" />
        <h2>Completing sign in...</h2>
        <p>Exchanging authorization code for tokens</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// This page lives at /auth/callback
// It MUST match the redirect URL you added to Cognito's App Client.
//
// What happens here:
// 1. Cognito redirects here with ?code=XXXX after successful login
// 2. Amplify intercepts the URL, extracts the code
// 3. Amplify exchanges the code for tokens (server-to-server call to Cognito)
//    This is the Authorization Code Grant exchange we discussed
// 4. Tokens are stored in localStorage
// 5. We call checkAuth() to populate our user state
// 6. Redirect to dashboard

definePageMeta({ middleware: [] }); // No auth guard on callback itself

const error = ref<string | null>(null);

const { checkAuth } = useAuth();

onMounted(async () => {
  try {
    // Amplify automatically handles the ?code= param in the URL.
    // Just calling checkAuth() after a short tick is enough —
    // Amplify processes the code exchange internally on page load.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await checkAuth();
    await navigateTo('/dashboard');
  } catch (e: any) {
    error.value = e?.message || 'Unknown error during authentication';
  }
});
</script>
