// composables/useAuth.ts
// A composable is a reusable piece of stateful logic in Vue/Nuxt.
// By using useState() from Nuxt, the auth state is shared across ALL components —
// no prop drilling, no global store needed for this simple case.

import {
  signOut as amplifySignOut,
  signInWithRedirect, // triggers the Hosted UI (handles both Cognito + GitLab)
  getCurrentUser, // returns the logged-in user or throws
  fetchAuthSession // returns the raw tokens (JWT access + ID token)
} from 'aws-amplify/auth';
import { useState, navigateTo } from 'nuxt/app';

// The shape of our user object
interface AuthUser {
  username: string;
  userId: string;
  email?: string;
  name?: string;
}

export const useAuth = () => {
  // useState key must be unique — Nuxt uses this to share state across components
  const user = useState<AuthUser | null>('auth:user', () => null);
  const isLoading = useState<boolean>('auth:loading', () => false);
  const idTokenClaims = useState<Record<string, any> | null>(
    'auth:claims',
    () => null
  );

  // Called on app load and after callback — checks if a session already exists
  const checkAuth = async () => {
    isLoading.value = true;
    try {
      // getCurrentUser() reads from localStorage (where Amplify caches the session)
      // Throws a 'UserUnAuthenticatedException' if no session found
      const currentUser = await getCurrentUser();

      // fetchAuthSession() returns the actual JWT tokens
      // { forceRefresh: false } means use cached tokens unless expired
      const session = await fetchAuthSession({ forceRefresh: false });
      const idToken = session.tokens?.idToken;

      if (idToken) {
        // The ID token payload contains all the OIDC claims we requested:
        // email, name, sub — these come from the 'openid email profile' scopes
        const payload = idToken.payload;

        user.value = {
          username: currentUser.username,
          userId: currentUser.userId,
          email: payload.email as string,
          name: (payload.name || payload['cognito:username']) as string
        };

        // Store the full claims so the profile page can display them
        idTokenClaims.value = payload as Record<string, any>;
      }
    } catch {
      // Not authenticated — this is normal for public pages
      user.value = null;
      idTokenClaims.value = null;
    } finally {
      isLoading.value = false;
    }
  };

  // Triggers Cognito Hosted UI — the managed login page that shows:
  //   [Sign in with username/password]  ← Cognito native
  //   [Sign in with sgts-gitlab]        ← your GitLab OIDC button
  // After login, Cognito redirects to /auth/callback with ?code=...
  const login = () => {
    signInWithRedirect();
  };

  const logout = async () => {
    await amplifySignOut();
    user.value = null;
    idTokenClaims.value = null;
    navigateTo('/');
  };

  const isAuthenticated = computed(() => user.value !== null);

  return {
    user,
    isLoading,
    idTokenClaims,
    isAuthenticated,
    checkAuth,
    login,
    logout
  };
};
