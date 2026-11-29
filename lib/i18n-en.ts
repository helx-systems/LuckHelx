// Fuente de verdad del diccionario: el ingles define las claves. `i18n-es.ts` tipa su objeto
// como Record<MessageKey, string>, asi que una clave que falte alla es error de tsc.
// Marcadores `{nombre}` se reemplazan en `translate` (lib/i18n.ts).
export const en = {
  // meta
  'meta.title': 'LuckHelx — Rewards and Habits, Gamified',
  'meta.description':
    'Turn your daily tasks and habits into XP to open CS2 cases, collect skins and trade up with contracts.',
  'meta.ogTitle': 'LuckHelx — Rewards System',
  'meta.ogDescription': 'Turn your daily tasks and habits into XP to open CS2 cases.',
  // common
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.saving': 'Saving...',
  'common.retry': 'Retry',
  // navigation
  'nav.main': 'Main navigation',
  'nav.dashboard': 'Dashboard',
  'nav.rewards': 'Rewards',
  'nav.inventory': 'Inventory',
  'nav.upgrade': 'Upgrade',
  'nav.ledger': 'Ledger',
  'nav.ledgerLong': 'Account ledger',
  // header
  'header.xpBalance': 'Accumulated XP balance',
  'header.updateTo': 'Update to v{version}',
  // settings
  'settings.title': 'Settings',
  'settings.language': 'Language',
  'settings.languageHint': 'Applies to the whole interface. Saved on this device.',
  'settings.langFail': 'Could not save the language.',
  'settings.deepseekIntro':
    'DeepSeek key. Stored only on this device to rate the XP of your tasks.',
  'settings.apiKey': 'API key',
  'settings.saveKey': 'Save key',
  'settings.saveKeyFail': 'Could not save the key.',
  'settings.audioTitle': 'Audio & CS2 effects',
  'settings.audioIntro':
    'Adjust how long the reel spin lasts and the master volume of every sound effect.',
  'settings.masterVolume': 'Master volume',
  'settings.spinMs': 'Spin (ms)',
  'settings.saveSpin': 'Save spin',
  'settings.saveSpinFail': 'Could not save the spin.',
  'settings.economyTitle': 'Case economy',
  'settings.economyIntro':
    'The key is charged on every opening, on top of the case price. The sell rate sets the share of market value paid back when selling (1.0 = 100%, 1 USD = 1 XP / 100 cents).',
  'settings.sellRate': 'Sell rate (0 to 1)',
  'settings.keyXp': 'Key (XP)',
  'settings.saveEconomy': 'Save economy',
  'settings.saveEconomyFail': 'Could not save the economy.',
  'settings.backupTitle': 'Data backup',
  'settings.backupIntro': 'Download a full copy of your data or restore a previously saved backup.',
  'settings.downloadBackup': 'Download backup',
  'settings.restoreBackup': 'Restore backup',
  'settings.restoring': 'Restoring...',
  'settings.restoreFail': 'Could not restore the backup.',
  'settings.invalidJson': 'The selected file is not valid JSON.',
  'settings.restoreTitle': 'Restore backup',
  'settings.restoreMessage':
    'This will permanently replace all your current tasks, XP and rewards with the data in the backup file. This cannot be undone.',
  'settings.restoreConfirm': 'Restore and replace data',
  'settings.maintTitle': 'SQLite maintenance',
  'settings.maintIntro':
    'Runs VACUUM and index optimization to defragment and speed up the local database.',
  'settings.optimize': 'Optimize database (VACUUM)',
  'settings.optimizing': 'Optimizing indexes and pages...',
  'settings.optimized': 'Database optimized.',
  'settings.optimizeError': 'Optimization failed',
  'settings.optimizeFail': 'Could not optimize the database.',
  'settings.checking': 'Checking…',
  'settings.githubFail': 'Could not reach GitHub.',
  'settings.upToDate': 'You are up to date (v{version}).',
  'settings.newerLocal': 'Your version is newer than the published one.',
  'settings.newVersion': 'A new version is available: v{version}.',
  'settings.downloadVersion': 'Download v{version}',
  'settings.viewRelease': 'View release',
  'settings.checkUpdates': 'Check for updates',
  // server errors (localized with the stored language, see spec)
  'err.insufficientXp': 'Insufficient XP: you need {need} XP (you have {have} XP)',
  'upgrade.moreSkinsOne': '{n} more skin',
  'upgrade.moreSkinsOther': '{n} more skins',
  'upgrade.and': 'and',
  // @@END
} as const;

export type MessageKey = keyof typeof en;
