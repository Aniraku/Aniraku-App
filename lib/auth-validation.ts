/**
 * Client-side email sanity checks used before any network send (intake R6):
 * format validation and a domain-typo suggestion. No server probes — the
 * only "does this account exist" signal remains the sign-up response itself.
 */

const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** Common consumer domains for the typo check — closest match wins. */
const KNOWN_DOMAINS = [
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.co.uk",
  "live.com", "yahoo.com", "ymail.com", "icloud.com", "me.com", "proton.me",
  "protonmail.com", "aol.com", "zoho.com", "gmx.com", "mail.com", "fastmail.com",
];

export function validateEmail(email: string): string | null {
  const value = String(email ?? "").trim();
  if (!value) return "Enter your email address.";
  if (value.length > 254) return "That email address is too long.";
  if (/\s/.test(value)) return "Email addresses cannot contain spaces.";
  if (value.includes("..")) return "Email addresses cannot have consecutive dots.";
  if (!EMAIL_PATTERN.test(value)) return "That email address doesn't look valid. Check it and try again.";
  return null;
}

function editDistance(left: string, right: string): number {
  const rows = Array.from({ length: left.length + 1 }, (_, index) => [index, ...new Array<number>(right.length).fill(0)]);
  for (let column = 0; column <= right.length; column += 1) rows[0][column] = column;
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      const substitution = rows[row - 1][column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1);
      rows[row][column] = Math.min(rows[row - 1][column] + 1, rows[row][column - 1] + 1, substitution);
    }
  }
  return rows[left.length][right.length];
}

/**
 * Typo suggestion for the email domain, or null. One or two edits against a
 * known domain; a transposition counts as two Levenshtein edits, which is
 * still within the threshold for the usual fat-finger domains.
 */
export function emailTypoSuggestion(email: string): string | null {
  const value = String(email ?? "").trim();
  const at = value.lastIndexOf("@");
  if (at < 1) return null;
  const domain = value.slice(at + 1).toLowerCase();
  if (!domain || KNOWN_DOMAINS.includes(domain)) return null;
  const candidates = KNOWN_DOMAINS
    .map((candidate) => ({ candidate, distance: editDistance(domain, candidate) }))
    .filter((entry) => entry.distance > 0 && entry.distance <= 2)
    .sort((left, right) => left.distance - right.distance);
  const best = candidates[0];
  return best ? `${value.slice(0, at)}@${best.candidate}` : null;
}

/** Human message for the signup/recovery path, or null when the email is fine. */
export function emailProblemOrTypo(email: string): string | null {
  const problem = validateEmail(email);
  if (problem) return problem;
  const suggestion = emailTypoSuggestion(email);
  if (suggestion) return `Did you mean ${suggestion}? Update the address and try again.`;
  return null;
}

/**
 * Usernames double as public handles. Keep them to the DB's lowercase
 * `[a-z0-9_]` contract and reserve the names that would look official.
 */
const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "aniraku", "official", "support", "moderator",
  "mod", "staff", "team", "help", "root", "system", "security",
]);

export function usernameProblem(value: string): string | null {
  const clean = String(value ?? "").trim().toLowerCase();
  if (!clean) return "Choose a username.";
  if (clean.length < 3 || clean.length > 20) return "Use 3–20 lowercase letters, numbers, or underscores.";
  if (!/^[a-z0-9_]+$/.test(clean)) return "Use only lowercase letters, numbers, and underscores.";
  if (RESERVED_USERNAMES.has(clean)) return "That username is reserved. Pick another.";
  return null;
}

export type PasswordStrength = {
  score: 0 | 1 | 2 | 3;
  label: "Too short" | "Weak" | "Good" | "Strong";
  /** Short, actionable requirement lines for the sign-up helper. */
  checks: { length: boolean; mixed: boolean; strong: boolean };
};

/** UI-only strength meter; the hard gate is 8+ characters. */
export function passwordStrength(value: string): PasswordStrength {
  const password = String(value ?? "");
  const length = password.length >= 8;
  const mixed = /[A-Za-z]/.test(password) && /\d/.test(password);
  const strong = /[^A-Za-z0-9]/.test(password) || password.length >= 12;
  const score = (!length ? 0 : 1 + Number(mixed) + Number(strong)) as 0 | 1 | 2 | 3;
  return {
    score,
    label: !length ? "Too short" : score === 1 ? "Weak" : score === 2 ? "Good" : "Strong",
    checks: { length, mixed, strong },
  };
}

/** Hard client gate before sign-up/recovery submits a password to Supabase. */
export function passwordProblem(value: string): string | null {
  const password = String(value ?? "");
  if (!password) return "Create a password.";
  if (password.length < 8) return "Use at least 8 characters for your password.";
  if (password.length > 72) return "Passwords can be at most 72 characters.";
  return null;
}

/**
 * Friendly copy for the Supabase auth errors users actually hit. Unknown
 * errors keep their original message so we never hide a real cause.
 */
export function friendlyAuthError(error: unknown): string {
  const record = error as { code?: unknown; message?: unknown } | null;
  const code = String(record?.code ?? "").toLowerCase();
  const message = String(record?.message ?? error ?? "").trim();
  const lower = message.toLowerCase();
  if (code === "over_email_send_rate_limit" || /email rate limit|too many emails/.test(lower)) {
    return "Too many confirmation emails were requested. Wait a few minutes, then try again.";
  }
  if (code === "over_request_rate_limit" || /too many requests|rate limit/.test(lower)) {
    return "Too many attempts from this device. Wait a minute, then try again.";
  }
  if (code === "user_already_exists" || /already registered|already exists/.test(lower)) {
    return "This email already has an account. Sign in instead — if it is unconfirmed, we’ll show the verification steps.";
  }
  if (code === "weak_password" || /password should be at least|weak password/.test(lower)) {
    return "That password is too weak. Use at least 8 characters and mix letters, numbers, or symbols.";
  }
  if (code === "email_address_invalid" || /invalid email|email address.*invalid/.test(lower)) {
    return "That email address was rejected. Check it and try another address.";
  }
  if (code === "signup_disabled" || /signups? (are )?(disabled|paused)/.test(lower)) {
    return "New sign-ups are temporarily paused. Try again later.";
  }
  return message || "Authentication could not be completed.";
}

