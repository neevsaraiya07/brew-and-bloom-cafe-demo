import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { rupees } from '../../shared/pricing';
import { api, Empty, ErrorNote, Field, Link, Modal, Spinner, todayIST, useAction, useEvents, useLoad, usePath, useStore, when } from '../lib';

// ---------- small shared pieces ----------
const nav = [['overview', 'Overview'], ['orders', 'Orders'], ['menu', 'Menu'], ['inventory', 'Inventory'], ['tables', 'Tables'], ['staff', 'Staff'], ['feedback', 'Feedback'], ['coupons', 'Coupons'], ['settings', 'Settings']];

function Panel({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'card min-w-0 p-5 ' + className}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg">{title}</h2>{action}</div>{children}</section>;
}
function Table({ head, rows, empty = 'Nothing to show yet.' }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="py-4 text-sm text-muted">{empty}</p>;
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={head.filter(Boolean).join(', ')}>
      <table className="w-full min-w-max text-left text-sm">
        <thead><tr className="text-xs text-muted">{head.map((h, i) => <th key={i} scope="col" className="border-b border-line py-2 pr-4 font-semibold">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line/60 last:border-0">{r.map((c, j) => <td key={j} className="py-2.5 pr-4 align-top">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
function Loaded<T>({ load, children }: { load: { data: T | null; error: string; reload: () => void }; children: (data: T) => ReactNode }) {
  return <>{load.error && <ErrorNote retry={load.reload}>{load.error}</ErrorNote>}{load.data ? children(load.data) : !load.error && <Spinner />}</>;
}

type FieldSpec = { name: string; label: string; type?: 'text' | 'number' | 'rupees' | 'date' | 'password' | 'email' | 'check' | 'select'; options?: [string, string][]; optional?: boolean; hint?: string };

/** Dialog form driven by a field list. Money is edited in rupees and sent in paise. */
function EditForm({ title, fields, initial, onClose, onSave }: { title: string; fields: FieldSpec[]; initial: any; onClose: () => void; onSave: (v: any) => Promise<unknown> }) {
  const [v, setV] = useState<any>(() => Object.fromEntries(fields.map((f) => {
    const x = initial[f.name];
    return [f.name, f.type === 'check' ? Boolean(x) : f.type === 'rupees' && x != null ? String(x / 100) : String(x ?? f.options?.[0]?.[0] ?? '')];
  })));
  const { busy, error, run } = useAction();
  const submit = (e: any) => {
    e.preventDefault();
    const out = Object.fromEntries(fields.map((f) => {
      const x = v[f.name];
      if (f.type === 'check') return [f.name, x];
      if (f.optional && x === '') return [f.name, null];
      if (f.type === 'rupees') return [f.name, Math.round(Number(x) * 100)];
      if (f.type === 'number') return [f.name, Number(x)];
      return [f.name, x];
    }));
    run(async () => { await onSave(out); onClose(); });
  };
  return (
    <Modal label={title} onClose={onClose} className="modal !w-[min(30rem,calc(100vw-1.5rem))]">
      <form onSubmit={submit} className="max-h-[90dvh] space-y-3 overflow-y-auto p-6">
        <h2 className="text-2xl">{title}</h2>
        {fields.map((f) => f.type === 'check' ? (
          <label key={f.name} className="flex gap-2 text-sm"><input type="checkbox" className="accent-accent" checked={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.checked })} />{f.label}</label>
        ) : (
          <Field key={f.name} label={f.label} hint={f.hint}>
            {f.type === 'select' ? <select className="field" value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })}>{f.options!.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</select>
              : <input className="field" type={f.type === 'rupees' ? 'number' : f.type ?? 'text'} step={f.type === 'rupees' || f.type === 'number' ? 'any' : undefined} required={!f.optional} value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} />}
          </Field>
        ))}
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save</button></div>
      </form>
    </Modal>
  );
}

/** Editor state + save-then-reload for a list screen. */
function useEditor(fields: FieldSpec[], reload: () => void) {
  const [edit, setEdit] = useState<{ title: string; initial: any; path: string; extra?: any; fields?: FieldSpec[] } | null>(null);
  const form = edit && <EditForm title={edit.title} initial={edit.initial} fields={edit.fields ?? fields} onClose={() => setEdit(null)}
    onSave={async (v) => { await api(edit.path, { ...edit.extra, ...v }); reload(); }} />;
  return { open: setEdit, form };
}
const Small = ({ children, ...p }: any) => <button type="button" className="btn-ghost btn-sm" {...p}>{children}</button>;

export async function uploadImage(file: File) {
  if (file.size > 2_000_000) throw new Error('Images must be under 2 MB');
  const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(new Error('Could not read that file')); r.readAsDataURL(file); });
  return (await api('/owner/media', { data })).url as string;
}
function ImageInput({ label, value, onChange }: { label: string; value: string | null; onChange: (url: string) => void }) {
  const { busy, error, run } = useAction();
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        {value && !value.startsWith('scene:') && <img src={value} alt="" className="size-14 rounded-xl object-cover" />}
        <input type="file" aria-label={label} accept="image/png,image/jpeg,image/webp" className="max-w-full text-xs file:mr-3 file:rounded-full file:border-0 file:bg-cream file:px-4 file:py-2 file:text-ink"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) run(async () => onChange(await uploadImage(f))); }} />
        {value && <Small onClick={() => onChange('')}>Remove</Small>}
        {busy && <span className="text-xs text-muted">Uploading…</span>}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

