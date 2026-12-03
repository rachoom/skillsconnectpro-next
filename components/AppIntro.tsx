'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, BriefcaseBusiness, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import styles from './AppIntro.module.css';

type AppIntroProps = { onClose: () => void };

export function AppIntro({ onClose }: AppIntroProps) {
  const [exiting, setExiting] = useState(false);
  const [staticMode, setStaticMode] = useState(false);
  const autoTimer = useRef<number | null>(null);
  const exitTimer = useRef<number | null>(null);
  const intro = useRef<HTMLDialogElement>(null);

  const dismiss = () => {
    if (exiting) return;
    setExiting(true);
    if (autoTimer.current) window.clearTimeout(autoTimer.current);
    exitTimer.current = window.setTimeout(() => { intro.current?.close(); onClose(); }, 620);
  };

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const connection = navigator as Navigator & { connection?: { saveData?: boolean } };
    const shouldStayStatic = reducedMotion || Boolean(connection.connection?.saveData);
    setStaticMode(shouldStayStatic);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const dialog = intro.current;
    if (dialog && !dialog.open) dialog.showModal();

    return () => {
      document.body.style.overflow = previousOverflow;
      dialog?.close();
      if (autoTimer.current) window.clearTimeout(autoTimer.current);
      if (exitTimer.current) window.clearTimeout(exitTimer.current);
    };
    // dismiss is intentionally stable for the lifetime of this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <dialog
      ref={intro}
      className={styles.intro}
      data-exiting={exiting ? 'true' : 'false'}
      aria-label="Welcome to Skills Connect Pro"
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
    >
      <div className={styles.goldLine} aria-hidden="true" />

      <button type="button" className={styles.skip} onClick={dismiss} aria-label="Close introduction" autoFocus>
        Close <X size={15} aria-hidden="true" />
      </button>

      <div className={styles.copy}>
        <Image
          src="/logo-new.svg"
          alt="Skills Connect Pro"
          width={260}
          height={70}
          priority
          className={styles.logo}
        />

        <span className={styles.eyebrow}>LOCAL HELP · ONE SMART CONNECTION</span>
        <h1>Your next job starts with the right connection.</h1>
        <p>
          Repairs, maintenance and home projects — connect with local service providers
          through one simple request.
        </p>

        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={dismiss}>
            Get connected <ArrowRight size={19} aria-hidden="true" />
          </button>
          <Link href="/join" className={styles.provider}>
            <BriefcaseBusiness size={17} aria-hidden="true" />
            Join as provider
          </Link>
        </div>

        <span className={styles.tagline}>LOCAL PEOPLE. REAL SKILLS. BRIGHTER OPPORTUNITIES.</span>
      </div>

      <div className={styles.media}>
        <div className={styles.mediaGlow} aria-hidden="true" />
        {staticMode ? (
          <Image
            src="/intro/skillsconnect-intro-poster.jpg"
            alt=""
            fill
            priority
            sizes="(max-width: 820px) 100vw, 50vw"
            className={styles.poster}
          />
        ) : (
          <video
            className={styles.video}
            src="/intro/skillsconnect-intro.mp4"
            poster="/intro/skillsconnect-intro-poster.jpg"
            autoPlay
            muted
            playsInline
            preload="metadata"
            aria-hidden="true"
            onEnded={() => {
              autoTimer.current = window.setTimeout(dismiss, 1350);
            }}
            onError={() => {
              setStaticMode(true);
            }}
          />
        )}
        <div className={styles.mobileShade} aria-hidden="true" />
      </div>

      <div className={styles.progress} aria-hidden="true">
        <span />
      </div>
    </dialog>
  );
}
