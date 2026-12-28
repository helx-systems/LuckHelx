'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { latestRequest } from '@/lib/latest-request';
import { calculateStreakFromDates } from '@/lib/streak';
import type { TaskRow } from '@/lib/tasks-store';

export interface AppState {
  xpBalance: number;
  tasks: TaskRow[];
  completions: { completed_at: string; status: string }[];
  redemptionCount: number;
}

interface AppStateContextValue {
  /** Null hasta la primera respuesta buena. Un fallo no lo pisa: `failed` avisa aparte. */
  state: AppState | null;
  failed: boolean;
  /** Null igual que `state`: sin datos no se muestra una racha de 0. */
  streak: number | null;
  /** Cada pagina lo llama al cargar y despues de todo lo que mueva XP. */
  refresh: () => Promise<void>;
  /** Cambia cuando algo de fuera de la pagina (Ajustes, Pomodoro) dejo viejos sus datos. */
  dataVersion: number;
  invalidate: () => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [failed, setFailed] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [refresh] = useState(() =>
    latestRequest<AppState>(
      async () => {
        const res = await fetch('/api/state');
        if (!res.ok) throw new Error(`state request failed: ${res.status}`);
        return res.json();
      },
      { value: setState, failed: setFailed }
    )
  );
  const invalidate = useCallback(() => {
    refresh();
    setDataVersion((v) => v + 1);
  }, [refresh]);

  const value = useMemo(
    () => ({
      state,
      failed,
      streak: state ? calculateStreakFromDates(state.completions.map((c) => c.completed_at)) : null,
      refresh,
      dataVersion,
      invalidate,
      settingsOpen,
      setSettingsOpen,
    }),
    [state, failed, refresh, dataVersion, invalidate, settingsOpen]
  );
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateContextValue {
  const value = useContext(AppStateContext);
  if (!value) throw new Error('useAppState needs AppStateProvider');
  return value;
}
