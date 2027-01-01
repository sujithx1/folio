import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { db } from "../db/client";
import { account, session, user, verification } from "../db/schema";
import { env } from "../env";
import { actionEmail, sendMail } from "../lib/mail";
import { APP_ORIGINS, openOrigins } from "../lib/origins";

const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  appName: "Folio",
  // The full public auth address. Better Auth ignores basePath when the URL has a path of its own
  // (API_URL under a sub-path such as https://example.com/folio), so the path is spelled out here.
  baseURL: `${env.API_URL.replace(/\/+$/, "")}/api/auth`,
  secret: env.BETTER_AUTH_SECRET,
  // The frontend, plus the mobile app's fixed origins (see lib/origins.ts).
  trustedOrigins: openOrigins ? [] : [env.WEB_URL, ...APP_ORIGINS],
  // Open origins (no WEB_URL): accept requests from any site and don't check redirect links.
  ...(openOrigins ? { advanced: { disableCSRFCheck: true, disableOriginCheck: true } } : {}),
  database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Without an email server there is no way to verify, so only require it when SMTP is set up.
    requireEmailVerification: Boolean(env.SMTP_URL),
    sendResetPassword: async ({ user, url }) => {
      await sendMail({
        to: user.email,
        subject: "Reset your Folio password",
        ...actionEmail({
          heading: "Reset your password",
          body: "Someone asked to reset the password for your Folio account. If it wasn't you, ignore this email.",
          action: "Reset password",
          url,
        }),
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendMail({
        to: user.email,
        subject: "Verify your email for Folio",
        ...actionEmail({
          heading: "Welcome to Folio",
          body: "Confirm your email address to finish setting up your account.",
          action: "Verify email",
          url,
        }),
      });
    },
  },
  // Token login: sign-in also returns the session as a token (set-auth-token header) that the app keeps
  // and sends back as "Authorization: Bearer ...". Unlike a cookie, browsers send it to an API on another
  // site too (e.g. the app on *.pages.dev). Cookies keep working as before.
  plugins: [bearer()],
  socialProviders: googleEnabled
    ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
    : {},
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },
  rateLimit: {
    enabled: env.NODE_ENV !== "test",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
    },
  },
});

export const authFeatures = { google: googleEnabled, emailVerificationRequired: Boolean(env.SMTP_URL) };
