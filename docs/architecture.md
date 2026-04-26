# Architecture — Cognito Auth Flow

Captured from learning session. This explains how every piece fits together.

---

## The Big Picture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Your Organisation                            │
│                                                                     │
│   ┌──────────┐    ┌──────────────────┐    ┌────────────────────┐   │
│   │  Nuxt 3  │───▶│  AWS Cognito     │───▶│  sgts-gitlab       │   │
│   │  App     │    │  User Pool       │    │  (GitLab OIDC IdP) │   │
│   │localhost │    │  (auth broker)   │    │                    │   │
│   └──────────┘    └──────────────────┘    └────────────────────┘   │
│                            │                                        │
│                   ┌────────▼──────────┐                            │
│                   │ AWS Verified      │                            │
│                   │ Access (AVA)      │                            │
│                   │ (zero trust gate) │                            │
│                   └───────────────────┘                            │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Component Roles

### Nuxt 3 App (this repo)
- The frontend application users interact with
- Uses `aws-amplify` to speak OIDC/OAuth with Cognito
- Does NOT verify tokens itself — delegates everything to Amplify + Cognito
- Stores tokens in `localStorage` (via Amplify)

### AWS Cognito User Pool (`sandbox-verified-access`)
- Acts as an **authentication broker** — the middle layer
- Has two identity sources wired in:
  1. **Cognito native** — its own username/password directory
  2. **sgts-gitlab** — GitLab configured as an OIDC external IdP
- Exposes a **Hosted UI** — a managed login page showing both login options
- Issues its own JWT tokens (ID token, access token, refresh token) after authenticating
- Users auto-provisioned on first GitLab login (JIT provisioning)

### GitLab (`sgts-gitlab`)
- Your organisation's GitLab instance
- Acts as an **OIDC Identity Provider** for Cognito federation
- GitLab is the source of truth for developer identities
- Cognito redirects users there when they pick "Login with GitLab"
- GitLab returns an OIDC ID token → Cognito validates it → creates shadow user

### AWS Verified Access (AVA)
- **Zero trust reverse proxy** for internal apps
- Sits in front of internal services (EKS pods, EC2, internal ALBs)
- Evaluates a Cedar policy on every request before proxying
- Uses Cognito as its OIDC trust provider
- The callback URLs `access.sandbox.wins-wp.com/oauth2/idpresponse` are AVA's endpoints

---

## Login Flow — Sequence Diagram

```mermaid
sequenceDiagram
    participant User as User (Browser)
    participant App as Nuxt App
    participant Amplify as Amplify SDK
    participant Cognito as Cognito Hosted UI
    participant GitLab as GitLab OIDC
    participant Pool as Cognito User Pool

    User->>App: Clicks "Sign In"
    App->>Amplify: signInWithRedirect()
    Amplify->>User: window.location → Cognito /oauth2/authorize

    User->>Cognito: Browser redirects to Hosted UI
    Note over Cognito: Shows login form +<br/>"Sign in with sgts-gitlab"

    alt Native Cognito Login
        User->>Cognito: Enters email + password
        Cognito->>Pool: Validate credentials
        Pool-->>Cognito: ✓ Authenticated
    else GitLab OIDC Login
        User->>Cognito: Clicks "Sign in with sgts-gitlab"
        Cognito->>GitLab: Redirect to GitLab /oauth/authorize
        User->>GitLab: Authenticates with GitLab
        GitLab-->>Cognito: Returns auth code
        Cognito->>GitLab: Exchanges code for tokens
        GitLab-->>Cognito: Returns ID token (sub, email, name)
        Cognito->>Pool: Creates/updates federated user
    end

    Cognito->>User: Redirect to /auth/callback?code=XXXX

    User->>App: Browser loads callback.vue
    App->>Amplify: Amplify detects ?code= in URL
    Amplify->>Pool: POST /oauth2/token (code + PKCE verifier)
    Pool-->>Amplify: Returns access_token, id_token, refresh_token
    Amplify->>Amplify: Stores tokens in localStorage

    App->>Amplify: checkAuth() → getCurrentUser()
    Amplify-->>App: Returns user + session
    App->>App: Populates useState (user, idTokenClaims)
    App->>User: navigateTo('/dashboard')
```

---

## Detailed Auth Flow (Authorization Code Grant)

This is the OAuth 2.0 Authorization Code Grant flow. It is the most secure OAuth flow
because tokens are never exposed in the browser URL.

