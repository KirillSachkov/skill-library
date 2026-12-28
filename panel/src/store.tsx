// One state for the whole panel: it is read again after every action and when the tab returns.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { call, NoKey, ping } from './api';
import { L, setLang } from './i18n';
import { pending } from './model';
import type { State } from './types';

export type Toast = { text: string; bad?: boolean; label?: string; run?: () => void };
type Store = {
  s: State; busy: string | null; uncounted: string | null; path: string[]; go: (...path: string[]) => void; refresh: () => Promise<State>;
  // Runs an action, reads the state again and says what happened. Returns null after an error.
  act: <T = Record<string, never>>(action: string, data?: object, say?: string | ((r: T) => string | null)) => Promise<T | null>;
  // For a window that shows the answer itself: throws the error, reads the state again when something could have changed.
  ask: <T>(action: string, data?: object, changes?: boolean) => Promise<T>;
  say: (toast: Toast) => void; dialog: ReactNode; open: (dialog: ReactNode) => void; close: () => void;
};
const Context = createContext<Store>(null!);
export const useStore = () => useContext(Context);

const parts = () => (location.hash.startsWith('#/') ? location.hash.slice(2).split('/').filter(Boolean).map(decodeURIComponent) : []);

export function Provider({ children, empty }: { children: ReactNode; empty: (why: 'load' | 'key' | string) => ReactNode }) {
  const [s, setState] = useState<State | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [path, setPath] = useState(parts);
  // Why the loads of skills could not be counted.
  const [uncounted, setUncounted] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [dialog, setDialog] = useState<ReactNode>(null);
  const timer = useRef(0);

  const go = useCallback((...next: string[]) => {
    location.hash = '#/' + next.map(encodeURIComponent).join('/');
  }, []);
  const say = useCallback((next: Toast) => {
    setToast(next);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), next.bad ? 12000 : Math.max(6000, next.text.length * 90));
  }, []);
  const failed = useCallback((e: unknown) => {
    if (e instanceof NoKey) setProblem(e.message);
    else say({ text: (e as Error).message, bad: true });
  }, [say]);
  const refresh = useCallback(async () => {
    const next = await call<State>('state');
    setLang(next.lang);
    setState(next);
    setProblem(null);
    return next;
  }, []);

  useEffect(() => {
    // The logs are read after the page is shown; without them the rest still works.
    refresh().then(() => void call('usage').then(refresh).catch(e => (e instanceof NoKey ? failed(e) : setUncounted((e as Error).message))), e => setProblem((e as Error).message));
    const moved = () => {
      setPath(parts());
      setDialog(null);
      document.querySelector('main')?.scrollTo(0, 0);
    };
    const back = () => document.visibilityState === 'visible' && refresh().catch(failed);
    addEventListener('hashchange', moved);
    document.addEventListener('visibilitychange', back);
    const alive = setInterval(ping, 5 * 60000);
    return () => {
      removeEventListener('hashchange', moved);
      document.removeEventListener('visibilitychange', back);
      clearInterval(alive);
    };
  }, [refresh, failed]);

  const act = useCallback<Store['act']>(async (action, data = {}, text) => {
    setBusy(action);
    try {
      const result = await call<any>(action, data);
      if (action === 'leave') {
        setProblem('left');
        return result;
      }
      const next = await refresh();
      const line = typeof text === 'function' ? text(result) : text;
      const left = pending(next).length;
      if (line) say({ text: line, ...(left && action !== 'sync' ? { label: L(`Sync: ${left}`, `Синхронизировать: ${left}`), run: () => go('sync') } : {}) });
      return result;
    } catch (e) {
      failed(e);
      return null;
    } finally {
      setBusy(null);
    }
  }, [failed, go, refresh, say]);

  const ask = useCallback<Store['ask']>(async (action, data = {}, changes) => {
    setBusy(action);
    try {
      return await call<any>(action, data);
    } catch (e) {
      if (e instanceof NoKey) setProblem(e.message);
      throw e;
    } finally {
      if (changes) await refresh().catch(failed);
      setBusy(null);
    }
  }, [failed, refresh]);

  const store = useMemo(() => ({ s: s!, busy, uncounted, path, go, refresh, act, ask, say, dialog, open: setDialog, close: () => setDialog(null) }), [s, busy, uncounted, path, go, refresh, act, ask, say, dialog]);
  if (problem || !s) return <>{empty(problem ?? 'load')}</>;
  return (
    <Context.Provider value={store}>
      {children}
      {dialog}
      {toast && !dialog && (
        <div className={`toast ${toast.bad ? 'bad' : ''}`} role={toast.bad ? 'alert' : 'status'}>
          <span>{toast.text}</span>
          {toast.label && <button className="btn small primary" onClick={() => (setToast(null), toast.run?.())}>{toast.label}</button>}
          {toast.bad && <button className="btn small" onClick={() => setToast(null)}>{L('Close', 'Закрыть')}</button>}
        </div>
      )}
    </Context.Provider>
  );
}
