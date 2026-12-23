import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, Empty, ErrorNote, Link, navigate, priceCart, Spinner, Store, useEvents, useLoad, usePath, useStore, useStored, type CartLine } from './lib';
import { AccountPage, AuthForm, ReservePage } from './pages/account';
import { CartDrawer, CartPage } from './pages/cart';
import { HomePage } from './pages/home';
import { KitchenPage } from './pages/kitchen';
import { OwnerPage } from './pages/owner';
import { MenuPage, ProductModal } from './pages/menu';
import { CheckoutPage, TrackPage } from './pages/order';
import { TeamPreview } from './pages/team-preview';

function Header({ count, onCart, fallback }: { count: number; onCart: () => void; fallback: string }) {
  const [choice, setChoice] = useStored<string | null>('bb-theme-choice', null);
  const theme = choice ?? fallback;
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <HeaderBar theme={theme} onTheme={() => setChoice(theme === 'dark' ? 'light' : 'dark')} count={count} onCart={onCart} />;
}

function HeaderBar({ theme, onTheme, count, onCart }: any) {
  const url = usePath();
  const { catalog, user } = useStore();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
      <div className="wrap flex h-16 items-center gap-2 sm:gap-6">
        <Brand />
        <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm font-medium sm:gap-2">
          {[['/menu', 'Menu'], ['/reserve', 'Reserve'], ['/account', 'Account']].map(([to, label]) => (
            <Link key={to} to={to!} aria-current={url.pathname === to ? 'page' : undefined} className={'hidden rounded-full px-3 py-2 hover:bg-cream sm:flex sm:items-center sm:gap-2 ' + (url.pathname === to ? 'bg-cream' : '')}>
              {to === '/account' && <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6" strokeLinecap="round"/></svg>}
              {to === '/account' && user ? user.name.split(' ')[0] : label}
            </Link>
          ))}
          {catalog.preview && <Link to="/staff" className="hidden rounded-full px-3 py-2 hover:bg-cream sm:block">Team demo</Link>}
          <button type="button" onClick={onTheme} className={'hanging-bulb ' + (theme === 'dark' ? 'bulb-down' : '')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} aria-pressed={theme === 'dark'} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            <svg viewBox="0 0 48 64" aria-hidden="true" className="bulb-art">
              <line className="bulb-wire" x1="24" y1="0" x2="24" y2="15" stroke="currentColor" strokeWidth="2" />
              <g className="bulb-drop">
                <path d="M19 15h10v5H19z" fill="#856447" />
                <path d="M19 19h10v4H19z" fill="#aa8053" />
                <path className="bulb-glass" d="M24 22c-7 0-12 5-12 11 0 5 3 8 6 11 2 2 2 4 2 5h8c0-2 0-3 2-5 4-4 6-7 6-11 0-6-5-11-12-11Z" />
                <path d="m19 33 4 7 2-7 4 1-4 8v6" fill="none" stroke="#a36932" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 31c1-3 3-5 6-6" stroke="#fff4d5" strokeWidth="2" strokeLinecap="round" fill="none" />
                <path d="M21 50h6" stroke="#856447" strokeWidth="2" strokeLinecap="round" />
              </g>
            </svg>
          </button>
          <button type="button" onClick={onCart} className="btn-dark btn-sm" aria-label={`Cart, ${count} items`}>Cart <span className="grid min-w-5 place-items-center rounded-full bg-bg px-1 text-ink">{count}</span></button>
        </nav>
      </div>
      <nav aria-label="Mobile" className="flex justify-around border-t border-line text-sm font-medium sm:hidden">
        {[['/', 'Home'], ['/menu', 'Menu'], ['/reserve', 'Reserve'], ['/account', 'Account']].map(([to, label]) => <Link key={to} to={to!} className={'min-w-0 truncate px-3 py-2.5 ' + (url.pathname === to ? 'text-accent-ink font-semibold' : '')}>{to === '/account' && user ? user.name.split(' ')[0] : label}</Link>)}
      </nav>
    </header>
  );
}