// ---------- charts ----------
/** Single-series bar chart with a readable hover / focus value and a table fallback. */
function Bars({ data, format, label }: { data: { day: string; value: number }[]; format: (n: number) => string; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const shown = active === null ? null : data[active];
  return (
    <figure>
      <figcaption className="mb-2 h-5 text-sm text-muted" aria-live="polite">{shown ? <><strong className="text-ink">{format(shown.value)}</strong> · {nice(shown.day)}</> : `Peak ${format(max === 1 && !data.some((d) => d.value) ? 0 : max)} · hover a bar for details`}</figcaption>
      <div className="flex h-40 items-end gap-px border-b border-line" role="group" aria-label={label} onMouseLeave={() => setActive(null)}>
        {data.map((d, i) => (
          <button key={d.day} type="button" tabIndex={i === data.length - 1 ? 0 : -1} aria-label={`${nice(d.day)}: ${format(d.value)}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}
            onKeyDown={(e) => { const to = e.key === 'ArrowLeft' ? e.currentTarget.previousElementSibling : e.key === 'ArrowRight' ? e.currentTarget.nextElementSibling : null; (to as HTMLElement)?.focus(); }}
            className="flex h-full min-w-0 flex-1 cursor-default items-end"><span className={'w-full rounded-t-[4px] ' + (active === i ? 'bg-highlight' : 'bg-accent')} style={{ height: `${(d.value / max) * 100}%` }} /></button>
        ))}
      </div>
      {data.length > 0 && <div className="mt-1 flex justify-between text-xs text-muted"><span>{nice(data[0]!.day)}</span><span>{nice(data.at(-1)!.day)}</span></div>}
    </figure>
  );
}

function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (r: { from: string; to: string }) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      {[['7 days', 6], ['30 days', 29], ['90 days', 89]].map(([l, n]) => <button type="button" key={l} className={'chip ' + (from === todayIST(-(n as number)) && to === todayIST() ? 'chip-on' : '')} onClick={() => onChange({ from: todayIST(-(n as number)), to: todayIST() })}>{l}</button>)}
      <Field label="From"><input type="date" className="field" value={from} max={to} onChange={(e) => e.target.value && onChange({ from: e.target.value, to })} /></Field>
      <Field label="To"><input type="date" className="field" value={to} min={from} onChange={(e) => e.target.value && onChange({ from, to: e.target.value })} /></Field>
    </div>
  );
}

// ---------- screens ----------
function Overview() {
  const [r, setR] = useState({ from: todayIST(-29), to: todayIST() });
  const load = useLoad<any>(`/owner/overview?from=${r.from}&to=${r.to}`);
  const live = useEvents('/api/events/staff', () => load.reload());
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><DateRange {...r} onChange={setR} />
        <a className="btn-dark" href={`/api/owner/export.csv?from=${r.from}&to=${r.to}`} download>Export CSV</a></div>
      <Loaded load={load}>{(d) => (
        <>
          <div className="grid gap-3 min-[480px]:grid-cols-3">
            {[['Today', d.today], ['This week', d.week], ['This month', d.month]].map(([l, s]: any) => (
              <div key={l} className="card p-5"><p className="label">Revenue · {l}</p><p className="font-display text-3xl">{rupees(s.revenue)}</p><p className="text-xs text-muted">{s.orders} completed orders</p></div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[['Revenue in range', rupees(d.period.revenue)], ['Completed orders', d.period.orders], ['Average order value', rupees(d.period.average)], ['Open right now', d.open], ['Pending payments', d.pendingPayments ?? 0], ['Low stock items', d.lowStock.length]].map(([l, v]: any) => (
              <div key={l} className="rounded-2xl bg-cream p-4"><p className="label">{l}</p><p className="text-2xl font-semibold">{v}</p></div>
            ))}
          </div>
          <p className="text-xs text-muted" role="status">{live ? '● Dashboard updating live' : 'Reconnecting to live updates…'}</p>
          <p className="text-xs text-muted">Revenue includes GST ({rupees(d.period.tax)} in this range), after {rupees(d.period.discounts)} of discounts. Completed orders only.</p>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Revenue trend"><Bars label="Daily revenue" format={rupees} data={d.daily.map((x: any) => ({ day: x.day, value: x.revenue }))} /></Panel>
            <Panel title="Order trend"><Bars label="Daily orders" format={(n) => `${n} orders`} data={d.daily.map((x: any) => ({ day: x.day, value: x.orders }))} /></Panel>
            <Panel title="Bestselling products"><Table head={['Product', 'Sold', 'Sales before tax']} rows={d.bestsellers.map((b: any) => [b.name, b.qty, rupees(b.sales)])} empty="No sales in this range." /></Panel>
            <Panel title="Low stock" action={<Link to="/owner/inventory" className="btn-ghost btn-sm">Manage stock</Link>}>
              <Table head={['Ingredient', 'In stock', 'Alert at']} rows={d.lowStock.map((i: any) => [<span className="font-semibold text-highlight-ink">⚠ {i.name}</span>, `${i.stock} ${i.unit}`, `${i.lowAt} ${i.unit}`])} empty="Everything is well stocked." />
            </Panel>
          </div>
        </>
      )}</Loaded>
    </div>
  );
}

const flow: Record<string, [string, string]> = { NEW: ['ACCEPTED', 'Accept'], ACCEPTED: ['PREPARING', 'Start preparing'], PREPARING: ['READY', 'Mark ready'], READY: ['COMPLETED', 'Complete'] };

function Orders() {
  const [r, setR] = useState({ from: todayIST(-6), to: todayIST() });
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useLoad<any>(`/owner/orders?from=${r.from}&to=${r.to}&status=${status}&q=${encodeURIComponent(q)}`);
  const action = useAction();
  const run = (path: string, body: unknown) => action.run(async () => { await api(path, body); load.reload(); });
  const o = load.data?.orders.find((x: any) => x.number === open);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2"><DateRange {...r} onChange={setR} />
        <Field label="Status"><select className="field" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{['PENDING_PAYMENT', 'NEW', 'ACCEPTED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}</select></Field>
        <Field label="Search"><input type="search" className="field" placeholder="Order or customer" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      </div>
      <Panel title="Orders"><Loaded load={load}>{(d) => <Table head={['Order', 'Placed', 'Customer', 'Status', 'Payment', 'Total', '']} empty="No orders match." rows={d.orders.map((o: any) => [
        o.number, when(o.placedAt), o.name, <span className="badge">{o.status.replace('_', ' ').toLowerCase()}</span>, o.paymentStatus.replace('_', ' '), rupees(o.total),
        <Small onClick={() => { action.setError(''); setOpen(o.number); }}>Details<span className="sr-only"> of {o.number}</span></Small>,
      ])} />}</Loaded><p className="mt-2 text-xs text-muted">Newest 200 matching orders. The CSV export on Overview has everything.</p></Panel>
      {o && (
        <Modal label={`Order ${o.number}`} onClose={() => setOpen(null)} className="modal !w-[min(34rem,calc(100vw-1.5rem))]">
          <div className="max-h-[90dvh] space-y-3 overflow-y-auto p-6 text-sm">
            <h2 className="text-2xl">{o.number}</h2>
            <p>{o.name} · {o.phone} · {o.type}{o.table ? ` · ${o.table}` : ''}</p>
            {o.allergyNote && <p className="font-bold text-highlight-ink">Allergy: {o.allergyNote}</p>}
            {o.notes && <p>Note: {o.notes}</p>}
            <ul className="border-y border-line py-2">{o.items.map((i: any, n: number) => <li key={n} className="py-1">{i.qty} × {i.name} · {rupees(i.qty * i.unit)}<span className="block text-xs text-muted">{i.options}</span></li>)}</ul>
            <p className="font-semibold">Total {rupees(o.total)} (GST {rupees(o.tax)}) · {o.paymentStatus.replace('_', ' ')}</p>
            <h3 className="text-base">Status history</h3>
            <ol className="space-y-1">{o.history.map((h: any, n: number) => <li key={n}>{h.status.replace('_', ' ').toLowerCase()} · {when(h.at)}{h.by ? ` · ${h.by}` : ''}</li>)}</ol>
            <ErrorNote>{action.error}</ErrorNote>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {flow[o.status] && <button type="button" className="btn-primary" disabled={action.busy} onClick={() => {
                if (o.status === 'READY' && o.paymentStatus !== 'paid' && !confirm(`Confirm ${rupees(o.total)} was collected for ${o.number} before completing this order?`)) return;
                run(`/staff/orders/${o.number}/status`, { status: flow[o.status]![0] });
              }}>{flow[o.status]![1]}</button>}
              {!['COMPLETED', 'CANCELLED'].includes(o.status) && <Small onClick={() => confirm(`Cancel ${o.number}?`) && run(`/staff/orders/${o.number}/status`, { status: 'CANCELLED' })}>Cancel order</Small>}
              {o.paymentStatus === 'refund_due' && <Small onClick={() => confirm('Only do this after refunding in Razorpay. Mark as refunded?') && run(`/owner/orders/${o.number}/refunded`, {})}>Mark refunded</Small>}
              <Small onClick={() => setOpen(null)}>Close</Small>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

const blankProduct = { id: null, name: '', description: '', price: 20000, imageUrl: null, art: 'latte', diet: 'vegetarian', veganOption: false, allergens: [], available: true, special: false, bestseller: false, collection: '', options: [], recipe: [] };
const arts = ['espresso', 'cortado', 'black', 'latte', 'flatwhite', 'cappuccino', 'coldbrew', 'matcha', 'strawmatcha', 'hibiscus', 'yuzu', 'cheesecake', 'tiramisu', 'croissant', 'bun', 'cookie', 'avotoast', 'sandwich', 'bowl'];

function ProductEditor({ product, data, onClose, onSaved }: { product: any; data: any; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState<any>(() => ({ ...product, categoryId: product.categoryId ?? data.categories[0]?.id, price: String(product.price / 100), allergens: product.allergens.join(', '), options: product.options.map((o: any) => ({ ...o, price: String(o.price / 100) })) }));
  const { busy, error, run } = useAction();
  const set = (k: string, v: any) => setP((x: any) => ({ ...x, [k]: v }));
  const row = (list: 'options' | 'recipe', i: number, k: string, v: any) => set(list, p[list].map((o: any, n: number) => n === i ? { ...o, [k]: v } : o));
  const save = (e: any) => {
    e.preventDefault();
    run(async () => {
      const body = {
        categoryId: Number(p.categoryId), name: p.name, description: p.description, price: Math.round(Number(p.price) * 100), imageUrl: p.imageUrl || null,
        art: p.art, diet: p.diet, veganOption: p.veganOption, available: p.available, special: p.special, bestseller: p.bestseller, collection: p.collection,
        allergens: p.allergens.split(',').map((a: string) => a.trim().toLowerCase()).filter(Boolean),
        options: p.options.map((o: any) => ({ id: o.id, group: o.group, name: o.name, price: Math.round(Number(o.price) * 100), multi: o.multi, isDefault: o.isDefault, allergen: o.allergen, ingredientId: o.ingredientId ? Number(o.ingredientId) : null, ingredientQty: Number(o.ingredientQty) || 0 })),
        recipe: p.recipe.map((r: any) => ({ ingredientId: Number(r.ingredientId), qty: Number(r.qty) })),
      };
      await api(`/owner/products${p.id ? '/' + p.id : ''}`, body); onSaved(); onClose();
    });
  };
  const ingredientSelect = (value: any, onChange: (v: string) => void, label: string) => (
    <select className="field" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">No ingredient</option>{data.ingredients.map((i: any) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</select>
  );
  return (
    <Modal label={p.id ? `Edit ${product.name}` : 'New product'} onClose={onClose}>
      <form onSubmit={save} className="max-h-[92dvh] space-y-4 overflow-y-auto p-6">
        <h2 className="text-2xl">{p.id ? `Edit ${product.name}` : 'New product'}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className="field" required minLength={2} value={p.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Category"><select className="field" value={p.categoryId} onChange={(e) => set('categoryId', e.target.value)}>{data.categories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Price (₹)"><input className="field" type="number" min="0" step="0.01" required value={p.price} onChange={(e) => set('price', e.target.value)} /></Field>
          <Field label="Diet"><select className="field" value={p.diet} onChange={(e) => set('diet', e.target.value)}><option value="vegan">Vegan</option><option value="vegetarian">Vegetarian</option><option value="non-veg">Egg / non-veg</option></select></Field>
          <Field label="Allergens" hint="Comma separated"><input className="field" value={p.allergens} onChange={(e) => set('allergens', e.target.value)} /></Field>
          <Field label="Seasonal collection"><input className="field" value={p.collection} onChange={(e) => set('collection', e.target.value)} /></Field>
        </div>
        <Field label="Description"><textarea className="field" rows={2} maxLength={300} value={p.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <ImageInput label="Photo" value={p.imageUrl} onChange={(u) => set('imageUrl', u)} />
        {!p.imageUrl && <Field label="Illustration used without a photo"><select className="field" value={p.art} onChange={(e) => set('art', e.target.value)}>{arts.map((a) => <option key={a}>{a}</option>)}</select></Field>}
        <div className="flex flex-wrap gap-4 text-sm">{[['available', 'Available'], ['special', 'Today’s special'], ['bestseller', 'Bestseller'], ['veganOption', 'Has vegan option']].map(([k, l]) => <label key={k} className="flex gap-2"><input type="checkbox" className="accent-accent" checked={p[k!]} onChange={(e) => set(k!, e.target.checked)} />{l}</label>)}</div>

        <fieldset className="space-y-2"><legend className="text-base font-semibold">Customisation choices</legend>
          {p.options.map((o: any, i: number) => (
            <div key={o.id ?? `new${i}`} className="grid gap-2 rounded-2xl border border-line p-3 sm:grid-cols-4">
              <input className="field" aria-label="Group" placeholder="Group e.g. Size" required value={o.group} onChange={(e) => row('options', i, 'group', e.target.value)} />
              <input className="field" aria-label="Choice" placeholder="Choice" required value={o.name} onChange={(e) => row('options', i, 'name', e.target.value)} />
              <input className="field" aria-label="Extra price in rupees" type="number" min="0" step="0.01" value={o.price} onChange={(e) => row('options', i, 'price', e.target.value)} />
              <input className="field" aria-label="Allergen" placeholder="Allergen" value={o.allergen} onChange={(e) => row('options', i, 'allergen', e.target.value)} />
              {ingredientSelect(o.ingredientId, (v) => row('options', i, 'ingredientId', v), 'Ingredient used by this choice')}
              <input className="field" aria-label="Ingredient quantity" type="number" min="0" step="any" value={o.ingredientQty} onChange={(e) => row('options', i, 'ingredientQty', e.target.value)} />
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={o.multi} onChange={(e) => row('options', i, 'multi', e.target.checked)} />Multi-select</label>
              <div className="flex items-center justify-between text-xs"><label className="flex gap-2"><input type="checkbox" checked={o.isDefault} onChange={(e) => row('options', i, 'isDefault', e.target.checked)} />Default</label><button type="button" className="underline" onClick={() => set('options', p.options.filter((_: any, n: number) => n !== i))}>Remove</button></div>
            </div>
          ))}
          <Small onClick={() => set('options', [...p.options, { id: null, group: '', name: '', price: '0', multi: false, isDefault: false, allergen: '', ingredientId: null, ingredientQty: 0 }])}>+ Add choice</Small>
        </fieldset>

        <fieldset className="space-y-2"><legend className="text-base font-semibold">Recipe (deducted from stock)</legend>
          {p.recipe.map((r: any, i: number) => (
            <div key={i} className="flex flex-wrap gap-2">
              <div className="min-w-40 flex-1">{ingredientSelect(r.ingredientId, (v) => row('recipe', i, 'ingredientId', v), 'Recipe ingredient')}</div>
              <input className="field !w-28" aria-label="Recipe quantity" type="number" min="0.01" step="any" required value={r.qty} onChange={(e) => row('recipe', i, 'qty', e.target.value)} />
              <Small onClick={() => set('recipe', p.recipe.filter((_: any, n: number) => n !== i))}>Remove</Small>
            </div>
          ))}
          <Small disabled={!data.ingredients.length} onClick={() => set('recipe', [...p.recipe, { ingredientId: data.ingredients[0].id, qty: 1 }])}>+ Add ingredient</Small>
        </fieldset>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save product</button></div>
      </form>
    </Modal>
  );
}

function MenuAdmin() {
  const load = useLoad<any>('/owner/menu');
  const [edit, setEdit] = useState<any>(null);
  const [q, setQ] = useState('');
  const action = useAction();
  const cat = useEditor([{ name: 'name', label: 'Name' }, { name: 'sort', label: 'Display order', type: 'number' }], load.reload);
  const post = (path: string, body: unknown = {}) => action.run(async () => { await api(path, body); load.reload(); });
  return (
    <div className="space-y-4">
      <ErrorNote>{action.error}</ErrorNote>
      <Loaded load={load}>{(d) => (
        <>
          <Panel title="Products" action={<div className="flex flex-wrap gap-2"><input type="search" className="field !w-48" aria-label="Search products" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} /><button type="button" className="btn-primary" onClick={() => setEdit(blankProduct)}>+ New product</button></div>}>
            <Table head={['Product', 'Category', 'Price', 'Status', '']} rows={d.products.filter((p: any) => !p.archived && p.name.toLowerCase().includes(q.toLowerCase())).map((p: any) => [
              p.name, p.category, rupees(p.price),
              <span className={'badge ' + (p.available ? '' : 'bg-highlight text-white')}>{p.available ? 'Available' : 'Sold out'}</span>,
              <div className="flex gap-2"><Small onClick={() => setEdit(p)}>Edit<span className="sr-only"> {p.name}</span></Small>
                <Small onClick={() => post(`/staff/products/${p.id}/availability`, { available: !p.available })}>{p.available ? 'Mark sold out' : 'Mark available'}</Small>
                <Small onClick={() => confirm(`Remove ${p.name} from the menu? Past orders are kept.`) && post(`/owner/products/${p.id}/delete`)}>Delete<span className="sr-only"> {p.name}</span></Small></div>,
            ])} />
          </Panel>
          <Panel title="Categories" action={<Small onClick={() => cat.open({ title: 'New category', initial: { sort: d.categories.length }, path: '/owner/categories', extra: { id: null } })}>+ New category</Small>}>
            <Table head={['Name', 'Order', 'Products', '']} rows={d.categories.map((c: any) => [c.name, c.sort, c.products,
              <div className="flex gap-2"><Small onClick={() => cat.open({ title: 'Edit category', initial: c, path: '/owner/categories', extra: { id: c.id } })}>Edit<span className="sr-only"> {c.name}</span></Small>
                {c.products === 0 && <Small onClick={() => confirm(`Delete ${c.name}?`) && post(`/owner/categories/${c.id}/delete`)}>Delete</Small>}</div>])} />
          </Panel>
          {edit && <ProductEditor product={edit} data={d} onClose={() => setEdit(null)} onSaved={load.reload} />}
          {cat.form}
        </>
      )}</Loaded>
    </div>
  );
}

function Inventory() {
  const load = useLoad<any>('/owner/inventory');
  const fields: FieldSpec[] = [{ name: 'name', label: 'Ingredient' }, { name: 'unit', label: 'Unit (g, ml, pcs)' }, { name: 'lowAt', label: 'Low-stock alert at', type: 'number' }];
  const editor = useEditor(fields, load.reload);
  return (
    <Loaded load={load}>{(d) => (
      <div className="space-y-4">
        <Panel title="Ingredients" action={<button type="button" className="btn-primary" onClick={() => editor.open({ title: 'New ingredient', initial: {}, path: '/owner/ingredients', extra: { id: null } })}>+ New ingredient</button>}>
          <Table head={['Ingredient', 'In stock', 'Alert at', '']} rows={d.ingredients.map((i: any) => [
            <>{i.name} {i.stock <= i.lowAt && <span className="badge ml-1 bg-highlight text-white">Low stock</span>}</>, `${i.stock} ${i.unit}`, `${i.lowAt} ${i.unit}`,
            <div className="flex gap-2"><Small onClick={() => editor.open({ title: `Adjust ${i.name}`, initial: {}, path: `/owner/ingredients/${i.id}/adjust`, fields: [{ name: 'delta', label: `Change in ${i.unit} (use minus to remove)`, type: 'number' }, { name: 'reason', label: 'Reason' }] })}>Adjust stock<span className="sr-only"> of {i.name}</span></Small>
              <Small onClick={() => editor.open({ title: `Edit ${i.name}`, initial: i, path: '/owner/ingredients', extra: { id: i.id } })}>Edit<span className="sr-only"> {i.name}</span></Small></div>,
          ])} />
        </Panel>
        <Panel title="Recent stock movements"><Table head={['When', 'Ingredient', 'Change', 'Reason', 'By / order']} rows={d.transactions.map((t: any) => [when(t.at), t.name, `${t.delta > 0 ? '+' : ''}${t.delta} ${t.unit}`, t.reason, t.number ?? t.by ?? '—'])} /></Panel>
        {editor.form}
      </div>
    )}</Loaded>
  );
}

function TableQr({ table, close }: { table: any; close: () => void }) {
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  const url = new URL('/menu', location.origin);
  url.searchParams.set('table', String(table.id));
  const link = url.toString();
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(link, { width: 480, margin: 3, color: { dark: '#33231a', light: '#fffaf2' } })
      .then((src) => { if (active) setImage(src); }).catch(() => { if (active) setError('Could not generate this QR code.'); });
    return () => { active = false; };
  }, [link]);
  return <Modal label={`QR code for ${table.label}`} onClose={close} className="modal !w-[min(24rem,calc(100vw-1.5rem))]">
    <div className="space-y-4 p-6 text-center">
      <p className="eyebrow">Table ordering</p><h2 className="text-2xl">{table.label}</h2>
      <p className="text-sm text-muted">Customers scan this code to open the menu with this table selected at checkout.</p>
      <ErrorNote>{error}</ErrorNote>
      {image && <><img src={image} alt={`QR code for ${table.label}`} className="mx-auto w-56 rounded-2xl" />
        <a href={image} download={`table-${table.id}-qr.png`} className="btn-primary">Download PNG</a></>}
      <p><a href={link} className="text-sm underline">Open table menu</a></p>
      <button type="button" className="btn-ghost" onClick={close}>Close</button>
    </div>
  </Modal>;
}

function Tables() {
  const [r, setR] = useState({ from: todayIST(), to: todayIST(14) });
  const [day, setDay] = useState('');
  const load = useLoad<any>(`/owner/tables?from=${r.from}&to=${r.to}`);
  useEvents('/api/events/staff', () => load.reload());
  const action = useAction();
  const [qrTable, setQrTable] = useState<any>(null);
  const editor = useEditor([{ name: 'label', label: 'Table label' }, { name: 'seats', label: 'Seats', type: 'number' }, { name: 'active', label: 'In service', type: 'check' }], load.reload);
  const moves: Record<string, [string, string][]> = { booked: [['seated', 'Seat'], ['no-show', 'No-show'], ['cancelled', 'Cancel']], seated: [['completed', 'Finish']] };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2"><Field label="Bookings from"><input type="date" className="field" value={r.from} max={r.to} onChange={(e) => { if (e.target.value) { setDay(''); setR({ ...r, from: e.target.value }); } }} /></Field><Field label="To"><input type="date" className="field" value={r.to} min={r.from} onChange={(e) => { if (e.target.value) { setDay(''); setR({ ...r, to: e.target.value }); } }} /></Field></div>
      <ErrorNote>{action.error}</ErrorNote>
      <Loaded load={load}>{(d) => (
        <>
          <Panel title="Reservations">
            <div className="mb-4 flex gap-2 overflow-x-auto pb-2" aria-label="Reservation calendar">
              <button type="button" className={'chip ' + (!day ? 'chip-on' : '')} onClick={() => setDay('')}>All dates</button>
              {Array.from({ length: 7 }, (_, i) => {
                const date = new Date(r.from + 'T00:00:00Z'); date.setUTCDate(date.getUTCDate() + i);
                const key = date.toISOString().slice(0, 10);
                if (key > r.to) return null;
                const n = d.reservations.filter((v: any) => new Date(Date.parse(v.startsAt) + 19800000).toISOString().slice(0, 10) === key && ['booked', 'seated'].includes(v.status)).length;
                return <button type="button" key={key} aria-pressed={day === key} className={'chip ' + (day === key ? 'chip-on' : '')} onClick={() => setDay(key)}>{key.slice(5)} · {n}</button>;
              })}
            </div>
            <Table head={['When', 'Guest', 'Party', 'Table', 'Status', '']} empty="No bookings in these dates." rows={d.reservations.filter((v: any) => !day || new Date(Date.parse(v.startsAt) + 19800000).toISOString().slice(0, 10) === day).map((v: any) => [
            when(v.startsAt), <>{v.name}<span className="block text-xs text-muted">{v.phone}{v.notes ? ` · ${v.notes}` : ''}</span></>, v.guests, v.table, <span className="badge">{v.status}</span>,
            <div className="flex gap-2">{(moves[v.status] ?? []).map(([to, l]) => <Small key={to} disabled={action.busy} onClick={() => (to !== 'cancelled' || confirm(`Cancel ${v.name}'s booking?`)) && action.run(async () => { await api(`/owner/reservations/${v.id}`, { status: to }); load.reload(); })}>{l}</Small>)}</div>,
          ])} /></Panel>
          <Panel title="Tables" action={<Small onClick={() => editor.open({ title: 'New table', initial: { active: true, seats: 2 }, path: '/owner/tables', extra: { id: null } })}>+ New table</Small>}>
            <Table head={['Table', 'Seats', 'Status', '']} rows={d.tables.map((t: any) => [t.label, t.seats, t.active ? 'In service' : 'Out of service', <div className="flex gap-2">
              <Small onClick={() => editor.open({ title: `Edit ${t.label}`, initial: t, path: '/owner/tables', extra: { id: t.id } })}>Edit<span className="sr-only"> {t.label}</span></Small>
              {t.active && <Small onClick={() => setQrTable(t)}>QR code<span className="sr-only"> for {t.label}</span></Small>}
            </div>])} />
          </Panel>
          {editor.form}
          {qrTable && <TableQr table={qrTable} close={() => setQrTable(null)} />}
        </>
      )}</Loaded>
    </div>
  );
}

