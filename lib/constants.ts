export const SESSION_COOKIE = "flowstate_session";
export const APP_NAME = "Flowstate";

/** The seeded sign-in's details on the login page, in development and on previews only. Online, each admin opens a demo of their own (D84). */
export const DEMO_MODE =
  process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview";
/** The seeded sign-in's password is in this public repository, so it opens nothing in production. */
export const sharedDemoRefused = (email: string) =>
  process.env.VERCEL_ENV === "production" &&
  email.toLowerCase().endsWith("@flowstate.demo");

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
