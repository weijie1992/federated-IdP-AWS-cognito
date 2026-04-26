<template>
  <div class="page home-page">
    <nav class="navbar">
      <span class="logo">🔐 CognitoDemo</span>
      <div class="nav-right">
        <template v-if="isAuthenticated">
          <span class="nav-user">{{ user?.email }}</span>
          <NuxtLink to="/dashboard" class="btn btn-ghost">Dashboard</NuxtLink>
          <button class="btn btn-outline" @click="logout">Sign out</button>
        </template>
        <template v-else>
          <button class="btn btn-primary" @click="login">Sign in</button>
        </template>
      </div>
    </nav>

    <main class="hero">
      <!-- Auth required banner -->
      <div
        v-if="route.query.reason === 'auth_required'"
        class="banner banner-warn"
      >
        🔒 You need to sign in to access that page.
      </div>

      <div class="hero-content">
        <div class="badge">AWS Cognito + Nuxt 3</div>
        <h1 class="hero-title">
          Auth that<br />
          <span class="accent">actually makes sense</span>
        </h1>
        <p class="hero-sub">
          A minimal demo showing Cognito Hosted UI with native login and GitLab
          OIDC federation — Authorization Code Grant flow.
        </p>

        <div class="hero-actions">
          <template v-if="isAuthenticated">
            <NuxtLink to="/dashboard" class="btn btn-primary btn-lg">
              Go to Dashboard →
            </NuxtLink>
          </template>
          <template v-else>
            <button class="btn btn-primary btn-lg" @click="login">
              Sign in with Cognito
            </button>
            <p class="hint">
              This opens Cognito's Hosted UI — you'll see both<br />
              <strong>username/password</strong> and
              <strong>GitLab SSO</strong> options
            </p>
          </template>
        </div>
      </div>

      <!-- Explains what happens visually -->
      <div class="flow-diagram">
        <div class="flow-step">
          <div class="flow-icon">🌐</div>
          <div class="flow-label">Your App</div>
          <div class="flow-desc">Nuxt on localhost:3000</div>
        </div>
        <div class="flow-arrow">→</div>
        <div class="flow-step">
          <div class="flow-icon">🔑</div>
          <div class="flow-label">Cognito Hosted UI</div>
          <div class="flow-desc">Managed login page</div>
        </div>
        <div class="flow-arrow">→</div>
        <div class="flow-step">
          <div class="flow-icon">🦊</div>
          <div class="flow-label">GitLab OIDC</div>
          <div class="flow-desc">If user picks SSO</div>
        </div>
        <div class="flow-arrow">→</div>
        <div class="flow-step">
          <div class="flow-icon">✅</div>
          <div class="flow-label">Callback</div>
          <div class="flow-desc">/auth/callback?code=...</div>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { useRoute } from 'nuxt/app';
import { useAuth } from '../composables/useAuth';

const route = useRoute();
const { user, isAuthenticated, login, logout } = useAuth();

// Public page — no middleware, anyone can visit
definePageMeta({ middleware: [] });
</script>