function Brand() {
  return <Store.Consumer>{({ catalog }: any) => (
    <Link to="/" className="flex min-w-0 items-center gap-2.5">
      {catalog.settings.logoUrl ? <img src={catalog.settings.logoUrl} alt="" className="size-9 rounded-full object-cover" /> :
        <svg viewBox="0 0 32 32" className="size-9 shrink-0" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="var(--accent)" /><path d="M16 6c7 5 7 15 0 20-7-5-7-15 0-20z" fill="#faf6ee" /><path d="M16 11v15" stroke="var(--accent)" strokeWidth="1.5" /></svg>}
      <span className="truncate font-display text-lg font-semibold">{catalog.settings.name}</span>
    </Link>
  )}</Store.Consumer>;
}

function Footer({ settings, preview }: { settings: any; preview?: boolean }) {
  return (
    <footer className="mt-24 border-t border-line bg-cream">
      <div className="wrap grid gap-8 py-12 text-sm sm:grid-cols-3">
        <div><p className="font-display text-xl">{settings.name}</p><p className="mt-2 text-muted">{settings.tagline}.</p></div>
        <nav aria-label="Footer" className="flex flex-col items-start gap-2"><Link to="/menu">Menu</Link><Link to="/reserve">Reserve a table</Link><Link to="/account">Your account</Link><Link to="/staff">{preview ? 'Team dashboards' : 'Staff sign in'}</Link><a href="/photo-credits.html">Photo credits</a></nav>
        <div className="flex flex-col items-start gap-2">
          {[['instagram', 'Instagram'], ['facebook', 'Facebook'], ['x', 'X']].filter(([k]) => settings[k!]).map(([k, l]) => <a key={k} href={settings[k!]} target="_blank" rel="noreferrer">{l} ↗</a>)}
          <p className="text-muted">{settings.phone}</p>
        </div>
      </div>
      <p className="wrap border-t border-line py-5 text-xs text-muted">© {new Date().getFullYear()} {settings.name}</p>
    </footer>
  );
}

function App() {
  const url = usePath();
  const catalog = useLoad<any>('/catalog');
  const me = useLoad<any>('/me');
  const [cart, setCart] = useStored<CartLine[]>('bb-cart', []);
  const [favorites, setFavorites] = useStored<number[]>('bb-favorites', []);
  const [user, setUser] = useState<any>(undefined);
  const [toast, setToast] = useState('');
  const [product, setProduct] = useState<number | null>(null);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => { if (me.data) setUser(me.data.user); else if (me.error) setUser(null); }, [me.data, me.error]);
  useEffect(() => {
    const table = Number(url.searchParams.get('table'));
    if (table && catalog.data?.tables.some((t: any) => t.id === table)) {
      try { sessionStorage.setItem('bb-dine-table', String(table)); } catch { /* storage unavailable */ }
    }
  }, [url.href, catalog.data]);
  // Account favourites win once signed in; guest picks are merged on sign-in.
  useEffect(() => {
    if (!user) return;
    api('/me/favorites', { merge: favorites }).then((r) => setFavorites(r.ids)).catch(() => {});
  }, [user?.id]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t); }, [toast]);
  const staffArea = /^\/(staff|kitchen|owner)/.test(url.pathname);
  useEffect(() => {
    if (!catalog.data?.preview || staffArea) return;
    const timer = setInterval(catalog.reload, 10000);
    return () => clearInterval(timer);
  }, [Boolean(catalog.data?.preview), staffArea]);
  useEvents(catalog.data && !staffArea ? '/api/events/menu' : null, (e) => { if (e.type !== 'open') catalog.reload(); });

  const settings = catalog.data?.settings;
  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    root.style.setProperty('--accent', settings.accent);
    root.style.setProperty('--highlight', settings.highlight);
    document.title = settings.name;
  }, [settings]);

  const addToCart = useCallback((productId: number, optionIds: number[], qty = 1) => {
    const key = `${productId}:${[...optionIds].sort((a, b) => a - b).join(',')}`;
    setCart((c) => c.some((l) => l.key === key) ? c.map((l) => l.key === key ? { ...l, qty: Math.min(20, l.qty + qty) } : l) : [...c, { key, productId, optionIds, qty }]);
    setToast('Added to your cart');
  }, [setCart]);

  if (!catalog.data) return <div className="wrap py-20">{catalog.error ? <ErrorNote retry={catalog.reload}>{catalog.error}</ErrorNote> : <Spinner />}</div>;

  const toggleFavorite = (id: number) => {
    const on = !favorites.includes(id);
    setFavorites((f) => on ? [...f, id] : f.filter((x) => x !== id));
    setToast(on ? 'Saved to favourites' : 'Removed from favourites');
    if (user) api('/me/favorites', { id, on }).catch((e) => setToast(e.message));
  };
  const store = {
    catalog: catalog.data, user, setUser, cart, setCart, favorites, addToCart, toggleFavorite,
    refresh: catalog.reload, toast: setToast, openProduct: setProduct, openCart: () => setDrawer(true),
  };
  const path = url.pathname;
  const page = path === '/' ? <HomePage /> : path === '/menu' ? <MenuPage /> : path === '/cart' ? <CartPage />
    : path === '/checkout' ? <CheckoutPage /> : path === '/account' ? <AccountPage /> : path === '/reserve' ? <ReservePage />
    : path.startsWith('/order/') ? <TrackPage key={path} number={decodeURIComponent(path.slice(7))} />
    : <div className="wrap py-16"><Empty title="Page not found"><Link to="/" className="btn-primary mt-3">Back home</Link></Empty></div>;

  const toaster = (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center">
      {toast && <span className="rounded-full bg-ink px-5 py-3 text-sm font-medium text-bg shadow-xl">{toast}</span>}
    </div>
  );
  if (staffArea) return <Store.Provider value={store}><StaffArea path={path} />{toaster}</Store.Provider>;

  return (
    <Store.Provider value={store}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-3">Skip to content</a>
      <Header count={priceCart(catalog.data, cart).count} onCart={() => setDrawer(true)} fallback={catalog.data.settings.defaultTheme} />
      <main id="main" key={path} className="page-enter">{page}</main>
      {cart.length > 0 && !['/cart', '/checkout'].includes(path) && <button type="button" className="mobile-cart btn-dark sm:hidden" onClick={() => setDrawer(true)}>View cart · {priceCart(catalog.data, cart).count}</button>}
      <Footer settings={catalog.data.settings} preview={catalog.data.preview} />
      {product !== null && <ProductModal id={product} onClose={() => setProduct(null)} />}
      {drawer && <CartDrawer onClose={() => setDrawer(false)} />}
      {toaster}
    </Store.Provider>
  );
}

