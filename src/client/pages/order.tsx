import { useEffect, useRef, useState } from 'react';
import { rupees, totals } from '../../shared/pricing';
import { api, Empty, ErrorNote, Field, formData, Link, navigate, priceCart, Spinner, useAction, useEvents, useLoad, usePath, useStore, useStored, when } from '../lib';

const methods = [['counter', 'Pay at the counter', 'UPI, card or cash when you collect'], ['cash', 'Cash', 'Keep exact change handy'], ['razorpay', 'Pay online', 'UPI, cards and netbanking via Razorpay']];

export async function payOnline(payment: any, number: string, t: string, name: string) {
  const w = window as any;
  if (!w.Razorpay) await new Promise<void>((resolve, reject) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', onload: () => resolve(), onerror: () => reject(new Error('Could not load the payment window')) });
    document.head.append(s);
  });
  await new Promise<void>((resolve, reject) => {
    new w.Razorpay({
      key: payment.keyId, order_id: payment.orderId, amount: payment.amount, currency: 'INR', name, description: `Order ${number}`,
      handler: (r: any) => api(`/orders/${number}/verify-payment`, { t, ...r }).then(() => resolve(), reject),
      modal: { ondismiss: () => reject(new Error('Payment window closed. Your order is not confirmed until payment succeeds.')) },
    }).open();
  });
}

