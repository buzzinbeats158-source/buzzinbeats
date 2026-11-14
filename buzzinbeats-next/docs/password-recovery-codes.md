# Password recovery with email verification codes

The local recovery flow is `/forgot-password` → enter email → enter the emailed code → `/reset-password` → set a new password → sign in.

The app calls `resetPasswordForEmail` to request a recovery challenge, then `verifyOtp({ email, token, type: 'recovery' })`. Supabase verifies the code and creates the recovery session directly on the browser's current origin. The browser then navigates to the relative `/reset-password` route. There is no email-link redirect in this flow. Codes are not generated, logged or verified by custom application code.

The code field accepts 6–10 digits to accommodate the project's OTP length setting, allows pasting and one-time-code autofill, and provides resend with a 60-second cooldown. Supabase remains responsible for expiry and server-side rate limits. Invalid and expired codes show a generic error. Network failures release the disabled/loading state and preserve the form for retrying. The password screen checks for an authenticated recovery session, requires matching passwords of at least eight characters, and signs out the current browser after success.

## Required hosted email setting

The Supabase project used by `.env.local` is `lxmgzvxjehovzbrmtluh`. Custom Brevo SMTP is enabled for Supabase Auth with sender `verify@buzzinbeats.com`, name `BuzzinBeats`, host `smtp-relay.brevo.com`, and port `587`. The owner supplied the SMTP key directly in Supabase. The **BuzzinBeats Supabase Auth** key expires November 8, 2027. Its secret is not stored in this repository.

The hosted Reset Password template was saved and verified after reloading the dashboard. The existing live site can still use the fallback link. Email delivery and code verification have not yet been tested end to end. Brevo has an SMTP IP allowlist; if delivery fails, check the sending logs and verify Supabase's connection without disabling the restriction.

To reapply the template in the owning Supabase account:

1. Open **Authentication → Email → Reset password** (Email Templates in some dashboard versions).
2. Set the subject to **Your BuzzinBeats password reset code**.
3. Replace the email body with the checked-in template at `config/recovery-email/supabase/recovery.html`.
4. Save and request a **new** code from the local forgot-password page. Previously sent emails will still contain their old contents.

The essential template variable is:

```html
<h2>Reset your password</h2>
<p>Enter this code on the BuzzinBeats page where you requested your reset:</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>If you did not request this, ignore this email.</p>
```

The full checked-in template includes a secondary recovery link to preserve compatibility with the currently deployed website, since these frontend changes are local-only. Users of the new local form enter the code and do not click that link. Remove the fallback link only once all environments using the shared Supabase project have the code-entry interface.

## CLI alternative for the project owner

The sparse configuration declares only the recovery subject and body. With a Supabase CLI account authorized for this project, run from the Next.js app directory:

```text
supabase --workdir config/recovery-email config diff --remote=lxmgzvxjehovzbrmtluh
supabase --workdir config/recovery-email config push --remote=lxmgzvxjehovzbrmtluh --yes
supabase --workdir config/recovery-email config diff --remote=lxmgzvxjehovzbrmtluh
```

Review the diff first. It should change only the recovery email subject and content. No Site URL, redirect allowlist, SMTP, signup, other email templates or OTP expiry settings should change.

## Verification

TypeScript and production-build checks verify the local code. For the final acceptance check, request a fresh email from the local form, enter the latest code in the same browser, and set a new password. Do not automate entering or changing a user's actual password.

Sources: https://supabase.com/docs/guides/auth/auth-email-templates and https://supabase.com/docs/reference/javascript/auth-verifyotp.
