# AWS Verified Access Setup Guide — Console Walkthrough

This guide walks through setting up AWS Verified Access (AVA) with Cognito and GitLab OIDC
to protect an EC2 instance. Follow these steps in order — each step depends on the previous one.

---

## Architecture Overview

```
User browser
  → https://access.your-domain.com
  → AWS Verified Access (zero trust reverse proxy)
     → Checks: does the user have a valid session?
        NO  → Redirect to Cognito Hosted UI
        YES → Evaluate Cedar policy
           PASS → Proxy request to EC2 (port 80)
           FAIL → 403 Unauthorized
```

### Component Map

```
┌─────────────────────────────────────────────────────────────┐
│                                                             │
│  ┌──────────────┐     ┌──────────────────────────────────┐  │
│  │ ACM          │     │ Route 53                         │  │
│  │ Certificate  │     │ CNAME: access.example.com        │  │
│  │ (TLS)        │     │   → AVA endpoint domain          │  │
│  └──────┬───────┘     └──────────────┬───────────────────┘  │
│         │                            │                      │
│  ┌──────▼────────────────────────────▼───────────────────┐  │
│  │            Verified Access Endpoint                   │  │
│  │  - Application domain: access.example.com             │  │
│  │  - Target: EC2 ENI (port 80)                          │  │
│  │  - Security group: verified-access-endpoint-sg        │  │
│  └──────────────────────┬────────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────▼────────────────────────────────┐  │
│  │            Verified Access Group                      │  │
│  │  - Cedar policy: who is allowed?                      │  │
│  └──────────────────────┬────────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────▼────────────────────────────────┐  │
│  │            Verified Access Instance                   │  │
│  │  - Attaches trust provider(s)                         │  │
│  └──────────────────────┬────────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────▼────────────────────────────────┐  │
│  │            Verified Access Trust Provider              │  │
│  │  - Type: OIDC (Cognito)                               │  │
│  │  - Policy reference name: VerifiedAccessViaCognito    │  │
│  │  - Points to Cognito OIDC endpoints                   │  │
│  └──────────────────────┬────────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────▼────────────────────────────────┐  │
│  │            Cognito User Pool                          │  │
│  │  - App Client (confidential, with secret)             │  │
│  │  - Hosted UI domain                                   │  │
│  │  - Identity providers: Cognito native + sgts-gitlab   │  │
│  └──────────────────────┬────────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────▼────────────────────────────────┐  │
│  │            GitLab OIDC                                │  │
│  │  - OAuth app with redirect to Cognito /idpresponse    │  │
│  └───────────────────────────────────────────────────────┘  │
│                                                             │
│  ┌───────────────────────────────────────────────────────┐  │
│  │            EC2 Instance (nginx)                       │  │
│  │  - Security group: nginx-sg                           │  │
│  │  - Port 80                                            │  │
│  └───────────────────────────────────────────────────────┘  │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### How the components connect

| Component | Role | Depends on |
|---|---|---|
| **Cognito User Pool** | Authentication broker — handles login, issues tokens | GitLab OAuth app (for federated login) |
| **Trust Provider** | Tells AVA how to verify user identity via OIDC | Cognito User Pool + App Client |
| **VA Instance** | Container that holds trust provider(s) | Trust Provider |
| **VA Group** | Applies Cedar policy to decide who gets access | VA Instance |
| **VA Endpoint** | The actual proxy — maps a domain to a backend target | VA Group + ACM cert + EC2 ENI |
| **ACM Certificate** | TLS for the public domain (AVA always serves HTTPS) | Route 53 hosted zone (for DNS validation) |
| **Route 53 CNAME** | Points your domain to the AVA endpoint | VA Endpoint domain |

### Key difference from your Nuxt demo

| | Nuxt demo (localhost) | Verified Access |
|---|---|---|
| OAuth client | Amplify in browser (public, no secret) | AVA (confidential, with secret) |
| Callback URL | `localhost:3000/auth/callback` | `access.example.com/oauth2/idpresponse` |
| Who handles auth? | Your app code (useAuth.ts) | AVA — app never sees the OAuth flow |
| Policy engine | None (just check if logged in) | Cedar policies |
| App receives | Tokens in localStorage | Proxied request with `X-Amzn-Oidc-Data` header |

---

## Prerequisites

- An AWS account with permissions for Cognito, VPC, EC2, ACM, Route 53, Verified Access
- A registered domain with a Route 53 hosted zone
- A GitLab account (for OIDC federation)
- **Important:** Verify your domain's Route 53 hosted zone NS records match the registered domain's nameservers (check Registered domains → Name servers vs Hosted zone → NS record)

---

## Step 1 — Deploy an EC2 Instance (the backend to protect)

This is the app that AVA will sit in front of.

1. Go to **EC2 → Launch instance**
2. **Name:** `nginx-demo`
3. **AMI:** Amazon Linux 2023
4. **Instance type:** `t3.micro`
5. **VPC/Subnet:** choose a subnet in your VPC (note which VPC — you'll need the same one for AVA)
6. **Public IP:** enable (for initial testing via curl)
7. **Security group:** create `nginx-sg`
   - Inbound: HTTP (80) from your IP (for direct testing)
   - Outbound: all traffic
8. **User data:**
   ```bash
   #!/bin/bash
   dnf install -y nginx
   systemctl enable nginx
   systemctl start nginx
   echo '<h1>Hello from EC2 behind Verified Access!</h1>' > /usr/share/nginx/html/index.html
   ```
9. Launch and verify: `curl http://<public-ip>` should return the HTML