export function CheckoutPage() {
  const { catalog, cart, setCart, user } = useStore();
  const [scannedTable] = useState(() => {
    try { return Number(sessionStorage.getItem('bb-dine-table')) || 0; } catch { return 0; }
  });
  const validTable = catalog.tables.some((t: any) => t.id === scannedTable) ? scannedTable : 0;
  const [type, setType] = useState(validTable ? 'dine-in' : 'takeaway');
  const [method, setMethod] = useState('counter');
  const [codeInput, setCodeInput] = useState('');
  const [couponCode, setCoupon] = useState('');
  const [redeem, setRedeem] = useState(false);
  const [summary, setSummary] = useState<any>(null);
  const [quoteError, setQuoteError] = useState('');
  const [points, setPoints] = useState(0);
  const [, setRecent] = useStored<any[]>('bb-orders', []);
  const requestKey = useRef(crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
  const { busy, error, run } = useAction();
  const { rows, subtotal } = priceCart(catalog, cart);
  const taxPercent = Number.isFinite(Number(catalog.settings.taxPercent)) ? Number(catalog.settings.taxPercent) : 0;
  const estimate = totals(subtotal, 0, 0, taxPercent);
  const display = summary && ['subtotal', 'discount', 'rewardDiscount', 'tax', 'total'].every(
    (key) => Number.isFinite(summary[key])
  ) ? summary : estimate;
  const items = cart.map(({ productId, optionIds, qty }) => ({ productId, optionIds, qty }));
  const { loyalty } = catalog.settings;

  useEffect(() => { if (user) api('/me/summary').then((s) => setPoints(s.points)).catch(() => {}); }, [user?.id]);
  const signature = JSON.stringify([items, couponCode, redeem, catalog.products.map((p: any) => [p.price, p.available]), catalog.settings.taxPercent]);
  useEffect(() => {
    if (!items.length) return;
    let live = true;
    setSummary(null);
    api('/quote', { items, couponCode, redeem }).then((q) => { if (live) { setSummary(q); setQuoteError(''); } })
      .catch((e) => {
        if (!live) return;
        setQuoteError(e.message);
        if (couponCode) setCoupon(''); else if (redeem) setRedeem(false); else setSummary(null);
      });
    return () => { live = false; };
  }, [signature]);

  if (!cart.length) return <div className="wrap py-16"><Empty title="Nothing to check out"><Link to="/menu" className="btn-primary mt-3">Browse the menu</Link></Empty></div>;
  if (user === undefined) return <div className="wrap py-16"><Spinner /></div>;
  if (!user) return (
    <div className="wrap py-12">
      <section className="card mx-auto max-w-md space-y-4 p-6 sm:p-8">
        <p className="eyebrow">Checkout</p>
        <h1 className="text-3xl">Sign in to place your order</h1>
        <p className="text-sm text-muted">Your cart will stay here while you sign in or create an account.</p>
        <Link to="/account?next=/checkout" className="btn-primary w-full">Sign in</Link>
        <Link to="/account?mode=register&next=/checkout" className="btn-ghost w-full">Create an account</Link>
        <Link to="/cart" className="block text-center text-sm underline">Back to cart</Link>
      </section>
    </div>
  );

  const submit = (e: any) => {
    const f = formData(e);
    run(async () => {
      const r = await api('/orders', {
        items, couponCode, redeem, requestKey: requestKey.current, expectedTotal: summary.total, type, paymentMethod: method,
        name: f.name, phone: f.phone, tableId: f.tableId ? Number(f.tableId) : null, notes: f.notes, allergyNote: f.allergyNote,
      });
      setRecent((o) => [{ number: r.number, token: r.token }, ...o.filter((x) => x.number !== r.number)].slice(0, 10));
      setCart(() => []);
      try { sessionStorage.removeItem('bb-dine-table'); } catch { /* storage unavailable */ }
      // The order exists from here on; a failed payment is retried from the tracking page.
      if (r.payment) await payOnline(r.payment, r.number, r.token, catalog.settings.name).catch((err) => alert(err.message));
      navigate(`/order/${r.number}?t=${r.token}`);
    });
  };

  return (
    <div className="wrap py-10">
      <h1 className="text-4xl">Checkout</h1>
      <form onSubmit={submit} className="mt-6 grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <section className="card space-y-4 p-5 sm:p-6">
            <h2 className="text-xl">Your details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name"><input className="field" name="name" required minLength={2} maxLength={60} defaultValue={user?.name} autoComplete="name" /></Field>
              <Field label="Phone"><input className="field" name="phone" type="tel" required pattern="\+?[0-9 ]{10,15}" title="10 to 15 digits" defaultValue={user?.phone} autoComplete="tel" /></Field>
            </div>
            <fieldset><legend className="label">How would you like it?</legend>
              <div className="flex gap-2">{[['takeaway', 'Takeaway'], ['dine-in', 'Dine-in']].map(([v, l]) => <label key={v} className={'chip cursor-pointer ' + (type === v ? 'chip-on' : '')}><input type="radio" className="sr-only" name="type" checked={type === v} onChange={() => setType(v!)} />{l}</label>)}</div>
            </fieldset>
            {type === 'dine-in' && <Field label="Table (optional)"><select name="tableId" className="field" defaultValue={validTable || ''}><option value="">I will choose when I arrive</option>{catalog.tables.map((t: any) => <option key={t.id} value={t.id}>{t.label} · seats {t.seats}</option>)}</select></Field>}
            <Field label="Allergies (shown prominently to the kitchen)"><input className="field" name="allergyNote" maxLength={300} placeholder="e.g. severe peanut allergy" /></Field>
            <Field label="Other notes"><textarea className="field" name="notes" rows={2} maxLength={300} /></Field>
          </section>
          <fieldset className="card p-5 sm:p-6">
            <legend className="sr-only">Payment method</legend>
            <h2 className="mb-3 text-xl">Payment</h2>
            <div className="space-y-2">
              {methods.filter(([v]) => v !== 'razorpay' || catalog.onlinePayments).map(([v, l, d]) => (
                <label key={v} className={'flex cursor-pointer items-center gap-3 rounded-2xl border p-4 ' + (method === v ? 'border-accent bg-accent/10' : 'border-line')}>
                  <input type="radio" name="payment" className="accent-accent" checked={method === v} onChange={() => setMethod(v!)} />
                  <span><span className="block text-sm font-semibold">{l}</span><span className="text-xs text-muted">{d}</span></span>
                </label>
              ))}
              {!catalog.onlinePayments && <p className="text-xs text-muted">Online payment is not enabled yet.</p>}
            </div>
          </fieldset>
        </div>
        <div className="card space-y-3 p-5 sm:p-6">
          <h2 className="text-xl">Order summary</h2>
          <ul className="space-y-2 border-b border-line pb-3 text-sm">
            {rows.map((r) => <li key={r.key} className="flex justify-between gap-3"><span>{r.qty} × {r.product?.name}<span className="block text-xs text-muted">{r.summary}</span></span><span>{rupees(r.total)}</span></li>)}
          </ul>
          <div className="flex gap-2">
            <input className="field uppercase" aria-label="Discount code" placeholder="Discount code" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} />
            <button type="button" className="btn-ghost" onClick={() => { setQuoteError(''); setCoupon(codeInput.trim()); }}>Apply</button>
          </div>
          {user && loyalty.enabled && points >= loyalty.redeemPoints && (
            <label className="flex cursor-pointer gap-2 text-sm"><input type="checkbox" className="accent-accent" checked={redeem} onChange={(e) => setRedeem(e.target.checked)} />Use {loyalty.redeemPoints} points for {rupees(loyalty.redeemValue)} off ({points} available)</label>
          )}
          <ErrorNote>{quoteError}</ErrorNote>
          {display && (
            <dl className="space-y-1.5 text-sm">
              {([['Subtotal', display.subtotal], couponCode && display.discount > 0 && ['Discount (' + couponCode.toUpperCase() + ')', -display.discount], display.rewardDiscount && ['Reward', -display.rewardDiscount], [`GST (${taxPercent}%)`, display.tax]].filter(Boolean) as [string, number][]).map(([l, v]) => (
                <div key={l} className="flex justify-between"><dt>{l}</dt><dd>{v < 0 ? '−' + rupees(-v) : rupees(v)}</dd></div>
              ))}
              <div className="flex justify-between border-t border-line pt-3 text-lg font-semibold"><dt>{summary ? 'Total to pay' : 'Estimated total'}</dt><dd>{rupees(display.total)}</dd></div>
            </dl>
          )}
          <p className="rounded-xl bg-cream p-3 text-sm text-muted">
            {catalog.preview ? 'Demo checkout only. No payment will be collected or sent to the café.' :
              method === 'razorpay' ? 'Continue to the payment window to pay online.' : 'Pay at the café counter when collecting your order.'}
          </p>
          <ErrorNote>{error}</ErrorNote>
          {catalog.settings.ordersPaused && <ErrorNote>Online ordering is paused. Please order at the counter.</ErrorNote>}
          <button type="submit" className="btn-primary w-full" disabled={busy || !summary || catalog.settings.ordersPaused}>{busy ? 'Placing your order…' : catalog.preview ? 'Place demo order' : method === 'razorpay' ? 'Pay and place order' : 'Place order'}</button>
        </div>
      </form>
    </div>
  );
}