function Staff() {
  const { user } = useStore();
  const load = useLoad<any>('/owner/staff');
  const roles: [string, string][] = [['staff', 'Kitchen / staff'], ['owner', 'Owner']];
  const editor = useEditor([], load.reload);
  return (
    <Loaded load={load}>{(d) => (
      <Panel title="Team" action={<button type="button" className="btn-primary" onClick={() => editor.open({ title: 'Add team member', initial: {}, path: '/owner/staff', fields: [{ name: 'name', label: 'Name' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'password', label: 'Temporary password', type: 'password', hint: 'At least 10 characters' }, { name: 'role', label: 'Role', type: 'select', options: roles }] })}>+ Add team member</button>}>
        <Table head={['Name', 'Email', 'Role', 'Access', '']} rows={d.staff.map((s: any) => [s.name, s.email, s.role, s.active ? 'Active' : 'Disabled',
          s.id === user.id ? <span className="text-xs text-muted">You</span> : <Small onClick={() => editor.open({ title: `Access for ${s.name}`, initial: s, path: `/owner/staff/${s.id}`, fields: [{ name: 'role', label: 'Role', type: 'select', options: [...roles, ['customer', 'Customer (no team access)']] }, { name: 'active', label: 'Account active', type: 'check' }] })}>Change access<span className="sr-only"> for {s.name}</span></Small>])} />
        {editor.form}
      </Panel>
    )}</Loaded>
  );
}

