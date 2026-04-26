# Zero Trust & Identity Concepts

Reference notes from the learning session. Use this to understand the "why"
behind the code decisions in this project.

---

## Zero Trust

**Core principle:** "Never trust, always verify"

Traditional security = castle and moat. Once inside the network, you're trusted.
Zero trust = trust is never assumed, even from inside the network.

**Four pillars:**
1. **Verify every request** — every access attempt is authenticated and authorised
2. **Least privilege** — users/services get minimum permissions needed
3. **Assume breach** — act as if attackers are already inside; limit blast radius
4. **Continuous validation** — trust re-evaluated constantly, not just at login

**In your EKS stack, zero trust shows up as:**
- mTLS between pods (service mesh) — each pod authenticates to others
- IRSA — IAM roles scoped per service account, not per node
- Security groups limiting pod-to-pod traffic
- AWS Verified Access replacing VPN for internal app access

---

## Identity Provider (IdP)

A system that **owns and verifies user identities**.
Apps delegate authentication to the IdP instead of handling passwords themselves.

**What it does:**
- Stores user identities
- Authenticates users (proves they are who they claim)
- Issues signed tokens (SAML assertions or OIDC/JWT tokens) that other apps trust

**In your organisation:**
- GitLab (`sgts-gitlab`) acts as OIDC IdP for Cognito
- Cognito acts as OIDC IdP for AWS Verified Access
- The chain: GitLab → Cognito → AVA

**GitLab as IdP — important nuance:**
- GitLab supports OIDC IdP ✅
- GitLab supports SAML only as Service Provider (SP), NOT as IdP ❌
- AWS IAM Identity Center only accepts SAML IdPs → can't use GitLab directly there

---

## OIDC (OpenID Connect)

OAuth 2.0 handles **authorisation** ("can this app access my data?")
OIDC adds **authentication** ("who is this person?") on top of OAuth 2.0.

OIDC adds one key thing: the **ID Token** (a JWT containing identity claims).

```
OAuth 2.0 alone  →  Access Token only  →  "you're allowed to do X"
OIDC on top      →  Access Token + ID Token  →  "you're allowed AND you are Wei Jie"
```

**ID Token structure (decoded JWT):**
```json
{
  "sub": "4162",           ← unique user identifier (never changes)
  "email": "wei_jie@mom.gov.sg",
  "name": "Wei Jie Phua",
  "iss": "https://gitlab.com",   ← who issued this token
  "aud": "client-id-123",        ← who this token is for
  "exp": 1234567890,             ← expiry timestamp
  "iat": 1234567000              ← issued at timestamp
}
```

**OIDC Scopes** — what info you request about the user:
| Scope | Claims you get |
|---|---|
| `openid` | `sub` only (mandatory for OIDC) |
| `email` | `email`, `email_verified` |
| `profile` | `name`, `username`, `picture`, `locale` |

---

## OAuth 2.0 Grant Types

Different flows for different situations. Your Nuxt app uses Authorization Code Grant.

### Authorization Code Grant ✅ (used in this project)
**For:** Web apps with a backend, SPAs
```
Browser → Auth server → returns short-lived CODE (in URL)
Backend exchanges code for tokens (server-to-server, tokens never in browser URL)
```
Most secure. Tokens never exposed in browser history or referrer headers.

### Implicit Grant ❌ (deprecated)
Tokens returned directly in URL fragment. Insecure. Don't use.

### Client Credentials Grant
**For:** Machine-to-machine (no human user)
```
Service A → Auth server (client ID + secret) → access token → calls Service B
```
Used for EKS service-to-service calls where no human is involved.

### Device Code Grant
**For:** Devices with no browser (CLI tools, Smart TVs)
```
Device shows code → user goes to browser → enters code → device polls until approved
```
This is how `aws-vault login` / `aws sso login` works.

### Refresh Token Grant
**For:** Silently getting new access tokens after expiry
```
App sends refresh token → gets new access token (no re-login)
```
Amplify does this automatically. Your 30-day refresh token means engineers
stay logged in without re-entering credentials for 30 days.

---

## MFA Strength Levels

| Method | Strength | Vulnerability |
|---|---|---|
| SMS OTP | Weak | SIM swap, SS7 attacks |
| TOTP (Google Authenticator) | Medium | Phishable via AiTM proxy |
| Push notification (Duo, Okta Verify) | Medium | MFA fatigue attacks |
| Hardware key (YubiKey, FIDO2) | Strong | Phish-resistant, origin-bound |
| Passkeys | Strong | FIDO2, device-bound |

**Why FIDO2/WebAuthn is phish-resistant:**
The key is cryptographically bound to the actual domain.
A fake login page gets nothing useful — the key refuses to sign for a different origin.

---

## Cognito Concepts

### User Pool vs Identity Pool
- **User Pool** — handles authentication (who you are). Issues JWTs.
- **Identity Pool** — handles AWS resource authorisation (what you can do in AWS). Issues temporary AWS credentials via STS.
- This project uses a **User Pool only**.

### App Client
A registered application allowed to use the User Pool.
Each app client has its own client ID, allowed callback URLs, and allowed scopes.
Your `sandbox-verified-access` app client has AVA's callback URLs registered.

### Hosted UI
Cognito's managed login page. Shows:
- Native username/password form
- Buttons for each federated IdP configured (e.g. "Login with sgts-gitlab")
Configured per-domain in the User Pool.

### JIT Provisioning (Just-In-Time)
Auto-creates a Cognito user record on first federated login.
The user authenticates via GitLab → Cognito creates `sgts-gitlab_4162` automatically.
No manual user creation needed for GitLab-federated users.

---

## AWS Verified Access vs Cognito — Different Purposes

| | Cognito | IAM Identity Center |
|---|---|---|
| Primary use | App-level auth (your users logging into your product) | AWS console/CLI access for engineers |
| Who uses it | End users of your application | Developers, ops accessing AWS itself |
| Issues tokens for | Your app's API calls | AWS service API calls |
| Federates with | GitLab, Google, Facebook, any OIDC | Okta, Azure AD, any SAML/OIDC |

**`aws-vault login <profile>` flow:**
1. `aws-vault` reads `~/.aws/config` for SSO settings
2. Uses Device Code Grant with IAM Identity Center
3. Opens browser → you authenticate via your org's IdP (Okta/Azure AD)
4. IAM Identity Center issues temporary STS credentials
5. `aws-vault` stores them in macOS Keychain (not plaintext on disk)
6. For `login` command: constructs a federation URL → opens AWS console

**Why aws-vault over plain AWS CLI:**
- Credentials stored in Keychain, not `~/.aws/credentials`
- Credentials are short-lived (STS temporary)
- `aws-vault exec profile -- command` injects creds only for that subprocess
- Different profiles can't bleed into each other

---

## Session Continuity in Nuxt

The auth state lives in `useState('auth:user')` — a Nuxt reactive singleton.

On page refresh (F5):
1. Vue re-mounts, `app.vue` calls `checkAuth()`
2. `checkAuth()` calls `getCurrentUser()` from Amplify
3. Amplify reads tokens from `localStorage`
4. If tokens valid → user state restored, no re-login
5. If access token expired but refresh token valid → Amplify silently refreshes
6. If refresh token expired (>30 days) → `getCurrentUser()` throws → user state = null → redirect to login

This is why the user experience feels seamless — the 30-day refresh token window
means engineers only need to re-authenticate monthly.
