// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  devtools: { enabled: true },

  // Runtime config — public values are exposed to the browser
  // These get replaced by your actual .env values
  runtimeConfig: {
    public: {
      cognitoUserPoolId: process.env.NUXT_PUBLIC_COGNITO_USER_POOL_ID,
      cognitoClientId: process.env.NUXT_PUBLIC_COGNITO_CLIENT_ID,
      cognitoDomain: process.env.NUXT_PUBLIC_COGNITO_DOMAIN,
      cognitoRegion: process.env.NUXT_PUBLIC_COGNITO_REGION || 'ap-southeast-1',
      appUrl: process.env.NUXT_PUBLIC_APP_URL || 'http://localhost:3000'
    }
  },

  css: ['~/assets/css/main.css'],

  // Amplify uses browser APIs — must be client-side only
  ssr: false
});
