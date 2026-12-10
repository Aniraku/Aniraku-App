/** HTTPS App Link target — verified Android App Links cannot be hijacked by
 *  another installed app the way the legacy `aniraku://auth` scheme can. */
export const ANIRAKU_AUTH_REDIRECT_URL = "https://aniraku.tech/auth";

export function signUpVerificationNotice(email: string) {
  const destination = email.trim() || "your email address";
  return `We sent a confirmation email to ${destination}. Open it and select “Confirm email address” to finish setting up your account. It usually arrives within a minute. If it is not there, check Spam/Junk and the Promotions or Updates tabs, then use “Send another email” below. Newer links replace older ones, and links expire after 24 hours.`;
}

export function verificationResentNotice(email: string) {
  const destination = email.trim() || "your email address";
  return `We sent another confirmation email to ${destination}. Use the newest email — older confirmation links stop working. Still nothing? Check Spam/Junk and confirm the address above has no typo.`;
}

export function readCallbackValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
