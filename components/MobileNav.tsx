'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { soundFX } from '@/lib/sound';
import { useI18n } from './I18nProvider';
import { NAV_PAGES } from './nav-pages';

export default function MobileNav() {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <nav className="mobile-nav-bar">
      {NAV_PAGES.map(({ href, mobileLabel, Icon }) => (
        <Link
          key={href}
          href={href}
          className={`mobile-nav-item ${pathname === href ? 'active' : ''}`}
          aria-current={pathname === href ? 'page' : undefined}
          onClick={() => soundFX.ui('nav')}
        >
          <span className="nav-icon">
            <Icon size={19} />
          </span>
          <span className="nav-label">{t(mobileLabel)}</span>
        </Link>
      ))}
    </nav>
  );
}
