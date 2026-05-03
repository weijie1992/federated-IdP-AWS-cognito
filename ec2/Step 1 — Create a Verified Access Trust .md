Step 1 — Create a Verified Access Trust Provider

1. Go to VPC → Verified Access → Trust providers → Create
2. Name: cognito-trust-provider
3. Policy reference name: VerifiedAccessViaCognito (this is the name you use in Cedar policies)
4. Trust provider type: User trust provider
5. User trust provider type: OIDC
6. Issuer: https://cognito-idp.ap-southeast-1.amazonaws.com/<your-user-pool-id>
7. Authorization endpoint: https://<your-cognito-domain>/oauth2/authorize
8. Token endpoint: https://<your-cognito-domain>/oauth2/token
9. User info endpoint: https://<your-cognito-domain>/oauth2/userInfo
10. Client ID: your Cognito App Client ID
11. Client secret: your Cognito App Client secret
12. Scope: openid email profile
13. Create

Step 2 — Create a Verified Access Instance

1. Go to Verified Access → Instances → Create
2. Name: my-va-instance
3. Attach the trust provider you created in Step 1
4. Create

Step 3 — Create a Verified Access Group

1. Go to Verified Access → Groups → Create
2. Name: my-va-group
3. Verified Access instance: select the one from Step 2
4. Policy: This is the Cedar policy that controls who gets access:
   permit(principal, action, resource)
   when {
   context.VerifiedAccessViaCognito.iss == "https://cognito-idp.ap-southeast-1.amazonaws.com/<pool-id>"
   };
5. This allows anyone with a valid Cognito token. You can restrict by email:
   permit(principal, action, resource)
   when {
   context.VerifiedAccessViaCognito.email == "wei_jie@mom.gov.sg"
   };
6. Create

Step 4 — Create a Verified Access Endpoint

1. Go to Verified Access → Endpoints → Create
2. Name: my-app-endpoint
3. Verified Access group: select from Step 3
4. Endpoint type: Load balancer
5. Load balancer: select your internal ALB
6. Subnets: select subnets in your VPC
7. Security group: select appropriate SG
8. Application domain: e.g. myapp.example.com
9. Domain certificate: ACM certificate for that domain
10. Create — this gives you a Verified Access endpoint URL

Step 5 — Update Cognito Callback URL

1. Go back to your Cognito App Client
2. Add callback URL: https://myapp.example.com/oauth2/idpresponse
3. This is AVA's built-in callback path — you don't create this page

Step 6 — DNS

1. Create a CNAME record pointing myapp.example.com → the AVA endpoint URL

---

Important note: Your Cognito App Client needs generate_secret = true for AVA (unlike your SPA which
uses a public client with no secret). AVA acts as a confidential client since it runs server-side.

Want me to add this as a doc in your project, or are you planning to try this hands-on?
