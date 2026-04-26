<template>
  <div class="page dashboard-page">
    <nav class="navbar">
      <NuxtLink to="/" class="logo">🔐 CognitoDemo</NuxtLink>
      <div class="nav-right">
        <span class="nav-user">{{ user?.email }}</span>
        <button class="btn btn-outline" @click="logout">Sign out</button>
      </div>
    </nav>

    <main class="dashboard-main">
      <div class="dashboard-header">
        <h1>Welcome back, <span class="accent">{{ displayName }}</span> 👋</h1>
        <p>You are authenticated. This page is protected by the <code>auth</code> middleware.</p>
      </div>

      <div class="cards-grid">
        <!-- Session info card -->
        <div class="card">
          <div class="card-header">
            <span class="card-icon">👤</span>
            <h2>Your Identity</h2>
          </div>
          <div class="info-rows">
            <div class="info-row">
              <span class="info-label">Email</span>
              <span class="info-value">{{ user?.email }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">Username</span>
              <span class="info-value mono">{{ user?.username }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">User ID (sub)</span>
              <span class="info-value mono small">{{ user?.userId }}</span>
            </div>
          </div>
        </div>

        <!-- Token claims card -->
        <div class="card">
          <div class="card-header">
            <span class="card-icon">🎫</span>
            <h2>ID Token Claims</h2>
          </div>
          <p class="card-sub">
            These are the OIDC claims inside your JWT ID Token —
            decoded from Base64. This is what Verified Access would read.
          </p>
          <div class="token-block">
            <pre>{{ formattedClaims }}</pre>
          </div>
        </div>

        <!-- How it works card -->
        <div class="card card-full">
          <div class="card-header">
            <span class="card-icon">🔒</span>
            <h2>How This Page Is Protected</h2>
          </div>
          <div class="explainer-steps">
            <div class="ex-step">
              <div class="ex-num">1</div>
              <div class="ex-text">
                <strong>Route guard triggered</strong><br />
                When you navigated to <code>/dashboard</code>, Nuxt ran
                <code>middleware/auth.ts</code> before rendering anything.
              </div>
            </div>
            <div class="ex-step">
              <div class="ex-num">2</div>
              <div class="ex-text">
                <strong>Session check</strong><br />
                The middleware called <code>checkAuth()</code> which read your
                tokens from <code>localStorage</code> — no network call needed
                if tokens aren't expired.
              </div>
            </div>
            <div class="ex-step">
              <div class="ex-num">3</div>
              <div class="ex-text">
                <strong>Token validation</strong><br />
                Amplify verified the token signature and expiry locally.
                If expired, it uses the refresh token to get a new access token
                silently (no re-login needed).
              </div>
            </div>
            <div class="ex-step">
              <div class="ex-num">4</div>
              <div class="ex-text">
                <strong>Page rendered</strong><br />
                Since you were authenticated, the middleware returned nothing
                (allowed through) and the page rendered.
                If you weren't logged in, you'd be at <code>/?reason=auth_required</code>.
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
// 👇 This single line is what makes this page protected
// Nuxt will run middleware/auth.ts before rendering
definePageMeta({ middleware: ['auth'] })

const { user, idTokenClaims, logout } = useAuth()

const displayName = computed(() => {
  return user.value?.name || user.value?.email?.split('@')[0] || 'there'
})

const formattedClaims = computed(() => {
  if (!idTokenClaims.value) return '{}'
  // Filter out some internal Cognito noise for readability
  const { at_hash, ...readable } = idTokenClaims.value
  return JSON.stringify(readable, null, 2)
})
</script>
