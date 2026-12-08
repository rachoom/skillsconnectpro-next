'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, FolderOpen, Loader2, LockKeyhole, Mail, ReceiptText, Wallet } from 'lucide-react';
import { ThemeModeToggle } from '@/components/ThemeModeToggle';
import { createBrowserSupabaseClient } from '@/services/supabase/client';
import styles from './sign-in.module.css';

type Props = {
  nextPath: string;
  projectId: string;
  projectToken: string;
  initialError: string;
};

const errorMessages: Record<string, string> = {
  missing_code: 'That sign-in link is incomplete. Please request a fresh one.',
  auth_callback: 'That sign-in link has expired or was already used. Please try again.',
};

export function SignInCard({ nextPath, projectId, projectToken, initialError }: Props) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const googleAuthEnabled = process.env.NEXT_PUBLIC_SUPABASE_GOOGLE_AUTH_ENABLED !== 'false';
  const [email, setEmail] = useState('');
  const [working, setWorking] = useState<'email' | 'google' | null>(null);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState(errorMessages[initialError] ?? '');

  const callbackUrl = () => {
    // Keep the callback on the host the visitor is using. This also keeps the
    // short-lived return-path cookie available if the site is reached through
    // either the www or apex domain.
    const url = new URL('/auth/callback', window.location.origin);
    url.searchParams.set('next', nextPath);
    if (projectId && projectToken) {
      url.searchParams.set('projectId', projectId);
      url.searchParams.set('token', projectToken);
    }
    return url.toString();
  };

  const rememberReturnPath = async () => {
    try {
      await fetch('/api/auth/remember-return-path', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ next: nextPath }),
      });
    } catch {
      // The signed callback URL remains the primary return mechanism. The
      // cookie is an additional recovery path, so a network failure here
      // should not block sign-in.
    }
  };

  useEffect(() => {
    let active = true;
    const continueExistingSession = async () => {
      const { data } = await supabase.auth.getUser();
      if (!active || !data.user) return;
      if (projectId && projectToken) {
        const response = await fetch('/api/auth/claim-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, token: projectToken }),
        });
        const payload = await response.json().catch(() => ({}));
        const claimed = response.ok && payload.claimed === true;
        window.location.replace(`${nextPath}${nextPath.includes('?') ? '&' : '?'}claim=${claimed ? 'saved' : 'failed'}`);
        return;
      }
      window.location.replace(nextPath);
    };
    void continueExistingSession();
    return () => { active = false; };
  }, [nextPath, projectId, projectToken, supabase]);

  const sendMagicLink = async (event: React.FormEvent) => {
    event.preventDefault();
    if (working) return;
    setError('');
    setWorking('email');
    const address = email.trim();
    await rememberReturnPath();
    const { error: signInError } = await supabase.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: callbackUrl(), shouldCreateUser: true },
    });
    setWorking(null);
    if (signInError) {
      setError(signInError.message);
      return;
    }
    setSentTo(address);
  };

  const signInWithGoogle = async () => {
    if (working) return;
    setError('');
    setWorking('google');
    await rememberReturnPath();
    const { error: signInError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callbackUrl(), queryParams: { access_type: 'offline', prompt: 'consent' } },
    });
    if (signInError) {
      setWorking(null);
      setError(signInError.message);
    }
  };

  return (
    <main className={styles.page}>
      <nav className={styles.nav} aria-label="Sign-in navigation">
        <Link href="/" className={styles.back}>
          <ArrowLeft size={17} aria-hidden="true" /> Home
        </Link>
        <Image className={styles.logo} src="/logo-new.svg" alt="Skills Connect Pro" width={168} height={45} priority />
        <div className={styles.themeControl}><ThemeModeToggle inline /></div>
      </nav>

      <div className={styles.shell}>
        <section className={styles.card} aria-labelledby="sign-in-title">
          <div className={styles.heading}>
            <span className={styles.lock}><LockKeyhole size={23} aria-hidden="true" /></span>
            <h1 id="sign-in-title">{projectId ? 'Save this project' : 'Sign in'}</h1>
          </div>
          <p className={styles.cardCopy}>
            {projectId
              ? 'Sign in to add this project to your account.'
              : googleAuthEnabled
                ? 'Use Google or get a secure sign-in link by email.'
                : 'Enter your email to receive a secure sign-in link.'}
          </p>

          {error && <div role="alert" className={styles.error}>{error}</div>}

          {sentTo ? (
            <div className={styles.sent} role="status">
              <Mail size={24} aria-hidden="true" />
              <div>
                <h2>Check your email</h2>
                <p>We sent a sign-in link to <strong>{sentTo}</strong>.</p>
              </div>
            </div>
          ) : (
            <>
              {googleAuthEnabled && (
                <>
                  <button type="button" className={styles.google} onClick={signInWithGoogle} disabled={Boolean(working)} aria-busy={working === 'google'}>
                    {working === 'google'
                      ? <Loader2 className={styles.spin} size={18} aria-hidden="true" />
                      : <span className={styles.googleMark} aria-hidden="true">G</span>}
                    {working === 'google' ? 'Opening Google…' : 'Continue with Google'}
                  </button>
                  <div className={styles.divider}><span>or use email</span></div>
                </>
              )}
              <form className={styles.form} onSubmit={sendMagicLink}>
                <label htmlFor="account-email">Email address</label>
                <div className={styles.emailField}>
                  <Mail size={18} aria-hidden="true" />
                  <input
                    id="account-email"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                <button className={styles.primary} type="submit" disabled={Boolean(working)} aria-busy={working === 'email'}>
                  <span>{working === 'email' ? 'Sending link…' : 'Email me a secure link'}</span>
                  {working === 'email'
                    ? <Loader2 className={styles.spin} size={18} aria-hidden="true" />
                    : <ArrowRight size={19} aria-hidden="true" />}
                </button>
              </form>
            </>
          )}
        </section>

        <aside className={styles.promise} aria-labelledby="workspace-benefits">
          <h2 id="workspace-benefits">Keep the whole job together.</h2>
          <p>Your AI briefs, estimates and milestones stay in your private project workspace.</p>
          <ul className={styles.benefits}>
            <li><span><FolderOpen size={18} aria-hidden="true" /></span> Reopen any saved project</li>
            <li><span><Wallet size={18} aria-hidden="true" /></span> Track materials and spending</li>
            <li><span><ReceiptText size={18} aria-hidden="true" /></span> Keep plans, quotes and receipts</li>
          </ul>
        </aside>
      </div>
    </main>
  );
}