function ReviewRow({ review: r, onSaved }: { review: any; onSaved: () => void }) {
  const [reply, setReply] = useState(r.reply);
  const { busy, error, run } = useAction();
  const save = (published: boolean) => run(async () => { await api(`/owner/reviews/${r.id}`, { published, reply }); onSaved(); });
  return (
    <li className="card space-y-2 p-5">
      <p className="text-sm"><span className="text-caramel">{'★'.repeat(r.rating)}</span> <strong>{r.author}</strong> · {when(r.at)}{r.number ? ` · ${r.number}` : ''} <span className="badge ml-2">{r.published ? 'On website' : 'Hidden'}</span></p>
      <p>{r.comment}</p>
      <Field label={`Reply to ${r.author}`}><input className="field" value={reply} maxLength={400} onChange={(e) => setReply(e.target.value)} /></Field>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2"><Small disabled={busy} onClick={() => save(r.published)}>Save reply</Small><button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => save(!r.published)}>{r.published ? 'Hide from website' : 'Publish'}</button></div>
    </li>
  );
}
function Feedback() {
  const load = useLoad<any>('/owner/reviews');
  return <Loaded load={load}>{(d) => d.reviews.length ? <ul className="space-y-3">{d.reviews.map((r: any) => <ReviewRow key={r.id} review={r} onSaved={load.reload} />)}</ul> : <Empty title="No feedback yet" />}</Loaded>;
}