```
Step 1 — User visits protected page
  Browser → http://localhost:3000/dashboard
  Nuxt middleware (auth.ts) runs → checkAuth() → no session found
  → navigateTo('/?reason=auth_required')

Step 2 — User clicks Sign In
  useAuth.login() calls signInWithRedirect()
  Amplify constructs the authorization URL:
    https://<cognito-domain>/oauth2/authorize
      ?client_id=<client-id>
      &response_type=code          ← Authorization Code Grant
      &scope=openid+email+profile
      &redirect_uri=http://localhost:3000/auth/callback
      &state=<random-csrf-token>   ← prevents CSRF attacks
  Browser redirects there

Step 3 — Cognito Hosted UI shown
  User sees managed login page with:
    [username field] [password field] [Sign in]
    [Sign in with sgts-gitlab button]

Step 4a — If native Cognito login
  User enters username/password
  Cognito validates against its internal directory
  → issues auth code
  → redirects to http://localhost:3000/auth/callback?code=XXXX&state=YYYY

Step 4b — If GitLab login
  Cognito redirects user to GitLab:
    https://sgts-gitlab.com/oauth/authorize?...
  User authenticates in GitLab (with GitLab's own MFA if configured)
  GitLab issues OIDC ID token → returns to Cognito's /oauth2/idpresponse
  Cognito validates the GitLab token
  Cognito creates/updates shadow user (sgts-gitlab_4162)
  Cognito issues its own auth code
  → redirects to http://localhost:3000/auth/callback?code=XXXX

Step 5 — Callback page handles the code
  pages/auth/callback.vue mounts
  Amplify sees ?code=XXXX in the URL
  Amplify makes a server-to-server POST to Cognito's /oauth2/token:
    POST https://<cognito-domain>/oauth2/token
    Body: grant_type=authorization_code&code=XXXX&redirect_uri=...&client_id=...
  Cognito returns:
    { access_token, id_token, refresh_token, expires_in: 3600 }
  Amplify stores all tokens in localStorage
  Tokens never appeared in a URL — this is why Code Grant is secure

Step 6 — Session established
  checkAuth() reads tokens from localStorage
  fetchAuthSession() decodes the ID token JWT
  user state populated: { email, username, userId, name }
  navigateTo('/dashboard')

Step 7 — Protected page renders
  /dashboard loads, middleware runs again
  checkAuth() finds tokens in localStorage — fast, no network call
  Amplify checks expiry — if within 1hr, valid
  If expired — Amplify silently uses refresh_token to get new access_token
  Page renders with user data
```

---

## Token Lifecycle

```
Access Token  — expires in 1 hour
  Used for: authorizing API calls
  Stored in: localStorage (by Amplify)
  On expiry: Amplify auto-refreshes using refresh token

ID Token      — expires in 1 hour
  Used for: identity claims (who the user is)
  Contains: email, name, sub, iss, exp, aud
  This is the JWT we decode in useAuth.ts

Refresh Token — expires in 30 days
  Used for: getting new access + ID tokens silently
  Stored in: localStorage (by Amplify)
  On expiry: user must log in again
```

---

## Your Organisation's Real Setup (from sandbox-verified-access)

This is different from the dev demo above — this is production:

```
Engineer visits internal app at access.sandbox.wins-wp.com/some-app
  ↓
AWS Verified Access (zero trust gate)
  ↓ no session → redirect to Cognito
Cognito Hosted UI
  ↓ shows: [Cognito native] or [sgts-gitlab]
GitLab OIDC (sgts-gitlab)
  ↓ engineer authenticates with GitLab credentials
Cognito receives GitLab OIDC token
  ↓ creates/updates shadow user (sgts-gitlab_4162)
Cognito issues auth code → AVA exchanges for tokens
  ↓ Cedar policy evaluated:
  context.identity.email.endsWith("@mom.gov.sg") && device.compliant
  ↓ policy passes
Request proxied to internal app
  ↓ app receives X-Amzn-Oidc-Data header with verified identity
```

---

## Key Differences: Demo vs Production

| | Dev Demo (this repo) | Org Production |
|---|---|---|
| Frontend | Nuxt 3 on localhost | Internal app behind AVA |
| Auth gate | Nuxt middleware | AWS Verified Access |
| Policy engine | None (just check auth) | Cedar policies |
| Callback URL | localhost:3000/auth/callback | access.sandbox.wins-wp.com/oauth2/idpresponse |
| Token consumer | Nuxt app / Amplify | AVA |
| Device check | None | AWS or 3rd party agent |

---

## Cognito User Pool — JIT Provisioning Explained

When a user logs in via GitLab for the first time:
1. Cognito receives their OIDC token
2. Cognito checks: does a user with this `sub` (GitLab user ID) exist?
3. **No** → creates new user: `sgts-gitlab_<sub>`, email from token, status=External provider
4. **Yes** → updates their attributes from latest token

This is why all users in the pool have:
- Username: `sgts-gitlab_4162` (prefix + GitLab numeric ID)
- Email verified: No (Cognito didn't verify it, it trusted GitLab)
- Confirmation status: External provider (no Cognito password)

To add a new colleague: they just log in via GitLab — no manual Cognito action needed.
To restrict who can auto-provision: attach a Pre Sign-up Lambda trigger.

---

## AWS Verified Access — Zero Trust Mechanics

AVA is a managed zero trust proxy. It replaces VPN-based access.

Traditional VPN:
- Trust granted at network level
- Once on VPN, broad access to internal network
- No per-request verification

AVA (zero trust):
- Trust evaluated on every request
- Access to specific app only (not the whole network)
- Checks: identity (via Cognito/OIDC) + device posture (via agent)
- Cedar policy evaluated: fails → 403, app never sees request
- App receives signed `X-Amzn-Oidc-Data` header with verified claims

WebSocket note: AVA evaluates trust at the HTTP Upgrade handshake.
Once WebSocket is established, AVA keeps tunnel open — no per-frame re-evaluation.
