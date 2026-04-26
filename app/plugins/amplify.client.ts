// plugins/amplify.client.ts
// The `.client.ts` suffix tells Nuxt: run this only in the browser (never SSR)
// This is important because Amplify uses localStorage and window — browser-only APIs

import { Amplify } from 'aws-amplify'

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()

  // Amplify.configure() sets up the connection to your Cognito User Pool.
  // You call this ONCE at app startup — after this, any component can call
  // signIn(), signOut(), getCurrentUser() etc. from 'aws-amplify/auth'
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: config.public.cognitoUserPoolId,
        userPoolClientId: config.public.cognitoClientId,

        // loginWith.oauth configures the Hosted UI flow
        // This is what handles the "Login with GitLab" button —
        // it redirects to Cognito's managed login page which shows both options
        loginWith: {
          oauth: {
            domain: config.public.cognitoDomain.replace('https://', ''),
            scopes: ['openid', 'email', 'profile'],
            redirectSignIn: [`${config.public.appUrl}/auth/callback`],
            redirectSignOut: [`${config.public.appUrl}/`],

            // Authorization Code Grant — the secure flow we discussed
            // Never use 'implicit' (deprecated and insecure)
            responseType: 'code',
          },
        },
      },
    },
  })
})