function Coupons() {
  const load = useLoad<any>('/owner/coupons');
  const kinds: [string, string][] = [['percent', 'Percentage off'], ['flat', 'Flat amount off']];
  const fields = (kind: string): FieldSpec[] => [
    { name: 'code', label: 'Code' }, { name: 'value', label: kind === 'flat' ? 'Amount off (₹)' : 'Percent off', type: kind === 'flat' ? 'rupees' : 'number' },
    { name: 'minSubtotal', label: 'Minimum order (₹)', type: 'rupees' }, { name: 'maxDiscount', label: 'Maximum discount (₹)', type: 'rupees', optional: true },
    { name: 'usageLimit', label: 'Total uses allowed', type: 'number', optional: true }, { name: 'expiresOn', label: 'Last valid day', type: 'date', optional: true },
    { name: 'active', label: 'Active', type: 'check' },
  ];
  const editor = useEditor([], load.reload);
  const create = (kind: string) => editor.open({ title: `New ${kind === 'flat' ? 'flat' : 'percentage'} coupon`, initial: { active: true, minSubtotal: 0 }, path: '/owner/coupons', extra: { id: null, kind }, fields: fields(kind) });
  return (
    <Loaded load={load}>{(d) => (
      <Panel title="Discount codes" action={<div className="flex gap-2">{kinds.map(([k, l]) => <Small key={k} onClick={() => create(k)}>+ {l}</Small>)}</div>}>
        <Table head={['Code', 'Offer', 'Minimum', 'Used', 'Expires', 'Status', '']} rows={d.coupons.map((c: any) => [
          <strong>{c.code}</strong>, c.kind === 'percent' ? `${c.value}%${c.maxDiscount ? ` up to ${rupees(c.maxDiscount)}` : ''}` : rupees(c.value), rupees(c.minSubtotal),
          `${c.used}${c.usageLimit ? ' / ' + c.usageLimit : ''}`, c.expiresOn ?? 'Never', c.active ? 'Active' : 'Off',
          <Small onClick={() => editor.open({ title: `Edit ${c.code}`, initial: c, path: '/owner/coupons', extra: { id: c.id, kind: c.kind }, fields: fields(c.kind) })}>Edit<span className="sr-only"> {c.code}</span></Small>,
        ])} />
        {editor.form}
      </Panel>
    )}</Loaded>
  );
}

