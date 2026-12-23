import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { resolveOptions, unitPrice } from '../shared/pricing';
import { isPresentation, presentationApi } from './presentation';

export async function api<T = any>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  if (isPresentation()) return await presentationApi(path, body ?? {}, method) as T;
  const res = await fetch('/api' + path, { method, headers: body === undefined && method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
    .catch(() => { throw new Error('Cannot reach the café right now. Check your connection.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Request failed');
  return data as T;
}

export function navigate(to: string) {
  history.pushState(null, '', to);
  dispatchEvent(new PopStateEvent('popstate'));
  scrollTo(0, 0);
}
export function usePath() {
  const [path, setPath] = useState(location.pathname + location.search);
  useEffect(() => {
    const on = () => setPath(location.pathname + location.search);
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  return new URL(path, location.origin);
}
export function Link({ to, children, ...rest }: { to: string; children: ReactNode; [k: string]: any }) {
  return <a href={to} {...rest} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); rest.onClick?.(); navigate(to); }}>{children}</a>;
}

/** Fetch with loading / error state. `reload()` refetches without flashing the spinner. */
export function useLoad<T>(path: string | null) {
  const [state, set] = useState<{ data: T | null; error: string }>({ data: null, error: '' });
  const [tick, setTick] = useState(0);
  const last = useRef(path);
  useEffect(() => {
    if (!path) return;
    let live = true;
    if (last.current !== path) { last.current = path; set({ data: null, error: '' }); }
    api<T>(path).then((data) => live && set({ data, error: '' })).catch((e) => live && set((s) => ({ ...s, error: e.message })));
    return () => { live = false; };
  }, [path, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}
export function useEvents(url: string | null, onEvent: (e: any) => void) {
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!url) return;
    if (isPresentation()) { setLive(true); return; }
    const source = new EventSource(url);
    // Refetch on every (re)connect so nothing missed while offline is lost.
    source.onopen = () => { setLive(true); handler.current({ type: 'open' }); };
    source.onerror = () => setLive(false);
    source.onmessage = (m) => handler.current(JSON.parse(m.data));
    return () => source.close();
  }, [url]);
  return live;
}

export type CartLine = { key: string; productId: number; optionIds: number[]; qty: number };
export const Store = createContext<any>(null);
export const useStore = () => useContext(Store) as {
  catalog: any; user: any; cart: CartLine[]; favorites: number[];
  setCart: (fn: (c: CartLine[]) => CartLine[]) => void;
  addToCart: (productId: number, optionIds: number[], qty?: number) => void;
  toggleFavorite: (id: number) => void;
  setUser: (u: any) => void; refresh: () => void;
  toast: (message: string) => void; openProduct: (id: number) => void; openCart: () => void;
};

export function useStored<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => { try { return JSON.parse(localStorage.getItem(key)!) ?? initial; } catch { return initial; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } }, [key, value]);
  return [value, set] as const;
}

/** Turns stored cart lines into display rows priced from the live menu. */
export function priceCart(catalog: any, cart: CartLine[]) {
  const rows = cart.map((line) => {
    const product = catalog.products.find((p: any) => p.id === line.productId);
    let chosen: any[] = [], ok = Boolean(product?.available);
    if (product) try { chosen = resolveOptions(product.options, line.optionIds); } catch { ok = false; }
    const unit = product ? unitPrice(product.price, chosen) : 0;
    return { ...line, product, ok, unit, total: unit * line.qty, summary: chosen.filter((o) => !['None'].includes(o.name)).map((o) => o.name).join(' · ') };
  });
  return { rows, subtotal: rows.reduce((s, r) => s + (r.ok ? r.total : 0), 0), count: cart.reduce((s, l) => s + l.qty, 0) };
}

export function Picture({ product, className = '' }: { product: any; className?: string }) {
  const photoKeys = ['espresso', 'cortado', 'black', 'latte', 'flatwhite', 'coldbrew',
    'cappuccino', 'matcha', 'strawmatcha', 'hibiscus', 'yuzu', 'cheesecake',
    'tiramisu', 'croissant', 'bun', 'cookie', 'avotoast', 'sandwich', 'bowl'];
  const src = product?.imageUrl || (photoKeys.includes(product?.art) ? `/images/photos/${product.art}.webp` : '');
  return src
    ? <img src={src} alt={product.name} loading="lazy" decoding="async" className={'object-cover ' + className} />
    : <span className={'grid place-items-center bg-cream text-sm text-muted ' + className}>Photo unavailable</span>;
}

export function Modal({ label, onClose, className = 'modal', children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }, []);
  return (
    <dialog ref={ref} aria-label={label} className={className} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      {children}
    </dialog>
  );
}

export function Stepper({ value, onChange, label, min = 1 }: { value: number; onChange: (n: number) => void; label: string; min?: number }) {
  return (
    <div className="inline-flex items-center rounded-full border border-line" role="group" aria-label={`Quantity of ${label}`}>
      <button type="button" className="size-10 text-lg disabled:opacity-30" aria-label="Decrease quantity" disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <span className="w-7 text-center text-sm font-semibold" aria-live="polite">{value}</span>
      <button type="button" className="size-10 text-lg disabled:opacity-30" aria-label="Increase quantity" disabled={value >= 20} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export const Spinner = () => <div className="flex justify-center p-12" role="status"><span className="size-8 animate-spin rounded-full border-3 border-line border-t-accent" /><span className="sr-only">Loading</span></div>;
export const ErrorNote = ({ children, retry }: { children: ReactNode; retry?: () => void }) => children
  ? <p role="alert" className="rounded-xl border border-highlight/40 bg-highlight/10 px-4 py-3 text-sm text-highlight-ink">{children} {retry && <button type="button" className="underline" onClick={retry}>Try again</button>}</p> : null;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="rounded-3xl border border-dashed border-line px-6 py-12 text-center"><h3 className="text-xl">{title}</h3><div className="mt-2 text-sm text-muted">{children}</div></div>;

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}</label>;
}

/** Runs an async action once at a time and surfaces its error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const run = async (fn: () => Promise<unknown>) => {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError('');
    try { await fn(); return true; }
    catch (e: any) { setError(e.message); return false; }
    finally { lock.current = false; setBusy(false); }
  };
  return { busy, error, run, setError };
}

export const formData = (e: any) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const todayIST = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
