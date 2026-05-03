# Cognito Setup Guide — From Zero to Running

Follow these steps in the AWS Console before running the Nuxt app.

---

## Step 1 — Create a User Pool

1. Go to **AWS Console → Cognito → User Pools → Create user pool**
2. Choose **"Single-page application (SPA)"** — Nuxt runs with `ssr: false` so it's a client-side SPA. This configures a public client (no secret) which is required for Amplify running in the browser.
3. **Authentication providers:**
   - ✅ Check **Cognito user pool** (for native username/password)
   - We'll add GitLab OIDC in Step 4
4. **Sign-in options:** check **Email**
5. **Self-registration:** leave enabled
6. **Required attributes:** select `email` from the dropdown
7. **Return URL:** `http://localhost:3000/auth/callback`
8. Click **Create user directory**

![Cognito create user pool](docs/images/Cognito-create-user-pool.webp)

---

## Step 2 — Note Your Cognito Domain

The quick setup flow auto-creates the domain. You just need to find and note it down.

1. Go to **Branding → Domain** in the left sidebar
2. Under **"Cognito domain"** copy the full URL
   - Format: `https://<prefix>.auth.ap-southeast-1.amazoncognito.com`
3. **Save this URL** — it goes into `NUXT_PUBLIC_COGNITO_DOMAIN`

> If no domain exists (manual setup path), click **"Edit"** next to Cognito domain and enter a prefix e.g. `my-demo-app`.

---

## Step 3 — Verify the App Client

The quick setup flow auto-creates the App Client. You just need to verify and update two things.

1. Go to **Applications → App clients** → click into your app client
2. Verify **Client secret** is empty (public client — no secret)
3. Click the **Login pages** tab → **Edit** and confirm/fix:
   - **Allowed callback URLs:** `http://localhost:3000/auth/callback`
   - **Allowed sign-out URLs:** `http://localhost:3000/` (add this if empty)
   - **OAuth grant types:** Authorization code grant
   - **OpenID Connect scopes:** `openid`, `email`, `profile` (remove `phone` if present)
4. Save

> ⚠️ The callback URL must match EXACTLY — including the trailing slash on the sign-out URL.

After creating, note down:

- **Client ID** → `NUXT_PUBLIC_COGNITO_CLIENT_ID`
- **User Pool ID** (from Overview tab) → `NUXT_PUBLIC_COGNITO_USER_POOL_ID`

---

## Step 4 — Add GitLab as OIDC Identity Provider

> Skip this step if you only want Cognito native login.
> You need an admin account on your GitLab instance to create an OAuth app.

### 4a — Create OAuth App in GitLab

1. Go to your GitLab instance → **Profile → Access → Applications → Add new application**
2. Fill in:
   - **Name:** `cognito-demo`
   - **Redirect URI:** your Cognito domain + `/oauth2/idpresponse`
     ```
     https://ap-southeast-106mrderdf.auth.ap-southeast-1.amazoncognito.com/oauth2/idpresponse
     ```

> **Why `/oauth2/idpresponse`?**
> This is a fixed built-in path on every Cognito domain — you don't configure it, it just exists.
> Cognito exposes several fixed OAuth endpoints:
> - `/oauth2/authorize` — starts a login (your app redirects here)
> - `/oauth2/token` — exchanges auth code for tokens
> - `/oauth2/idpresponse` — receives the callback **from external IdPs like GitLab**
>
> When Cognito redirects the user to GitLab, it tells GitLab to send the auth code back to this URL.
> GitLab redirects to `/oauth2/idpresponse?code=XXXX`, Cognito validates the code with GitLab,
> then continues the flow back to your app. You only need to know this URL to configure GitLab.

   - **Confidential:** leave checked
   - **Scopes:** ✅ openid, ✅ email, ✅ profile

3. Save — copy the **Application ID** and **Secret**

### 4b — Add IdP in Cognito

