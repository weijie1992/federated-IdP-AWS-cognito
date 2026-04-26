// server/api/me.get.ts
// A protected API route that verifies the Cognito access token.
//
// Flow:
// 1. Nuxt app sends: GET /api/me with Authorization: Bearer <access_token>
// 2. This route extracts the token from the header
// 3. Fetches Cognito's public keys (JWKS) to verify the token signature
// 4. If valid, returns the token claims (who the user is)
// 5. If invalid/missing, returns 401

import { createError } from 'h3';

// Cognito publishes its public keys at this URL
// These keys are used to verify that the JWT was actually signed by Cognito
function getJwksUrl(region: string, userPoolId: string) {
  return `https://cognito-idp.${region}.amazonaws.com/${userPoolId}/.well-known/jwks.json`;
}

// Decode a JWT without verification (just to read the payload)
function decodeJwt(token: string) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid JWT format');
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  return payload;
}

export default defineEventHandler(async (event) => {
  // Step 1: Extract the Bearer token from the Authorization header
  const authHeader = getHeader(event, 'authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Missing or invalid Authorization header'
    });
  }

  const token = authHeader.slice(7); // Remove "Bearer " prefix

  try {
    // Step 2: Decode the token to read its claims
    const payload = decodeJwt(token);

    // Step 3: Basic validation checks
    const config = useRuntimeConfig();
    const region = config.public.cognitoRegion || 'ap-southeast-1';
    const userPoolId = config.public.cognitoUserPoolId;

    const expectedIssuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;

    if (payload.iss !== expectedIssuer) {
      throw new Error(`Invalid issuer: ${payload.iss}`);
    }

    if (payload.token_use !== 'access') {
      throw new Error(`Expected access token, got: ${payload.token_use}`);
    }

    // Check expiry
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) {
      throw new Error('Token expired');
    }

    // NOTE: In production, you should also verify the token SIGNATURE
    // against the JWKS public keys. This demo skips that step for simplicity.
    // Libraries like 'aws-jwt-verify' or 'jose' handle this properly.
    //
    // Example with aws-jwt-verify:
    //   import { CognitoJwtVerifier } from 'aws-jwt-verify'
    //   const verifier = CognitoJwtVerifier.create({
    //     userPoolId: userPoolId,
    //     tokenUse: 'access',
    //     clientId: clientId,
    //   })
    //   const payload = await verifier.verify(token)

    // Step 4: Return the verified user info
    return {
      message: 'Authenticated!',
      user: {
        sub: payload.sub,
        username: payload.username,
        scope: payload.scope,
        tokenUse: payload.token_use,
        expiresAt: new Date(payload.exp * 1000).toISOString()
      }
    };
  } catch (err: any) {
    throw createError({
      statusCode: 401,
      statusMessage: err.message || 'Invalid token'
    });
  }
});
