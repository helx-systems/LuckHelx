'use client';

import { useI18n } from '@/components/I18nProvider';

/** "~" visible; el lector de pantalla lo anuncia como "aprox." */
export default function Approx() {
  const { t } = useI18n();
  return (
    <>
      <span aria-hidden="true">~</span>
      <span className="sr-only">{t('upg.approx')} </span>
    </>
  );
}
