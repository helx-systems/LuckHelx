'use client';

import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { soundFX } from '@/lib/sound';
import type { UpdateResponse } from '@/lib/update-check';
import { parseXpInput, XP_SCALE } from '@/lib/xp';
import ConfirmModal from './ConfirmModal';
import { IconClose, IconDownload, IconLogo, IconUpload } from './Icons';
import Modal from './Modal';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export default function SettingsModal({ isOpen, onClose, onSaved }: SettingsModalProps) {
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [spinDurationMs, setSpinDurationMs] = useState('6500');
  const [savingSound, setSavingSound] = useState(false);
  const [sellRate, setSellRate] = useState('1.0');
  const [keyCostXp, setKeyCostXp] = useState('2.49'); // en XP, se convierte a unidades al guardar
  const [savingEconomy, setSavingEconomy] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [optimizing, setOptimizing] = useState(false);
  const [optimizeMsg, setOptimizeMsg] = useState('');
  const [update, setUpdate] = useState<{
    state: 'checking' | 'done' | 'error';
    data: UpdateResponse | null;
    // La ruta devuelve la version local tambien cuando GitHub falla
    current?: string;
  }>({ state: 'checking', data: null });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = 'settings-modal-title';

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // force=true salta la cache de 6 h del servidor (boton manual); al abrir se usa la cache.
  // Solo la consulta mas reciente escribe: una vieja en vuelo (cerrar y reabrir) no pisa a la nueva.
  const updateReqRef = useRef(0);
  const checkUpdate = (force: boolean) => {
    const req = ++updateReqRef.current;
    setUpdate((u) => ({ ...u, state: 'checking' }));
    fetch(force ? '/api/update?force=1' : '/api/update')
      .then(async (res) => {
        const data = await res.json();
        if (req !== updateReqRef.current) return;
        if (!res.ok) {
          setUpdate((u) => ({ ...u, state: 'error', current: data?.current }));
          return;
        }
        setUpdate({ state: 'done', data });
      })
      .catch(() => {
        if (req === updateReqRef.current) setUpdate((u) => ({ ...u, state: 'error' }));
      });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: checkUpdate solo usa setters estables
  useEffect(() => {
    if (isOpen) checkUpdate(false);
  }, [isOpen]);

  // Foco atrapado, fondo inerte, Escape y devolucion del foco los da <dialog> (./Modal).

  // Los dos efectos de abajo estaban despues del `return null` de mas adelante, asi que la
  // cantidad de hooks cambiaba segun si el modal estaba abierto. React perdia el hilo del
  // estado y el desmontaje del portal reventaba con removeChild. Van con el resto.
  //
  // Se recarga cada vez que se abre: los campos tienen que mostrar lo guardado, no el
  // default, o una visita a Ajustes pisaria la calibracion anterior sin querer.
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setVolume(soundFX.getVolume());
    fetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.openingSound) return;
        setSpinDurationMs(String(data.openingSound.spinDurationMs));
        if (data.saleEconomy) {
          setSellRate(String(data.saleEconomy.sellRate));
          setKeyCostXp(String(data.saleEconomy.keyCostXpUnits / XP_SCALE));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  async function saveSound() {
    setSavingSound(true);
    setError('');
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openingSound: { spinDurationMs: Number(spinDurationMs) },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.error) {
        setError(data?.error ?? 'No se pudo guardar el giro.');
        return;
      }
      onSaved();
    } catch {
      setError('No se pudo guardar el giro.');
    } finally {
      setSavingSound(false);
    }
  }

  async function saveEconomy() {
    setSavingEconomy(true);
    setError('');
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // El -1 es deliberado: si lo escrito no parsea, la ruta lo rechaza con su
          // propio mensaje en vez de que el cliente invente uno distinto.
          saleEconomy: {
            sellRate: Number(sellRate),
            keyCostXpUnits: parseXpInput(keyCostXp) ?? -1,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.error) {
        setError(data?.error ?? 'No se pudo guardar la economia.');
        return;
      }
      onSaved();
    } catch {
      setError('No se pudo guardar la economia.');
    } finally {
      setSavingEconomy(false);
    }
  }

  async function save() {
    if (!key.trim()) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deepseekKey: key.trim() }),
      });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (!res.ok) {
        setError(data?.error ?? 'No se pudo guardar la clave.');
        return;
      }
      if (data?.error) {
        setError(data.error);
        return;
      }
      setKey('');
      onSaved();
      onCloseRef.current();
    } catch {
      setError('No se pudo guardar la clave.');
    } finally {
      setSaving(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (files && files.length > 0) {
      setPendingFile(files[0]);
    }
    // reset input so picking the same file again triggers onChange
    e.target.value = '';
  }

  async function executeRestore() {
    if (!pendingFile) return;
    const fileToRestore = pendingFile;
    setPendingFile(null);
    setRestoring(true);
    setError('');
    try {
      const text = await fileToRestore.text();
      let jsonData: unknown;
      try {
        jsonData = JSON.parse(text);
      } catch {
        setError('El archivo seleccionado no es un JSON válido.');
        setRestoring(false);
        return;
      }

      const res = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(jsonData),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
      } else if (data.ok) {
        onSaved();
        onCloseRef.current();
      }
    } catch {
      setError('No se pudo restaurar el respaldo.');
    } finally {
      setRestoring(false);
    }
  }

  return (
    <Modal onClose={() => onCloseRef.current()} labelledBy={titleId}>
      <div className="modal-dialog" style={{ maxWidth: '460px' }}>
        <ConfirmModal
          isOpen={!!pendingFile}
          title="Restaurar respaldo"
          message="Esta acción reemplazará permanentemente todas tus tareas, XP y recompensas actuales por los datos del archivo de respaldo. No se puede deshacer."
          confirmText="Restaurar y reemplazar datos"
          cancelText="Cancelar"
          onConfirm={executeRestore}
          onCancel={() => setPendingFile(null)}
        />

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.25rem',
          }}
        >
          <h2 id={titleId} style={{ fontSize: '1.4rem', margin: 0 }}>
            Ajustes
          </h2>
          <button
            onClick={() => onCloseRef.current()}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '0.2rem',
            }}
            aria-label="Cerrar"
          >
            <IconClose size={20} />
          </button>
        </div>

        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: '1rem' }}>
          Clave de DeepSeek. Se guarda solo en este equipo para evaluar el XP de tus tareas.
        </p>

        <div className="form-group">
          <label htmlFor="deepseek-key">Clave de API</label>
          <input
            id="deepseek-key"
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="sk-..."
            onKeyDown={(e) => {
              if (e.key === 'Enter' && key.trim() && !saving) save();
            }}
          />
        </div>

        <button
          className="btn"
          onClick={save}
          disabled={saving || !key.trim()}
          style={{ width: '100%', marginBottom: '1.5rem' }}
        >
          {saving ? 'Guardando...' : 'Guardar clave'}
        </button>

        <div
          style={{
            borderTop: '1px dashed var(--divider-dash)',
            paddingTop: '1.25rem',
            marginBottom: '1.5rem',
          }}
        >
          <h3 style={{ fontSize: '1.1rem', margin: '0 0 0.4rem 0' }}>Audio & Efectos CS2</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1rem' }}>
            Ajusta cuánto dura el giro del carrete y el volumen maestro de todos los efectos
            sonoros.
          </p>

          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="master-volume"
              style={{ display: 'flex', justifyContent: 'space-between' }}
            >
              <span>Volumen Master</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)' }}>
                {Math.round(volume * 100)}%
              </span>
            </label>
            <input
              id="master-volume"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => {
                const val = Number(e.target.value);
                setVolume(val);
                soundFX.setVolume(val);
                soundFX.playClick();
              }}
              style={{ width: '100%', cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
            />
          </div>

          <div className="form-group">
            <label htmlFor="sound-spin">Giro (ms)</label>
            <input
              id="sound-spin"
              type="number"
              min="500"
              max="30000"
              step="100"
              value={spinDurationMs}
              onChange={(e) => setSpinDurationMs(e.target.value)}
            />
          </div>

          <button
            className="btn"
            style={{ width: '100%' }}
            onClick={saveSound}
            disabled={savingSound}
          >
            {savingSound ? 'Guardando...' : 'Guardar giro'}
          </button>
        </div>

        <div
          style={{
            borderTop: '1px dashed var(--divider-dash)',
            paddingTop: '1.25rem',
            marginBottom: '1.5rem',
          }}
        >
          <h3 style={{ fontSize: '1.1rem', margin: '0 0 0.4rem 0' }}>Economía de cofres</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1rem' }}>
            La llave se cobra en cada apertura, además del precio de la caja. La tasa de venta
            define el porcentaje del valor de mercado devuelto al vender (1.0 = 100%, 1 USD = 1 XP /
            100 centavos).
          </p>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="sell-rate">Tasa de venta (0 a 1)</label>
              <input
                id="sell-rate"
                type="number"
                min="0"
                max="1"
                step="0.05"
                value={sellRate}
                onChange={(e) => setSellRate(e.target.value)}
              />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="key-cost">Llave (XP)</label>
              <input
                id="key-cost"
                type="number"
                min="0.01"
                step="0.01"
                value={keyCostXp}
                onChange={(e) => setKeyCostXp(e.target.value)}
              />
            </div>
          </div>

          <button
            className="btn"
            style={{ width: '100%' }}
            onClick={saveEconomy}
            disabled={savingEconomy}
          >
            {savingEconomy ? 'Guardando...' : 'Guardar economía'}
          </button>
        </div>

        <div style={{ borderTop: '1px dashed var(--divider-dash)', paddingTop: '1.25rem' }}>
          <h3 style={{ fontSize: '1.1rem', margin: '0 0 0.4rem 0' }}>Respaldo de datos</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1rem' }}>
            Descarga una copia completa de tus datos o restaura un respaldo previamente guardado.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <a
              href="/api/backup"
              download
              className="btn btn-secondary"
              style={{ width: '100%', textDecoration: 'none' }}
              onClick={() => soundFX.playClick()}
            >
              <IconDownload size={16} /> Descargar respaldo
            </a>

            <input
              type="file"
              ref={fileInputRef}
              accept="application/json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />

            <button
              className="btn btn-secondary"
              style={{ width: '100%' }}
              onClick={() => {
                soundFX.playClick();
                fileInputRef.current?.click();
              }}
              disabled={restoring}
            >
              <IconUpload size={16} /> {restoring ? 'Restaurando...' : 'Restaurar respaldo'}
            </button>
          </div>
        </div>

        <div style={{ borderTop: '1px dashed var(--divider-dash)', paddingTop: '1.25rem' }}>
          <h3 style={{ fontSize: '1.1rem', margin: '0 0 0.4rem 0' }}>Mantenimiento SQLite</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '0.8rem' }}>
            Ejecuta VACUUM y optimización de índices para desfragmentar y acelerar el rendimiento
            local.
          </p>

          <button
            className="btn btn-secondary"
            style={{ width: '100%' }}
            onClick={async () => {
              soundFX.playClick();
              setOptimizing(true);
              setOptimizeMsg('');
              setError('');
              try {
                const res = await fetch('/api/maintenance/vacuum', { method: 'POST' });
                const data = await res.json();
                if (data.ok) {
                  soundFX.playTaskComplete();
                  setOptimizeMsg(data.message ?? 'Base de datos optimizada.');
                } else {
                  setError(data.error ?? 'Error en optimización');
                }
              } catch {
                setError('No se pudo optimizar la base de datos.');
              } finally {
                setOptimizing(false);
              }
            }}
            disabled={optimizing}
          >
            {optimizing ? 'Optimizando índices y páginas...' : 'Optimizar base de datos (VACUUM)'}
          </button>
          {optimizeMsg && (
            <p
              style={{
                color: 'var(--accent-primary)',
                fontSize: '0.85rem',
                marginTop: '0.5rem',
                marginBottom: 0,
              }}
            >
              {optimizeMsg}
            </p>
          )}
        </div>

        {error && (
          <p style={{ color: '#b3452f', fontSize: '0.85rem', marginTop: '1rem', marginBottom: 0 }}>
            {error}
          </p>
        )}

        <div
          style={{
            marginTop: '1.5rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.8rem',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <IconLogo size={20} />
            <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>LuckHelx</span>
          </div>
          <span style={{ fontFamily: 'var(--font-mono)' }}>
            {(update.data?.current ?? update.current)
              ? `v${update.data?.current ?? update.current}`
              : '—'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '1rem' }}>
          <p
            role="status"
            aria-live="polite"
            style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}
          >
            {update.state === 'checking' && 'Buscando…'}
            {update.state === 'error' && 'No se pudo consultar GitHub.'}
            {update.state === 'done' &&
              update.data?.status === 'same' &&
              `Estás al día (v${update.data.current}).`}
            {update.state === 'done' &&
              update.data?.status === 'older' &&
              'Tu versión es más nueva que la publicada.'}
            {update.state === 'done' &&
              update.data?.status === 'newer' &&
              `Hay una versión nueva: v${update.data.latest}.`}
          </p>
          {update.state === 'done' && update.data?.status === 'newer' && (
            <a
              href={update.data.assetUrl ?? update.data.releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
              style={{ width: '100%', textDecoration: 'none', minHeight: '44px' }}
            >
              {update.data.assetUrl ? `Descargar v${update.data.latest}` : 'Ver release'}
            </a>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              width: '100%',
              minHeight: '44px',
              opacity: update.state === 'checking' ? 0.5 : 1,
              cursor: update.state === 'checking' ? 'not-allowed' : 'pointer',
            }}
            aria-disabled={update.state === 'checking'}
            onClick={() => {
              if (update.state === 'checking') return;
              soundFX.playClick();
              checkUpdate(true);
            }}
          >
            {update.state === 'error' ? 'Reintentar' : 'Buscar actualizaciones'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
