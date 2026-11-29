import type { MessageKey } from './i18n-en';

export const es: Record<MessageKey, string> = {
  // meta
  'meta.title': 'LuckHelx — Sistema de Recompensas y Hábitos Gamificados',
  'meta.description':
    'Convierte tus tareas y hábitos diarios en XP para abrir cajas de CS2, coleccionar skins e intercambiar en contratos de trade-up.',
  'meta.ogTitle': 'LuckHelx — Sistema de Recompensas',
  'meta.ogDescription': 'Convierte tus tareas y hábitos diarios en XP para abrir cajas de CS2.',
  // common
  'common.close': 'Cerrar',
  'common.cancel': 'Cancelar',
  'common.saving': 'Guardando...',
  'common.retry': 'Reintentar',
  // navigation
  'nav.main': 'Navegación principal',
  'nav.dashboard': 'Dashboard',
  'nav.rewards': 'Recompensas',
  'nav.inventory': 'Inventario',
  'nav.upgrade': 'Upgrade',
  'nav.ledger': 'Estado',
  'nav.ledgerLong': 'Estado de cuenta',
  // header
  'header.xpBalance': 'Saldo de XP acumulado',
  'header.updateTo': 'Actualizar a v{version}',
  // settings
  'settings.title': 'Ajustes',
  'settings.language': 'Idioma',
  'settings.languageHint': 'Se aplica a toda la interfaz. Se guarda en este equipo.',
  'settings.langFail': 'No se pudo guardar el idioma.',
  'settings.deepseekIntro':
    'Clave de DeepSeek. Se guarda solo en este equipo para evaluar el XP de tus tareas.',
  'settings.apiKey': 'Clave de API',
  'settings.saveKey': 'Guardar clave',
  'settings.saveKeyFail': 'No se pudo guardar la clave.',
  'settings.audioTitle': 'Audio & Efectos CS2',
  'settings.audioIntro':
    'Ajusta cuánto dura el giro del carrete y el volumen maestro de todos los efectos sonoros.',
  'settings.masterVolume': 'Volumen Master',
  'settings.spinMs': 'Giro (ms)',
  'settings.saveSpin': 'Guardar giro',
  'settings.saveSpinFail': 'No se pudo guardar el giro.',
  'settings.economyTitle': 'Economía de cofres',
  'settings.economyIntro':
    'La llave se cobra en cada apertura, además del precio de la caja. La tasa de venta define el porcentaje del valor de mercado devuelto al vender (1.0 = 100%, 1 USD = 1 XP / 100 centavos).',
  'settings.sellRate': 'Tasa de venta (0 a 1)',
  'settings.keyXp': 'Llave (XP)',
  'settings.saveEconomy': 'Guardar economía',
  'settings.saveEconomyFail': 'No se pudo guardar la economía.',
  'settings.backupTitle': 'Respaldo de datos',
  'settings.backupIntro':
    'Descarga una copia completa de tus datos o restaura un respaldo previamente guardado.',
  'settings.downloadBackup': 'Descargar respaldo',
  'settings.restoreBackup': 'Restaurar respaldo',
  'settings.restoring': 'Restaurando...',
  'settings.restoreFail': 'No se pudo restaurar el respaldo.',
  'settings.invalidJson': 'El archivo seleccionado no es un JSON válido.',
  'settings.restoreTitle': 'Restaurar respaldo',
  'settings.restoreMessage':
    'Esta acción reemplazará permanentemente todas tus tareas, XP y recompensas actuales por los datos del archivo de respaldo. No se puede deshacer.',
  'settings.restoreConfirm': 'Restaurar y reemplazar datos',
  'settings.maintTitle': 'Mantenimiento SQLite',
  'settings.maintIntro':
    'Ejecuta VACUUM y optimización de índices para desfragmentar y acelerar el rendimiento local.',
  'settings.optimize': 'Optimizar base de datos (VACUUM)',
  'settings.optimizing': 'Optimizando índices y páginas...',
  'settings.optimized': 'Base de datos optimizada.',
  'settings.optimizeError': 'Error en optimización',
  'settings.optimizeFail': 'No se pudo optimizar la base de datos.',
  'settings.checking': 'Buscando…',
  'settings.githubFail': 'No se pudo consultar GitHub.',
  'settings.upToDate': 'Estás al día (v{version}).',
  'settings.newerLocal': 'Tu versión es más nueva que la publicada.',
  'settings.newVersion': 'Hay una versión nueva: v{version}.',
  'settings.downloadVersion': 'Descargar v{version}',
  'settings.viewRelease': 'Ver release',
  'settings.checkUpdates': 'Buscar actualizaciones',
  // server errors (localized with the stored language, see spec)
  'err.insufficientXp': 'XP insuficiente: requieres {need} XP (tienes {have} XP)',
  'upgrade.moreSkinsOne': '{n} skin más',
  'upgrade.moreSkinsOther': '{n} skins más',
  'upgrade.and': 'y',
  // @@END
};
