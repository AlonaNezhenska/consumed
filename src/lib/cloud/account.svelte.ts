/**
 * Optional accounts (Supabase). The app works fully without one; signing in
 * only adds an online copy that keeps your devices in step.
 *
 * Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (both public by design:
 * every row is guarded by row level security, see supabase/schema.sql).
 * Without them, accounts simply don't appear.
 */
import type { Session, SupabaseClient } from '@supabase/supabase-js';

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const accountsAvailable = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(URL_) && KEY.length > 20;

export const account = $state<{ ready: boolean; email: string | null; userId: string | null; createdAt: string | null; linkFailed: boolean; hasPassword: boolean }>({ ready: !accountsAvailable, email: null, userId: null, createdAt: null, linkFailed: false, hasPassword: false });

/** What the last sync did, for the badge on the settings button. `arrived` goes up whenever things from online were saved here. */
export const cloudStatus = $state<{ state: 'idle' | 'syncing' | 'ok' | 'error'; at: number | null; problem: string; backupProblem: string; arrived: number }>({ state: 'idle', at: null, problem: '', backupProblem: '', arrived: 0 });

let client: Promise<SupabaseClient> | null = null;

/** The client, loaded only when accounts are set up and first needed. */
export function supabase(): Promise<SupabaseClient> {
  if (!accountsAvailable) return Promise.reject(new Error('Accounts are not set up'));
  client ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(URL_, KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    const apply = (s: Session | null) => {
      account.email = s?.user.email ?? null;
      account.userId = s?.user.id ?? null;
      account.createdAt = s?.user.created_at ?? null;
      account.hasPassword = s?.user.user_metadata?.has_password === true;
      account.ready = true;
    };
    c.auth.onAuthStateChange((_e, s) => apply(s));
    void c.auth.getSession().then(({ data }) => apply(data.session));
    return c;
  });
  return client;
}

/** Starts accounts if this device signed in before, or is arriving from a sign-in link. */
export function startAccounts(): void {
  if (!accountsAvailable) return;
  const arriving = new URLSearchParams(location.search).has('code');
  const before = Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
  if (arriving || before) void supabase().then(async (c) => {
    // Supabase swaps the one-time code for a session while it starts up; only
    // once that's finished may the code leave the address bar.
    const { data } = await c.auth.getSession();
    if (!arriving) return;
    history.replaceState(history.state, '', location.pathname + location.hash);
    if (!data.session) account.linkFailed = true;
  });
  else account.ready = true;
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** Two limits look alike: a short pause between emails, and only a few emails an hour. */
export function tooMany(message: string): string {
  const s = /after (\d+) seconds?/i.exec(message)?.[1];
  return s
    ? `A link was just sent. Check your email, or ask again in ${s} seconds.`
    : 'Only a few sign-in emails can be sent each hour. Use the newest one you have, or try again in an hour.';
}

/** Sends a sign-in link: the way in the first time, and when a password is forgotten. */
export async function sendSignInLink(email: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const e = email.trim();
  if (!EMAIL_RE.test(e)) return { ok: false, message: 'That email address doesn’t look right.' };
  try {
    const c = await supabase();
    // Inside the phone app the link opens in the phone's browser, so it points back into the app instead.
    const back = (window as { consumedReturnUrl?: unknown }).consumedReturnUrl;
    const to = typeof back === 'string' && /^(exp|consumed):\/\/\S+$/.test(back) ? back : location.origin + location.pathname;
    const { error } = await c.auth.signInWithOtp({ email: e, options: { emailRedirectTo: to, shouldCreateUser: true } });
    if (error) return { ok: false, message: error.status === 429 ? tooMany(error.message) : (error.status ?? 0) >= 500 ? 'The account service isn’t answering right now. Try again later.' : 'Couldn’t send the link. Try again.' };
    return { ok: true };
  } catch {
    return { ok: false, message: 'Couldn’t reach the account service. Check your connection.' };
  }
}

type Result = { ok: true } | { ok: false; message: string };
const UNREACHABLE = 'Couldn’t reach the account service. Check your connection.';

export async function signInWithPassword(email: string, password: string): Promise<Result> {
  const e = email.trim();
  if (!EMAIL_RE.test(e)) return { ok: false, message: 'That email address doesn’t look right.' };
  if (!password) return { ok: false, message: 'Type your password.' };
  try {
    const c = await supabase();
    const { error } = await c.auth.signInWithPassword({ email: e, password });
    if (!error) return { ok: true };
    if (error.status === 429) return { ok: false, message: 'Too many tries. Wait a few minutes and try again.' };
    if (error.code === 'invalid_credentials' || error.status === 400) return { ok: false, message: 'That email and password don’t match. If you haven’t chosen a password yet, or forgot it, ask for a sign-in email instead.' };
    return { ok: false, message: UNREACHABLE };
  } catch {
    return { ok: false, message: UNREACHABLE };
  }
}

export const MIN_PASSWORD = 8;

/** Chooses (or changes) the password of whoever is signed in. */
export async function choosePassword(password: string): Promise<Result> {
  if (password.length < MIN_PASSWORD) return { ok: false, message: `Use at least ${MIN_PASSWORD} characters.` };
  try {
    const c = await supabase();
    const { error } = await c.auth.updateUser({ password, data: { has_password: true } });
    if (!error) {
      account.hasPassword = true;
      return { ok: true };
    }
    if (error.code === 'same_password') return { ok: false, message: 'That’s already your password.' };
    if (error.code === 'weak_password') return { ok: false, message: 'That password is too easy to guess. Try a longer one.' };
    if (error.code === 'reauthentication_needed') return { ok: false, message: 'To change it, sign out, sign in again with an emailed link, and choose it straight away.' };
    return { ok: false, message: error.status ? 'Couldn’t save the password. Try again.' : UNREACHABLE };
  } catch {
    return { ok: false, message: UNREACHABLE };
  }
}

/** For the app's own server, to know the question comes from someone signed in. */
export async function accessToken(): Promise<string | null> {
  if (!account.userId) return null;
  try {
    return (await (await supabase()).auth.getSession()).data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** Signs in with the code from the email, for when the link would open somewhere else (a phone app). */
export async function signInWithCode(email: string, code: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const token = code.replace(/\s+/g, '');
  if (!/^\d{6,10}$/.test(token)) return { ok: false, message: 'Type the code from the email: just the digits.' };
  try {
    const c = await supabase();
    const { error } = await c.auth.verifyOtp({ email: email.trim(), token, type: 'email' });
    if (error) return { ok: false, message: error.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'That code didn’t work. Codes work once, for about an hour; ask for a new one if needed.' };
    return { ok: true };
  } catch {
    return { ok: false, message: 'Couldn’t reach the account service. Check your connection.' };
  }
}

export async function signOut(): Promise<void> {
  const c = await supabase();
  await c.auth.signOut();
}
