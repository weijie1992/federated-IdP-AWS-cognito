# Cognito Setup Guide — From Zero to Running

Follow these steps in the AWS Console before running the Nuxt app.

---

## Step 1 — Create a User Pool

1. Go to **AWS Console → Cognito → User Pools → Create user pool**
2. Choose **"Traditional web application"** (this gives you Hosted UI support)
3. **Authentication providers:**
   - ✅ Check **Cognito user pool** (for native username/password)
   - We'll add GitLab OIDC in Step 4
4. **Sign-in options:** check **Email**
5. **Password policy:** keep defaults (or relax for dev)
6. **MFA:** Optional (skip for now)
7. **User account recovery:** keep defaults
8. **Required attributes:** just `email` is enough
9. **Email provider:** "Send email with Cognito" (free tier, no SES setup needed)
10. **User pool name:** e.g. `my-demo-pool`

---

## Step 2 — Configure the Hosted UI Domain

The Hosted UI is Cognito's managed login page — this is what shows the
"username/password" form AND the "Login with GitLab" button.

1. In your new User Pool → **App integration → Domain**
2. Click **"Create Cognito domain"**
3. Enter a prefix: e.g. `my-demo-app`
4. Your domain becomes: `https://my-demo-app.auth.ap-southeast-1.amazoncognito.com`
5. **Save this URL** — it goes into `NUXT_PUBLIC_COGNITO_DOMAIN`

---

## Step 3 — Create an App Client

1. Go to **App integration → App clients → Create app client**
2. **App client name:** `nuxt-demo-client`
3. **App type:** Public client (no client secret — our Nuxt app runs in the browser)
4. **Authentication flows:** keep `ALLOW_USER_SRP_AUTH`, `ALLOW_REFRESH_TOKEN_AUTH`
5. **Hosted UI settings:**
   - **Allowed callback URLs:** `http://localhost:3000/auth/callback`
   - **Allowed sign-out URLs:** `http://localhost:3000/`
   - **Identity providers:** Cognito User Pool (add GitLab in Step 4)
   - **OAuth grant types:** ✅ Authorization code grant
   - **OpenID Connect scopes:** ✅ openid, ✅ email, ✅ profile
6. Click **Create**

> ⚠️  localhost callback is allowed! Cognito does support it for dev.
> Just make sure the URL matches EXACTLY — including trailing slash.

After creating, note down:
- **Client ID** → `NUXT_PUBLIC_COGNITO_CLIENT_ID`
- **User Pool ID** (from Overview tab) → `NUXT_PUBLIC_COGNITO_USER_POOL_ID`

---

## Step 4 — Add GitLab as OIDC Identity Provider

> Skip this step if you only want Cognito native login.
> You need an admin account on your GitLab instance to create an OAuth app.

### 4a — Create OAuth App in GitLab

1. Go to your GitLab instance → **Profile → Applications → Add new application**
2. Fill in:
   - **Name:** `cognito-demo`
   - **Redirect URI:**
     ```
     https://your-prefix.auth.ap-southeast-1.amazoncognito.com/oauth2/idpresponse
     ```
     (This is the Cognito domain + `/oauth2/idpresponse` — NOT your localhost)
   - **Scopes:** ✅ openid, ✅ email, ✅ profile
3. Save — copy the **Application ID** and **Secret**

### 4b — Add IdP in Cognito

1. Go to your User Pool → **Sign-in experience → Federated identity provider sign-in**
2. Click **"Add identity provider" → OpenID Connect**
3. Fill in:
   - **Provider name:** `sgts-gitlab` (must match exactly what you want displayed)
   - **Client ID:** paste your GitLab Application ID
   - **Client secret:** paste your GitLab Secret
   - **Authorized scopes:** `openid email profile`
   - **Issuer URL:** `https://your-gitlab-instance.com`
     (Cognito will auto-discover `/.well-known/openid-configuration`)
4. **Attribute mapping:**
   | Cognito attribute | OIDC claim |
   |---|---|
   | email | email |
   | username | sub |
   | name | name |
5. Save

### 4c — Enable GitLab in your App Client

1. Go to your App Client → **Hosted UI → Edit**
2. Under **Identity providers** → check `sgts-gitlab`
3. Save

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

| Problem | Fix |
|---|---|
| `redirect_mismatch` error | Your callback URL in .env doesn't exactly match what's in Cognito App Client |
| Stuck on callback page | Check browser console — usually a CORS or wrong domain issue |
| "UserUnAuthenticated" on refresh | Normal if access token expired and no refresh token — just login again |
| GitLab button not showing | Check that sgts-gitlab IdP is enabled in the App Client's Hosted UI settings |
| `invalid_client` error | You may have generated a client secret — delete the app client and recreate without one |