const steps = [['NEW', 'Order received'], ['ACCEPTED', 'Accepted'], ['PREPARING', 'Being made'], ['READY', 'Ready'], ['COMPLETED', 'Enjoy!']];

function Receipt({ order: o, cafe }: { order: any; cafe: string }) {
  const [error, setError] = useState('');
  const lines = [
    cafe, 'PAYMENT RECEIPT', `Order ${o.number}`, when(o.placedAt), '',
    ...o.items.map((i: any) => `${i.qty} x ${i.name}   ${rupees(i.qty * i.unit)}`),
    '', `Subtotal: ${rupees(o.subtotal)}`,
    `Discounts: ${rupees(o.discount + o.rewardDiscount)}`, `GST: ${rupees(o.tax)}`,
    `Total: ${rupees(o.total)}`, `Payment: ${o.paymentStatus}`,
  ];
  const download = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF();
      pdf.setTextColor(51, 35, 26);
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(20); pdf.text(cafe, 18, 24);
      pdf.setFontSize(11); pdf.setFont('helvetica', 'normal');
      pdf.setDrawColor(170, 135, 95); pdf.line(18, 30, 192, 30);
      let y = 40;
      for (const line of lines.slice(1)) {
        const wrapped = pdf.splitTextToSize(line.replaceAll('₹', 'INR ').replaceAll('\u00a0', ' '), 174) as string[];
        for (const part of wrapped) {
          if (y > 275) { pdf.addPage(); y = 20; }
          pdf.text(part || ' ', 18, y); y += 6;
        }
      }
      pdf.save(`receipt-${o.number}.pdf`); setError('');
    } catch { setError('PDF download failed. You can still print or save as PDF.'); }
  };
  return <>
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className="btn-ghost" onClick={download}>Download receipt PDF</button>
      <button type="button" className="btn-ghost" onClick={() => window.print()}>Print / Save PDF</button>
    </div>
    <ErrorNote>{error}</ErrorNote>
    <section className="receipt-print" aria-label="Printable receipt">
      <h1>{cafe}</h1><h2>Payment receipt</h2>
      {lines.slice(2).map((line, i) => <p key={i}>{line || '\u00a0'}</p>)}
    </section>
  </>;
}