function SettingsForm({ initial }: { initial: any }) {
  const { refresh, toast } = useStore();
  const [s, setS] = useState(() => ({ ...initial, redeemRupees: String(initial.loyalty.redeemValue / 100) }));
  const { busy, error, run } = useAction();
  const set = (k: string, v: any) => setS((x: any) => ({ ...x, [k]: v }));
  const loyalty = (k: string, v: any) => set('loyalty', { ...s.loyalty, [k]: v });
  const input = (k: string, label: string, type = 'text') => <Field label={label}><input className={'field ' + (type === 'color' ? '!h-11 !p-1' : '')} type={type} value={s[k]} onChange={(e) => set(k, type === 'number' ? Number(e.target.value) : e.target.value)} /></Field>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(async () => {
      const { redeemRupees, ...body } = s;
      await api('/owner/settings', { ...body, loyalty: { ...body.loyalty, redeemValue: Math.round(Number(redeemRupees) * 100) } });
      refresh(); toast('Settings saved');
    }); }}>
      <Panel title="Brand and homepage"><div className="grid gap-3 sm:grid-cols-2">
        {input('name', 'Café name')}{input('tagline', 'Tagline')}{input('heroTitle', 'Homepage headline')}{input('heroText', 'Homepage welcome text')}
        <ImageInput label="Logo" value={s.logoUrl} onChange={(u) => set('logoUrl', u)} /><ImageInput label="Homepage hero photo" value={s.heroImage} onChange={(u) => set('heroImage', u)} />
        {input('accent', 'Accent colour', 'color')}{input('highlight', 'Highlight colour', 'color')}
        <Field label="Default theme"><select className="field" value={s.defaultTheme} onChange={(e) => set('defaultTheme', e.target.value)}><option value="light">Light</option><option value="dark">Dark</option></select></Field>
      </div>
        <div className="mt-4"><span className="label">Gallery ({s.gallery.length}/12)</span>
          <div className="flex flex-wrap gap-2">{s.gallery.map((g: string, i: number) => <span key={g + i} className="chip">{g.startsWith('scene:') ? `Illustration: ${g.slice(6)}` : <img src={g} alt={`Gallery ${i + 1}`} className="size-8 rounded object-cover" />}<button type="button" aria-label={`Remove gallery image ${i + 1}`} onClick={() => set('gallery', s.gallery.filter((_: string, n: number) => n !== i))}>×</button></span>)}</div>
          {s.gallery.length < 12 && <div className="mt-2"><ImageInput label="Add gallery photo" value={null} onChange={(u) => u && setS((x: any) => ({ ...x, gallery: [...x.gallery, u] }))} /></div>}
        </div>
      </Panel>
      <Panel title="Contact and social"><div className="grid gap-3 sm:grid-cols-2">{input('address', 'Address')}{input('phone', 'Phone')}{input('email', 'Email', 'email')}{input('instagram', 'Instagram link')}{input('facebook', 'Facebook link')}{input('x', 'X link')}</div></Panel>
      <Panel title="Opening hours">
        {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => {
          const h = s.hours[i], hour = (k: string, v: any) => set('hours', s.hours.map((x: any, n: number) => n === i ? { ...x, [k]: v } : x));
          return <div key={d} className="flex flex-wrap items-center gap-2 py-1 text-sm"><span className="w-24">{d}</span>
            <input type="time" className="field !w-32" aria-label={`${d} opens`} value={h.open} disabled={h.closed} onChange={(e) => hour('open', e.target.value)} />
            <input type="time" className="field !w-32" aria-label={`${d} closes`} value={h.close} disabled={h.closed} onChange={(e) => hour('close', e.target.value)} />
            <label className="flex gap-1.5"><input type="checkbox" checked={h.closed} onChange={(e) => hour('closed', e.target.checked)} />Closed</label></div>;
        })}
      </Panel>
      <Panel title="Ordering, tax and kitchen"><div className="grid gap-3 sm:grid-cols-2">{input('taxPercent', 'GST percent', 'number')}{input('prepMinutes', 'Mark orders overdue after (minutes)', 'number')}</div>
        <label className="mt-3 flex gap-2 text-sm"><input type="checkbox" checked={s.ordersPaused} onChange={(e) => set('ordersPaused', e.target.checked)} />Pause online ordering</label></Panel>
      <Panel title="Loyalty programme">
        <label className="mb-3 flex gap-2 text-sm"><input type="checkbox" checked={s.loyalty.enabled} onChange={(e) => loyalty('enabled', e.target.checked)} />Rewards switched on</label>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Points earned per ₹100"><input className="field" type="number" min="0" value={s.loyalty.pointsPer100} onChange={(e) => loyalty('pointsPer100', Number(e.target.value))} /></Field>
          <Field label="Points needed to redeem"><input className="field" type="number" min="1" value={s.loyalty.redeemPoints} onChange={(e) => loyalty('redeemPoints', Number(e.target.value))} /></Field>
          <Field label="Reward value (₹)"><input className="field" type="number" min="1" value={s.redeemRupees} onChange={(e) => set('redeemRupees', e.target.value)} /></Field>
        </div>
      </Panel>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
    </form>
  );
}
function SettingsPage() {
  const load = useLoad<any>('/owner/settings');
  return <Loaded load={load}>{(d) => <SettingsForm initial={d.settings} />}</Loaded>;
}

