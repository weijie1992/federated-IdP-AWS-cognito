// middleware/auth.ts
// Route middleware runs before a page renders.
// Any page that adds `definePageMeta({ middleware: 'auth' })` will be protected.
//
// Flow:
//   User visits /dashboard
//   → Nuxt runs this middleware first
//   → if not logged in → redirected to / with a message
//   → if logged in → page renders normally

import { useAuth } from '../composables/useAuth';

export default defineNuxtRouteMiddleware(async (to) => {
  // Don't run middleware on the callback page itself (would cause a redirect loop)
  if (to.path === '/auth/callback') return;

  const { isAuthenticated, checkAuth } = useAuth();

  // checkAuth() reads from localStorage — fast, no network call if already cached
  await checkAuth();

  if (!isAuthenticated.value) {
    // Redirect to home page — the login button is there
    return navigateTo('/?reason=auth_required');
  }
});
