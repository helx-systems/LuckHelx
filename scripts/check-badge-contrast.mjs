#!/usr/bin/env node
/**
 * Script de verificación de contraste WCAG para el badge Éxito / Fallo de Upgrade.
 * Calcula el contraste de --text-main sobre el color-mix real del badge (alpha blend sobre --bg-card)
 * tanto en tema oscuro como en tema claro.
 */
import fs from 'node:fs';
import path from 'node:path';

function parseHex(hex) {
  const clean = hex.replace('#', '').trim();
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function srgbToLinear(c) {
  const norm = c / 255;
  return norm <= 0.04045 ? norm / 12.92 : Math.pow((norm + 0.055) / 1.055, 2.4);
}

function relLum([r, g, b]) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrast(rgb1, rgb2) {
  const l1 = relLum(rgb1);
  const l2 = relLum(rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blend(fgHex, alpha, bgHex) {
  const fg = parseHex(fgHex);
  const bg = parseHex(bgHex);
  return [
    Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
    Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
    Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
  ];
}

// Tokens extraídos de app/globals.css
const tokens = {
  dark: {
    name: 'Tema Oscuro (default)',
    bgCard: '#1b1814',
    bg: '#14120f',
    textMain: '#ece5d6',
    accentPrimary: '#7d8f6a', // Éxito (20%)
    error: '#e0705a',         // Fallo (15%)
  },
  light: {
    name: 'Tema Claro',
    bgCard: '#faf5e8',
    bg: '#f2ead6',
    textMain: '#23201a',
    accentPrimary: '#55684a', // Éxito (20%)
    error: '#b3452f',         // Fallo (15%)
  },
};

console.log('=== Medición de Contraste WCAG 2.1 — Badge Éxito / Fallo (/upgrade) ===\n');

let allPass = true;

for (const [key, t] of Object.entries(tokens)) {
  const textRgb = parseHex(t.textMain);

  // Sobre --bg-card (fondo del contenedor en /upgrade)
  const wonBg = blend(t.accentPrimary, 0.20, t.bgCard);
  const wonRatio = contrast(textRgb, wonBg);

  const lostBg = blend(t.error, 0.15, t.bgCard);
  const lostRatio = contrast(textRgb, lostBg);

  // Sobre --bg (fondo general)
  const wonBgBase = blend(t.accentPrimary, 0.20, t.bg);
  const wonRatioBase = contrast(textRgb, wonBgBase);

  const lostBgBase = blend(t.error, 0.15, t.bg);
  const lostRatioBase = contrast(textRgb, lostBgBase);

  console.log(`[${t.name}]`);
  console.log(`  Sobre --bg-card:`);
  console.log(`    - Éxito (accent-primary 20%): ${wonRatio.toFixed(2)}:1 ${wonRatio >= 4.5 ? '✓ (>= 4.5:1)' : '✗ FALLA'}`);
  console.log(`    - Fallo (error 15%):          ${lostRatio.toFixed(2)}:1 ${lostRatio >= 4.5 ? '✓ (>= 4.5:1)' : '✗ FALLA'}`);
  console.log(`  Sobre --bg (fondo base):`);
  console.log(`    - Éxito (accent-primary 20%): ${wonRatioBase.toFixed(2)}:1 ${wonRatioBase >= 4.5 ? '✓ (>= 4.5:1)' : '✗ FALLA'}`);
  console.log(`    - Fallo (error 15%):          ${lostRatioBase.toFixed(2)}:1 ${lostRatioBase >= 4.5 ? '✓ (>= 4.5:1)' : '✗ FALLA'}`);
  console.log('');

  if (wonRatio < 4.5 || lostRatio < 4.5 || wonRatioBase < 4.5 || lostRatioBase < 4.5) {
    allPass = false;
  }
}

if (!allPass) {
  console.error('ALERTA: Alguna combinación no alcanza el umbral de 4.5:1 requerido por WCAG AA.');
  process.exit(1);
} else {
  console.log('Resultado: Todas las combinaciones superan con holgura el umbral WCAG AA (4.5:1).');
}