---

## Step 2 — Create a Cognito User Pool

1. Go to **Cognito → Create user pool**
2. **Application type:** Single-page application (SPA) — even though AVA is server-side, this gives the right defaults. You'll adjust the App Client later.
3. **Name:** `my-va-pool`
4. **Sign-in identifiers:** Email
5. **Self-registration:** enabled
6. **Required attributes:** email
7. **Return URL:** leave blank for now (you'll set it after creating the domain)
8. Create

### Note the following values:
- **User Pool ID** (e.g. `ap-southeast-1_XXXXXXXXX`) — from the Overview tab
- **Cognito domain** — from App integration → Domain (e.g. `https://my-va-pool.auth.ap-southeast-1.amazoncognito.com`)

---

## Step 3 — Create a Confidential App Client

AVA needs a client secret (unlike your SPA which uses a public client).

1. Go to **User Pool → App clients → Create app client**
2. **Application type:** Traditional web application
3. **Name:** `verified-access-client`
4. **Generate secret:** ON (this is required for AVA)
5. **Return URL:** enter a placeholder for now: `https://placeholder.example.com/oauth2/idpresponse`
   - You'll update this to the real domain after creating the AVA endpoint
6. Create

### After creating, configure the Login pages:

1. Click into the new App Client → **Login pages** tab → **Edit**
2. **OAuth grant types:** Authorization code grant
3. **OpenID Connect scopes:** `openid`, `email`, `profile` (remove `phone` if present)
4. **Identity providers:** Cognito user pool directory (add sgts-gitlab after Step 4)
5. Save

### Note these values:
- **Client ID** — from the App Client page
- **Client secret** — click "Show client secret"

---

## Step 4 — Add GitLab as OIDC Identity Provider

### 4a — Create OAuth App in GitLab

1. Go to GitLab → **Profile → Access → Applications → Add new application**
2. **Name:** `verified-access-cognito`
3. **Redirect URI:** `https://<your-cognito-domain>/oauth2/idpresponse`
   - Example: `https://my-va-pool.auth.ap-southeast-1.amazoncognito.com/oauth2/idpresponse`
4. **Confidential:** checked
5. **Scopes:** check `openid`, `email`, `profile`
6. Save — copy the **Application ID** and **Secret**

### 4b — Add IdP in Cognito

1. Go to **User Pool → Sign-in experience → Add identity provider → OpenID Connect**
2. **Provider name:** `sgts-gitlab`
3. **Client ID:** paste GitLab Application ID
4. **Client secret:** paste GitLab Secret
5. **Authorized scopes:** `openid email profile`
6. **Setup method:** Auto fill through issuer URL
7. **Issuer URL:** `https://sgts.gitlab-dedicated.com` (or your GitLab instance URL)
8. **Attribute mapping:**
   - email → `email`
   - name → `name`
9. Save

### 4c — Enable GitLab in your App Client

1. Go to **App Client (verified-access-client) → Login pages → Edit**
2. Under **Identity providers** → check `sgts-gitlab`
3. Save

---

## Step 5 — Create an ACM Certificate

AVA always serves HTTPS. You need a TLS certificate for your domain.

1. Go to **ACM (Certificate Manager) → Request certificate**
2. **Type:** Public
3. **Domain name:** `access.your-domain.com` (e.g. `access.route-53-test.link`)
4. **Validation method:** DNS validation
5. Click **Request**
6. On the certificate details page, click **"Create records in Route 53"**
7. Wait for status to change from "Pending validation" to **"Issued"** (2-15 minutes)

### Troubleshooting certificate validation:
- If it stays "Pending" for more than 15 minutes, verify your Route 53 hosted zone NS records match the registered domain's nameservers
- Go to **Route 53 → Registered domains → your domain** and compare "Name servers" with the NS record in your hosted zone
- If they differ, update the registered domain's nameservers to match the hosted zone

---

## Step 6 — Create Security Groups

You need two security groups in the **same VPC as your EC2**:

### 6a — Security group for the AVA endpoint

1. Go to **VPC → Security Groups → Create**
2. **Name:** `verified-access-endpoint-sg`
3. **VPC:** same VPC as your EC2
4. **Inbound rules:** HTTPS (443) from `0.0.0.0/0` — users access AVA over HTTPS
5. **Outbound rules:** HTTP (80) to `nginx-sg` — AVA proxies to EC2 on port 80

### 6b — Update the EC2 security group

1. Go to `nginx-sg` → **Edit inbound rules**
2. Add rule: HTTP (80) from source `verified-access-endpoint-sg`
3. Save

**Traffic flow:**
```
User (HTTPS:443) → AVA endpoint (verified-access-endpoint-sg) → EC2 (nginx-sg, HTTP:80)
```

---

## Step 7 — Create a Verified Access Trust Provider

This tells AVA how to authenticate users via Cognito.

1. Go to **VPC → Verified Access → Trust providers → Create**
2. **Name:** `cognito-trust-provider`
3. **Policy reference name:** `VerifiedAccessViaCognito`
   - This is the name you use in Cedar policies to reference user claims
   - e.g. `context.VerifiedAccessViaCognito.email`
   - Can be any name you choose — just be consistent
4. **Trust provider type:** User trust provider
5. **User trust provider type:** OIDC
6. **OIDC Configuration:**
   - **Issuer:** `https://cognito-idp.<region>.amazonaws.com/<user-pool-id>`
   - **Authorization endpoint:** `https://<cognito-domain>/oauth2/authorize`
   - **Token endpoint:** `https://<cognito-domain>/oauth2/token`
   - **User info endpoint:** `https://<cognito-domain>/oauth2/userInfo`
   - **Client ID:** from your `verified-access-client` App Client
   - **Client secret:** from your `verified-access-client` App Client
   - **Scope:** `openid email profile`
7. Create

---

## Step 8 — Create a Verified Access Instance

The instance is a container that holds one or more trust providers.

1. Go to **Verified Access → Instances → Create**
2. **Name:** `my-va-instance`
3. **Attach trust provider:** select `cognito-trust-provider`
4. Create

---

## Step 9 — Create a Verified Access Group

The group applies a Cedar policy to decide who gets access.

1. Go to **Verified Access → Groups → Create**
2. **Name:** `my-va-group`
3. **Verified Access instance:** select `my-va-instance`
4. **Policy enabled:** Yes
5. **Policy document:**
   ```cedar
   permit(principal, action, resource)
   when {
       true
   };
   ```
   This permits all authenticated users. You can tighten it later (see Cedar Policy Examples below).
6. Create

---

## Step 10 — Create a Verified Access Endpoint

The endpoint maps your domain to the backend EC2 and is the actual proxy.

1. Go to **Verified Access → Endpoints → Create**
2. **Verified Access group:** select `my-va-group`
3. **Endpoint details:**
   - **Protocol:** HTTP
   - **Attachment type:** VPC
   - **VPC:** same VPC as your EC2 (**must match exactly**)
   - **Endpoint type:** Network interface
   - **Port:** 80
   - **Network interface:** select your EC2 instance's ENI
   - **Security groups:** select `verified-access-endpoint-sg`
   - **Endpoint domain prefix:** a short identifier (e.g. `my-app`)
4. **Application details:**
   - **Application domain:** `access.your-domain.com`
   - **Domain certificate ARN:** select the ACM certificate from Step 5
5. Create
6. Wait for status to change from **Pending** to **Active** (5-15 minutes)

### After the endpoint is active:

Note the **Endpoint domain** — it looks like:
```
my-app.edge-xxxxx.vai-xxxxx.prod.verified-access.ap-southeast-1.amazonaws.com
```

---

## Step 11 — Create DNS Record

Point your domain to the AVA endpoint.

1. Go to **Route 53 → Hosted zones → your domain → Create record**
2. **Record name:** `access`
3. **Record type:** CNAME
4. **Value:** paste the AVA endpoint domain from Step 10
5. Create

---

## Step 12 — Update Cognito Callback URL

Now that you have the real domain, update the App Client.

1. Go to **Cognito → App Client (verified-access-client) → Login pages → Edit**
2. **Allowed callback URLs:** `https://access.your-domain.com/oauth2/idpresponse`
3. **Allowed sign-out URLs:** `https://access.your-domain.com/`
4. Save

---

## Step 13 — Test

1. Open an **incognito window**
2. Visit `https://access.your-domain.com`
3. You should see the **Cognito Hosted UI** with:
   - Username/password form
   - "Sign in with sgts-gitlab" button
4. Sign in
5. You should see the nginx page: **"Hello from EC2 behind Verified Access!"**

---

## Cedar Policy Examples

The Cedar policy on the Verified Access Group controls who gets through after authentication.
The policy reference name (e.g. `VerifiedAccessViaCognito`) gives you access to the user's OIDC claims.

### Permit all authenticated users
```cedar
permit(principal, action, resource)
when {
    true
};
```

### Permit only users from a specific Cognito pool
```cedar
permit(principal, action, resource)
when {
    context.VerifiedAccessViaCognito.iss == "https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_XXXXXXXXX"
};
```

### Permit only specific email addresses
```cedar
permit(principal, action, resource)
when {
    context.VerifiedAccessViaCognito.email == "wei_jie@mom.gov.sg"
};
```

### Permit a list of email addresses
```cedar
permit(principal, action, resource)
when {
    ["wei_jie@mom.gov.sg", "colleague@mom.gov.sg"].contains(context.VerifiedAccessViaCognito.email)
};
```

---

## Troubleshooting

| Problem | Cause | Fix |
|---|---|---|
| `redirect_mismatch` | Callback URL in Cognito App Client doesn't match what AVA sends | Update App Client callback URL to `https://your-domain/oauth2/idpresponse` |
| `invalid_scope` | Scopes in App Client don't match what Trust Provider requests | Ensure App Client has `openid`, `email`, `profile` (not `phone`) |
| `unknown client` from GitLab | GitLab OAuth app has wrong client ID or redirect URI | Check Cognito sgts-gitlab IdP has correct GitLab Application ID and the GitLab app redirect URI points to Cognito domain `/oauth2/idpresponse` |
| 403 Unauthorized after login | Cedar policy denying access | Try `permit(principal,action,resource) when { true };` to test. Check policy reference name matches trust provider exactly (case-sensitive) |
| 403 — policy is correct | AVA can't reach EC2 | Verify: (1) EC2 and endpoint are in same VPC, (2) nginx-sg allows port 80 from verified-access-endpoint-sg, (3) EC2 nginx is actually running |
| Endpoint stuck on Pending | Normal provisioning | Wait 5-15 minutes |
| ACM cert stuck on Pending validation | DNS validation record not resolving | Check Route 53 hosted zone NS records match registered domain nameservers |

---

## Teardown (in reverse order)

1. **Verified Access endpoint** → Delete (wait for deletion to complete)
2. **Verified Access group** → Delete
3. **Verified Access instance** → Detach trust provider, then delete
4. **Verified Access trust provider** → Delete
5. **Route 53 CNAME record** (`access.your-domain.com`) → Delete
6. **ACM certificate** → Delete
7. **Security groups** → Delete `verified-access-endpoint-sg`, remove the AVA rule from `nginx-sg`
8. **EC2 instance** → Terminate
9. **Cognito** → Delete App Client (`verified-access-client`), remove sgts-gitlab IdP, or delete User Pool
10. **GitLab** → Delete the OAuth application

---

## What Your App Receives

After AVA authenticates and authorizes the user, it proxies the request to your EC2.
Your app receives the original request **plus** a signed JWT header:

```
X-Amzn-Oidc-Data: <signed JWT>
```

This header contains the verified user claims. Your backend can decode it to know who the user is
without implementing any OAuth logic. AVA handles all of that.

This is the key difference from the Nuxt demo: your app doesn't need auth code at all.
AVA is the auth gate — your app just reads the header.
