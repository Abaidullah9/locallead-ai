import { clsx } from 'clsx';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface ToastApi {
  push: (kind: ToastKind, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback((kind: ToastKind, title: string, message?: string) => {
    const id = nextId.current++;
    setItems((current) => [...current.slice(-3), { id, kind, title, message }]);
    window.setTimeout(() => remove(id), kind === 'error' ? 7000 : 4500);
  }, [remove]);

  const api = useMemo<ToastApi>(
    () => ({
      push,
      success: (title, message) => push('success', title, message),
      error: (title, message) => push('error', title, message),
      info: (title, message) => push('info', title, message),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onClose={() => remove(item.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 10);
    return () => window.clearTimeout(timer);
  }, []);

  const Icon = item.kind === 'success' ? CheckCircle2 : item.kind === 'error' ? AlertTriangle : Info;
  const tone =
    item.kind === 'success' ? 'text-[#7be8ab]' : item.kind === 'error' ? 'text-[#ff8b8b]' : 'text-info';

  return (
    <div
      className={clsx(
        'pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-[#101319] p-3.5 shadow-lift transition-all duration-300',
        visible ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
      )}
      role="status"
    >
      <Icon size={17} className={clsx('mt-0.5 shrink-0', tone)} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-snug text-[#eef0f4]">{item.title}</p>
        {item.message && <p className="mt-0.5 text-[12px] leading-relaxed text-fog">{item.message}</p>}
      </div>
      <button onClick={onClose} className="rounded p-0.5 text-[#5d6472] hover:text-white" aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>
  );
}
