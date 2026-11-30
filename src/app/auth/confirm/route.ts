import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["email", "magiclink", "signup", "invite", "recovery", "email_change"];

/** Only same-site paths, so the link can't bounce users to another website. */
function safeNext(next: string | null | undefined): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
}

/** Set by the sign-in form when the visitor came from a page to go back to (e.g. the editor). */
const NEXT_COOKIE = "pi_next";

function cookieNext(raw: string | undefined): string | null {
  try {
    return safeNext(raw ? decodeURIComponent(raw) : null);
  } catch {
    return null;
  }
}

/**
 * Where the sign-in email lands. Handles both kinds of link:
 * - ?code=…                 Supabase's standard email (must be opened in the same browser)
 * - ?token_hash=…&type=…    our own email template (works on any device)
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  // ?next=…, else the page the sign-in started from, else the host's events.
  const next = safeNext(searchParams.get("next")) ?? cookieNext(request.cookies.get(NEXT_COOKIE)?.value) ?? "/eventos";
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }

  const res = NextResponse.redirect(new URL(ok ? next : "/entrar?erro=link", origin));
  if (ok) res.cookies.delete(NEXT_COOKIE);
  return res;
}
