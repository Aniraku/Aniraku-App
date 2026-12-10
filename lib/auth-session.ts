export type SessionIdentity = { id?: string; email_confirmed_at?: string | null; app_metadata?: { provider?: string } };

/** A sign-in that reached Supabase but stopped at the unconfirmed-email gate. */
export class EmailVerificationRequiredError extends Error {
  readonly email: string | null;

  constructor(email?: string | null) {
    super("Confirm your email before signing in.");
    this.name = "EmailVerificationRequiredError";
    this.email = String(email ?? "").trim() || null;
  }
}

export function isEmailVerificationRequiredError(error: unknown): error is EmailVerificationRequiredError {
  return error instanceof EmailVerificationRequiredError;
}

/** Supabase reports an unconfirmed password login under this error code. */
export function isSupabaseEmailNotConfirmedError(error: unknown): boolean {
  const record = error as { code?: unknown; message?: unknown } | null;
  return String(record?.code ?? "") === "email_not_confirmed"
    || /email not confirmed|email.*not.*verified|confirm your email/i.test(String(record?.message ?? ""));
}

export function sessionIsVerified(session: { user?: SessionIdentity | null } | null | undefined) {
  return Boolean(session?.user?.email_confirmed_at || session?.user?.app_metadata?.provider === "anonymous");
}

/**
 * A persisted access token is not enough to open the app. Supabase must return
 * the same current user and that user must still meet Aniraku's confirmation rule.
 */
export function serverUserCanStartSession(
  session: { user?: SessionIdentity | null } | null | undefined,
  serverUser: SessionIdentity | null | undefined,
) {
  return Boolean(
    session?.user?.id
      && serverUser?.id
      && session.user.id === serverUser.id
      && sessionIsVerified({ user: serverUser }),
  );
}
