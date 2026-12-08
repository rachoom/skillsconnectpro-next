import type { ReactNode } from 'react';
import { ThemeModeToggle } from '@/components/ThemeModeToggle';
import styles from './palette.module.css';

export default function ThemeShell({ children, fontClassName = '' }: { children: ReactNode; fontClassName?: string }) {
  return (
    <div className={`${styles.shell} ${fontClassName}`}>
      <div className={styles.topbar}>
        <span className={styles.topbarTitle}>Job opportunity</span>
        <ThemeModeToggle inline />
      </div>
      {children}
    </div>
  );
}
