import type { MessageKey } from '@/lib/i18n';
import { IconChest, IconDashboard, IconGift, IconLedger, IconUpgrade } from './Icons';

export const NAV_PAGES: {
  href: string;
  label: MessageKey;
  mobileLabel: MessageKey;
  Icon: typeof IconChest;
}[] = [
  { href: '/', label: 'nav.dashboard', mobileLabel: 'nav.dashboard', Icon: IconDashboard },
  { href: '/rewards', label: 'nav.rewards', mobileLabel: 'nav.rewards', Icon: IconGift },
  { href: '/inventory', label: 'nav.inventory', mobileLabel: 'nav.inventory', Icon: IconChest },
  { href: '/upgrade', label: 'nav.upgrade', mobileLabel: 'nav.upgrade', Icon: IconUpgrade },
  { href: '/ledger', label: 'nav.ledgerLong', mobileLabel: 'nav.ledger', Icon: IconLedger },
];