1. Go to **Authentication → Social and external providers** in the left sidebar
2. Click **"Add identity provider"**
3. Select **"OpenID Connect (OIDC)"**
4. Fill in:
   - **Provider name:** `sgts-gitlab` (this is the button label shown on the login page)
   - **Client ID:** paste your GitLab Application ID
   - **Client secret:** paste your GitLab Secret
   - **Authorized scopes:** `openid email profile` (space-separated)
   - **Attribute request method:** GET
   - **Setup method:** Auto fill through issuer URL
   - **Issuer URL:** `https://sgts.gitlab-dedicated.com` (Cognito auto-discovers the OIDC endpoints)
5. **Attribute mapping** — map Cognito attributes to GitLab OIDC claims:
   - `email` → `email`
   - Add another attribute: `name` → `name`

   > **Why is mapping needed?**
   > GitLab and Cognito are separate systems with different data models. When a user logs in via
   > GitLab, Cognito receives a GitLab ID token with claims like `email`, `name`, `sub`. The mapping
   > tells Cognito how to translate these into its own User Pool attributes.
   >
   > Without mapping, Cognito wouldn't know which GitLab field is the user's email — the user
   > record in Cognito would be missing attributes and your app's `idTokenClaims.email` would be empty.
   >
   > Note: `sub` (GitLab's unique numeric user ID) automatically maps to `username` — this is why
   > federated users get names like `sgts-gitlab_4162` (provider name + GitLab `sub` value).

6. Save

### 4c — Enable GitLab in your App Client

1. Go to **Applications → App clients** → click your app client
2. Click **Login pages** tab → **Edit**
3. Under **Identity providers** → check `sgts-gitlab`
4. Save

> **Why is this step needed?**
> Adding the GitLab IdP in Step 4b registers it at the User Pool level — but each App Client
> controls which identity providers its login page actually shows. If you skip this step, the
> "Sign in with sgts-gitlab" button simply won't appear on the Hosted UI, even though the IdP
> is fully configured. You must explicitly enable each IdP per App Client.

---

## Step 5 — Create a Test User (for native Cognito login)

Since this is a fresh pool with no users:

1. Go to **User management → Users → Create user**
2. **Invitation message:** Don't send (set password directly)
3. **Email:** your own email
4. **Temporary password:** set one (you'll change it on first login)
5. **Mark email as verified:** ✅ Yes

---

## Step 6 — Set Up Your .env

```bash
cp .env.example .env
```

Edit `.env`:

```env
NUXT_PUBLIC_COGNITO_USER_POOL_ID=ap-southeast-1_XXXXXXXXX
NUXT_PUBLIC_COGNITO_CLIENT_ID=<your app client id>
NUXT_PUBLIC_COGNITO_DOMAIN=https://my-demo-app.auth.ap-southeast-1.amazoncognito.com
NUXT_PUBLIC_COGNITO_REGION=ap-southeast-1
NUXT_PUBLIC_APP_URL=http://localhost:3000
```

---

## Step 7 — Run the App

```bash
npm install
npm run dev
```

Visit `http://localhost:3000`

Click **"Sign in with Cognito"** — you'll be redirected to Cognito's Hosted UI.
You'll see:

- A username/password form (for your native Cognito user)
- A "Sign in with sgts-gitlab" button (if you did Step 4)

After login → redirected to `/auth/callback` → then to `/dashboard`.

---

## What Each File Does (Quick Reference)

```
plugins/amplify.client.ts   — Connects your app to Cognito (runs once on startup)
composables/useAuth.ts      — Auth state (user, login, logout, checkAuth)
middleware/auth.ts           — Route guard (redirects if not logged in)
pages/index.vue              — Public home page
pages/auth/callback.vue      — Handles redirect back from Cognito
pages/dashboard.vue          — Protected page (requires auth middleware)
```

---

## Common Issues

| Problem                          | Fix                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| `redirect_mismatch` error        | Your callback URL in .env doesn't exactly match what's in Cognito App Client            |
| Stuck on callback page           | Check browser console — usually a CORS or wrong domain issue                            |
| "UserUnAuthenticated" on refresh | Normal if access token expired and no refresh token — just login again                  |
| GitLab button not showing        | Check that sgts-gitlab IdP is enabled in the App Client's Hosted UI settings            |
| `invalid_client` error           | You may have generated a client secret — delete the app client and recreate without one |
