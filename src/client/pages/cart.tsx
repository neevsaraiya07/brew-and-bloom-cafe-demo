import { rupees, totals } from '../../shared/pricing';
import { Empty, Link, Modal, navigate, Picture, priceCart, Stepper, useStore } from '../lib';

export function CartLines() {
  const { catalog, cart, setCart } = useStore();
  const { rows } = priceCart(catalog, cart);
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.key} className="flex gap-3 py-4">
          <Picture product={r.product} className="size-18 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2"><h3 className="text-base">{r.product?.name ?? 'Item no longer on the menu'}</h3><span className="text-sm font-semibold">{rupees(r.total)}</span></div>
            <p className="text-xs text-muted">{r.summary}</p>
            {!r.ok && <p className="text-xs font-semibold text-highlight-ink">Unavailable. Remove it to check out.</p>}
            <div className="mt-2 flex items-center justify-between">
              <Stepper value={r.qty} label={r.product?.name ?? 'item'} onChange={(qty) => setCart((c) => c.map((l) => l.key === r.key ? { ...l, qty } : l))} />
              <button type="button" className="text-xs font-semibold text-muted underline" onClick={() => setCart((c) => c.filter((l) => l.key !== r.key))}>Remove<span className="sr-only"> {r.product?.name}</span></button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CartDrawer({ onClose }: { onClose: () => void }) {
  const { catalog, cart } = useStore();
  const { subtotal, rows } = priceCart(catalog, cart);
  const go = (to: string) => { onClose(); navigate(to); };
  return (
    <Modal label="Your cart" onClose={onClose} className="drawer">
      <div className="flex h-dvh flex-col">
        <div className="flex items-center justify-between border-b border-line px-5 py-4"><h2 className="text-2xl">Your cart</h2><button type="button" onClick={onClose} aria-label="Close cart" className="size-10 text-2xl">×</button></div>
        <div className="flex-1 overflow-y-auto px-5">
          {cart.length ? <CartLines /> : <div className="py-6"><Empty title="Your cup is empty"><button type="button" className="btn-primary mt-3" onClick={() => go('/menu')}>Browse the menu</button></Empty></div>}
        </div>
        {cart.length > 0 && (
          <div className="space-y-3 border-t border-line p-5">
            <div className="flex justify-between font-semibold"><span>Subtotal</span><span>{rupees(subtotal)}</span></div>
            <p className="text-xs text-muted">Tax and discounts are shown at checkout.</p>
            <button type="button" className="btn-primary w-full" disabled={rows.some((r) => !r.ok)} onClick={() => go('/checkout')}>Checkout</button>
            <button type="button" className="btn-ghost w-full" onClick={() => go('/cart')}>View full cart</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function CartPage() {
  const { catalog, cart, setCart } = useStore();
  const { subtotal, rows } = priceCart(catalog, cart);
  const t = totals(subtotal, 0, 0, catalog.settings.taxPercent);
  if (!cart.length) return <div className="wrap py-16"><Empty title="Your cart is empty"><Link to="/menu" className="btn-primary mt-3">Browse the menu</Link></Empty></div>;
  return (
    <div className="wrap py-10">
      <h1 className="text-4xl">Your cart</h1>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="card px-5"><CartLines /><div className="flex justify-between border-t border-line py-4 text-sm"><Link to="/menu" className="font-semibold underline">Add more</Link><button type="button" className="text-muted underline" onClick={() => setCart(() => [])}>Empty cart</button></div></div>
        <div className="card space-y-3 p-6">
          <h2 className="text-xl">Summary</h2>
          <div className="flex justify-between text-sm"><span>Subtotal</span><span>{rupees(t.subtotal)}</span></div>
          <div className="flex justify-between text-sm"><span>GST ({catalog.settings.taxPercent}%)</span><span>{rupees(t.tax)}</span></div>
          <div className="flex justify-between border-t border-line pt-3 text-lg font-semibold"><span>Total</span><span>{rupees(t.total)}</span></div>
          <button type="button" className="btn-primary w-full" disabled={rows.some((r) => !r.ok)} onClick={() => navigate('/checkout')}>Continue to checkout</button>
          <p className="text-xs text-muted">Have a code? Add it at checkout.</p>
        </div>
      </div>
    </div>
  );
}
