# CLAUDE.md

This file gives Claude Code the full context needed to continue work on this project.
Read this file first before touching any code.

---

## Project: Cognito + Nuxt 3 Auth Demo

A fullstack learning project demonstrating AWS Cognito authentication in a Nuxt 3 app.
Built to understand zero trust, OIDC, OAuth 2.0, and how AWS Verified Access works.

**Status:** Scaffold complete. Cognito not yet wired up — user needs to complete AWS setup first.
See `docs/COGNITO_SETUP.md` for the step-by-step AWS Console guide.

---

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend framework | Nuxt 3 (Vue 3) | SSR disabled (`ssr: false`) — Amplify needs browser APIs |
| Auth library | `aws-amplify` v6 | Handles OAuth Code Grant flow, token storage, refresh |
| Auth provider | AWS Cognito User Pool | Acts as OIDC auth broker |
| Identity sources | Cognito native + GitLab OIDC | Two IdPs behind one Cognito Hosted UI |
| Styling | Plain CSS with CSS variables | No UI library — intentional for clarity |
| Language | TypeScript throughout | |

---

## Repo Structure

```
cognito-nuxt-demo/
├── CLAUDE.md                        ← you are here
├── COGNITO_SETUP.md                 ← AWS Console setup guide (do this first)
├── docs/
│   ├── architecture.md              ← full auth flow + concept explanations
│   └── zero-trust-concepts.md       ← zero trust, IdP, MFA, AVA theory notes
├── app/                             ← Nuxt project (self-contained)
│   ├── nuxt.config.ts               ← ssr: false, runtimeConfig for env vars
│   ├── package.json                 ← dependencies and scripts
│   ├── .env                         ← Cognito env vars (not committed)
│   ├── .env.example                 ← copy to .env and fill in Cognito values
│   ├── app.vue                      ← root: calls checkAuth() on every mount
│   ├── plugins/
│   │   └── amplify.client.ts        ← Amplify.configure() — runs once on boot
│   ├── composables/
│   │   └── useAuth.ts               ← shared auth state: user, login, logout, checkAuth
│   ├── middleware/
│   │   └── auth.ts                  ← route guard: redirects to / if not authenticated
│   ├── pages/
│   │   ├── index.vue                ← public home page with Sign In button
│   │   ├── auth/
│   │   │   └── callback.vue         ← handles ?code= redirect from Cognito
│   │   └── dashboard.vue            ← protected page (uses auth middleware)
│   ├── server/
│   │   └── api/
│   │       └── me.get.ts            ← protected API route (verifies access token)
│   └── assets/
│       └── css/
│           └── main.css             ← design tokens + all component styles
└── infra/                           ← (future) IaC code
```

---

## Key Concepts in This Codebase

### How auth flows end-to-end
```
User clicks "Sign In"
  → signInWithRedirect() in useAuth.ts
  → browser goes to Cognito Hosted UI (managed login page)
  → user picks: [username/password] or [Login with GitLab]
  → Cognito authenticates, issues auth code
  → redirects to http://localhost:3000/auth/callback?code=XXXX
  → callback.vue: Amplify auto-exchanges code for tokens (Authorization Code Grant)
  → tokens stored in localStorage by Amplify
  → checkAuth() reads tokens, populates user state
  → navigateTo('/dashboard')
```

### Why `ssr: false` in nuxt.config.ts
Amplify uses `localStorage` and `window` — browser-only APIs.
SSR would try to run Amplify on the server where these don't exist.
All pages render client-side only.

### Why `plugins/amplify.client.ts` has `.client.ts`
The `.client.ts` suffix tells Nuxt to only run this plugin in the browser.
This is where `Amplify.configure()` is called exactly once at app startup.

### How route protection works
Any page that adds `definePageMeta({ middleware: ['auth'] })` is protected.
The middleware (`middleware/auth.ts`) calls `checkAuth()` before the page renders.
If no valid session → `navigateTo('/?reason=auth_required')`.
Public pages use `definePageMeta({ middleware: [] })` to opt out.

### How useState() shares auth state
`useAuth.ts` uses Nuxt's `useState()` with a string key (`'auth:user'`).
This makes `user`, `isLoading`, `idTokenClaims` reactive singletons —
any component calling `useAuth()` gets the same shared state instance.

### What the ID token contains
After login, `idTokenClaims` in useAuth holds the decoded JWT payload:
```json
{
  "sub": "4162",
  "email": "wei_jie@mom.gov.sg",
  "name": "Wei Jie Phua",
  "cognito:username": "sgts-gitlab_4162",
  "iss": "https://cognito-idp.ap-southeast-1.amazonaws.com/...",
  "exp": 1234567890
}
```
These claims come from the OIDC scopes: `openid email profile`.

---

## Environment Variables

All env vars are in `app/.env` (copy from `app/.env.example`).
They are accessed via `useRuntimeConfig().public.*` in components/composables.

| Variable | Where to find it |
|---|---|
| `NUXT_PUBLIC_COGNITO_USER_POOL_ID` | Cognito → User Pool → Overview |
| `NUXT_PUBLIC_COGNITO_CLIENT_ID` | Cognito → App clients → your client |
| `NUXT_PUBLIC_COGNITO_DOMAIN` | Cognito → App integration → Domain |
| `NUXT_PUBLIC_COGNITO_REGION` | AWS region, e.g. `ap-southeast-1` |
| `NUXT_PUBLIC_APP_URL` | `http://localhost:3000` for dev |

---

## Running Locally

```bash
cd app
cp .env.example .env
# fill in .env values (requires Cognito setup — see COGNITO_SETUP.md)

npm install
npm run dev
# → http://localhost:3000
```

---

## What Is Not Done Yet

- [x] Cognito User Pool created
- [x] `.env` filled in
- [x] GitLab OIDC federation configured (sgts-gitlab)
- [x] Backend API route (`server/api/me.get.ts`) with access token verification
- [ ] No logout redirect tested end-to-end
- [ ] No error boundary for expired tokens mid-session

---

## Coding Conventions

- Composables go in `composables/` — prefix with `use`
- Page-level auth guard = `definePageMeta({ middleware: ['auth'] })`
- Public pages = `definePageMeta({ middleware: [] })`
- All Amplify imports come from `aws-amplify/auth` (v6 modular API — NOT the old `Auth` class)
- CSS variables defined in `assets/css/main.css` under `:root {}`
- No UI component library — raw CSS only
- TypeScript strict — no `any` without a comment explaining why

---

## Useful Commands

```bash
# All commands run from the app/ directory
cd app
npm run dev          # start dev server
npm run build        # production build
npm run preview      # preview production build locally

# Check types
npx nuxi typecheck
```

---

## Reference Docs

- [Amplify v6 Auth docs](https://docs.amplify.aws/javascript/build-a-backend/auth/)
- [Nuxt 3 middleware docs](https://nuxt.com/docs/guide/directory-structure/middleware)
- [Cognito Hosted UI docs](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-app-integration.html)
- [AWS Verified Access docs](https://docs.aws.amazon.com/verified-access/latest/ug/what-is-verified-access.html)