/** Team screens. The server enforces roles; this only decides what to show. */
function StaffArea({ path }: { path: string }) {
  const { user, setUser, catalog } = useStore();
  if (catalog.preview) {
    if (path.startsWith('/owner')) return <TeamPreview owner />;
    if (path.startsWith('/kitchen')) return <TeamPreview />;
    return <main className="wrap max-w-2xl py-12">
      <p className="eyebrow">Local café workspace</p><h1 className="mt-2 text-4xl">Team dashboards</h1>
      <p className="mt-3 text-sm text-muted">Choose a demo workspace to explore the café workflow.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link to="/kitchen" className="card p-6"><h2 className="text-xl">Chef / staff</h2><p className="mt-2 text-sm text-muted">Manage incoming orders and preparation.</p></Link>
        <Link to="/owner" className="card p-6"><h2 className="text-xl">Owner</h2><p className="mt-2 text-sm text-muted">Review sales, bookings and menu availability.</p></Link>
      </div>
      <Link to="/" className="btn-ghost mt-6">Back to customer site</Link>
    </main>;
  }
  if (user === undefined) return <Spinner />;
  if (!user || user.role === 'customer') return (
    <div className="wrap py-16">
      {user && <p className="mb-4 text-center text-sm text-highlight-ink">That account has no team access. Sign in with a team account.</p>}
      <AuthForm title="Team sign in" allowRegister={false} onDone={(u) => { setUser(u); if (path === '/staff') navigate(u.role === 'owner' ? '/owner' : u.role === 'staff' ? '/kitchen' : '/staff'); }} />
      <p className="mt-6 text-center text-sm"><Link to="/" className="underline">Back to the café site</Link></p>
    </div>
  );
  if (path.startsWith('/owner')) return user.role === 'owner' ? <OwnerPage />
    : <div className="wrap py-16"><Empty title="Owners only"><Link to="/kitchen" className="btn-primary mt-3">Go to the kitchen screen</Link></Empty></div>;
  return <KitchenPage />;
}

createRoot(document.getElementById('root')!).render(<App />);