const screens: Record<string, () => ReactNode> = { overview: () => <Overview />, orders: () => <Orders />, menu: () => <MenuAdmin />, inventory: () => <Inventory />, tables: () => <Tables />, staff: () => <Staff />, feedback: () => <Feedback />, coupons: () => <Coupons />, settings: () => <SettingsPage /> };

export function OwnerPage() {
  const { user, setUser, catalog } = useStore();
  const section = usePath().pathname.split('/')[2] || 'overview';
  const title = nav.find(([k]) => k === section)?.[1];
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="border-b border-line bg-[#2b1d15] text-[#f4ebdd] lg:sticky lg:top-0 lg:h-dvh lg:border-0">
        <p className="px-5 pt-4 font-display text-lg lg:py-6">{catalog.settings.name}</p>
        <nav aria-label="Owner" className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
          {nav.map(([k, l]) => <Link key={k} to={`/owner/${k}`} aria-current={section === k ? 'page' : undefined} className={'shrink-0 rounded-xl px-4 py-2.5 text-sm font-medium ' + (section === k ? 'bg-[#f4ebdd] text-[#2b1d15]' : 'hover:bg-white/10')}>{l}</Link>)}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3">
          <h1 className="text-2xl">{title ?? 'Not found'}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm"><span className="mr-1 text-muted">{user.name}</span>
            <Link to="/kitchen" className="btn-ghost btn-sm">Kitchen screen</Link><a href="/" className="btn-ghost btn-sm">View website</a>
            <button type="button" className="btn-ghost btn-sm" onClick={async () => { await api('/auth/logout', {}); setUser(null); }}>Sign out</button></div>
        </header>
        <main id="main" className="p-4 sm:p-6">{screens[section]?.() ?? <Empty title="Page not found" />}</main>
      </div>
    </div>
  );
}