export function TrackPage({ number }: { number: string }) {
  const url = usePath();
  const t = url.searchParams.get('t') ?? '';
  const { catalog } = useStore();
  const { data, error, reload } = useLoad<any>(`/orders/${number}?t=${encodeURIComponent(t)}`);
  useEffect(() => {
    if (!catalog.preview) return;
    const timer = setInterval(reload, 2500);
    return () => clearInterval(timer);
  }, [number, catalog.preview]);
  const live = useEvents(data ? `/api/events/order/${number}?t=${encodeURIComponent(t)}` : null, reload);
  const action = useAction();
  if (!data) return <div className="wrap py-16">{error ? <ErrorNote retry={reload}>{error}</ErrorNote> : <Spinner />}</div>;
  const o = data.order, at = steps.findIndex(([s]) => s === o.status);
  return (
    <div className="wrap max-w-3xl py-10">
      <p className="eyebrow">Order confirmation</p>
      <h1 className="mt-2 text-4xl">{o.number}</h1>
      <p className="mt-1 text-sm text-muted">{when(o.placedAt)} · {o.type}{o.table ? ` · table ${o.table}` : ''} · <span role="status">{live ? 'Updating live' : 'Reconnecting…'}</span></p>
      <div className="card mt-6 p-6" aria-live="polite">
        {o.status === 'CANCELLED' ? <p className="font-semibold text-highlight-ink">This order was cancelled.{o.paymentStatus === 'refund_due' ? ' Your payment will be refunded.' : ''}</p>
          : o.status === 'PENDING_PAYMENT' ? (
            <div><p className="font-semibold">Waiting for payment. The kitchen starts once it is verified.</p>
              {data.payment && <button type="button" className="btn-primary mt-3" disabled={action.busy} onClick={() => action.run(async () => { await payOnline(data.payment, o.number, t, catalog.settings.name); reload(); })}>Pay {rupees(o.total)}</button>}</div>
          ) : (
            <ol className="grid gap-3 sm:grid-cols-5">
              {steps.map(([s, label], i) => (
                <li key={s} aria-current={i === at ? 'step' : undefined} className="flex items-center gap-3 sm:block">
                  <span className={'tracking-step block size-3 shrink-0 rounded-full sm:h-1.5 sm:w-full ' + (i <= at ? 'bg-accent ' : 'bg-line ') + (i === at ? 'tracking-current' : '')} />
                  <span className={'block text-sm sm:mt-2 ' + (i === at ? 'font-semibold' : 'text-muted')}>{label}</span>
                </li>
              ))}
            </ol>
          )}
        <ErrorNote>{action.error}</ErrorNote>
      </div>
      <div className="card mt-4 p-6 text-sm">
        <ul className="divide-y divide-line">{o.items.map((i: any, n: number) => <li key={n} className="flex justify-between gap-3 py-2"><span>{i.qty} × {i.name}<span className="block text-xs text-muted">{i.options}</span></span><span>{rupees(i.qty * i.unit)}</span></li>)}</ul>
        <div className="mt-3 space-y-1 border-t border-line pt-3">
          <div className="flex justify-between"><span>Subtotal</span><span>{rupees(o.subtotal)}</span></div>
          {o.discount + o.rewardDiscount > 0 && <div className="flex justify-between"><span>Savings</span><span>−{rupees(o.discount + o.rewardDiscount)}</span></div>}
          <div className="flex justify-between"><span>GST</span><span>{rupees(o.tax)}</span></div>
          <div className="flex justify-between text-base font-semibold"><span>Total</span><span>{rupees(o.total)}</span></div>
          <p className="text-muted">{o.paymentStatus === 'paid' ? 'Paid' : o.paymentStatus === 'refund_due' ? 'Refund due' : o.paymentStatus === 'refunded' ? 'Refunded' : o.status === 'CANCELLED' ? 'Not charged' : 'Payment due at the counter'}</p>
        </div>
      </div>
      {o.paymentStatus === 'paid' && <Receipt order={o} cafe={catalog.settings.name} />}
      <div className="mt-4 flex flex-wrap gap-3">
        {['NEW', 'PENDING_PAYMENT'].includes(o.status) && <button type="button" className="btn-ghost" disabled={action.busy} onClick={() => confirm('Cancel this order?') && action.run(async () => { await api(`/orders/${number}/cancel`, { t }); reload(); })}>Cancel order</button>}
        <Link to="/menu" className="btn-ghost">Back to menu</Link>
      </div>
      {o.status === 'COMPLETED' && (data.reviewed ? <p className="mt-6 text-sm font-semibold text-accent-ink">Thank you for your feedback.</p> : <ReviewForm number={number} t={t} onDone={reload} />)}
    </div>
  );
}

export function ReviewForm({ number, t, onDone }: { number: string; t: string; onDone: () => void }) {
  const [rating, setRating] = useState(5);
  const { busy, error, run } = useAction();
  return (
    <form className="card mt-6 space-y-3 p-6" onSubmit={(e) => { const f = formData(e); run(async () => { await api(`/orders/${number}/review`, { t, rating, comment: f.comment }); onDone(); }); }}>
      <h2 className="text-xl">How was it?</h2>
      <fieldset className="flex gap-1"><legend className="sr-only">Rating</legend>
        {[1, 2, 3, 4, 5].map((n) => <label key={n} className="cursor-pointer text-3xl has-[:focus-visible]:outline-2"><input type="radio" name="rating" className="sr-only" checked={rating === n} onChange={() => setRating(n)} /><span aria-hidden="true" className={n <= rating ? 'text-caramel' : 'text-line'}>★</span><span className="sr-only">{n} stars</span></label>)}
      </fieldset>
      <Field label="Your feedback"><textarea className="field" name="comment" rows={3} required minLength={3} maxLength={400} /></Field>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="btn-primary" disabled={busy}>Send feedback</button>
    </form>
  );
}
