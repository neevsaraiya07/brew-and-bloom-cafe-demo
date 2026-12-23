import { useEffect, useRef, useState } from 'react';
import { rupees } from '../../shared/pricing';
import { api, Empty, ErrorNote, Link, Spinner, useAction, useEvents, useLoad, useStore, useStored, when } from '../lib';

const columns = [['New', ['NEW', 'ACCEPTED']], ['Preparing', ['PREPARING']], ['Ready', ['READY']]] as const;
const next: Record<string, [string, string]> = { NEW: ['ACCEPTED', 'Accept'], ACCEPTED: ['PREPARING', 'Start Preparing'], PREPARING: ['READY', 'Mark Ready'], READY: ['COMPLETED', 'Complete'] };

let audio: AudioContext | null = null;
function chime() {
  audio ??= new AudioContext();
  void audio.resume();
  for (const [i, f] of [880, 1175].entries()) {
    const osc = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + i * 0.18;
    osc.frequency.value = f; gain.gain.setValueAtTime(0.25, at); gain.gain.exponentialRampToValueAtTime(0.001, at + 0.35);
    osc.connect(gain).connect(audio.destination); osc.start(at); osc.stop(at + 0.4);
  }
}

function Ticket({ order: o, now, prep, act, busy }: { order: any; now: number; prep: number; act: (number: string, status: string) => void; busy: boolean }) {
  const active = !['COMPLETED', 'CANCELLED'].includes(o.status);
  const end = o.completedAt ? Date.parse(o.completedAt) : now;
  const secs = Math.max(0, Math.floor((end - Date.parse(o.placedAt)) / 1000));
  const late = active && o.status !== 'READY' && secs > prep * 60;
  const [to, label] = next[o.status] ?? ['', ''];
  const allergens = [...new Set(o.items.flatMap((i: any) => i.allergens))];
  return (
    <article className={'card flex flex-col gap-3 p-4 ' + (late ? 'border-2 border-[#c2371f]' : '')} aria-label={`Order ${o.number}`}>
      <header className="flex items-start justify-between gap-2">
        <div><h3 className="text-2xl">{o.number}</h3><p className="text-sm text-muted">{o.name} · {o.type}{o.table ? ` · ${o.table}` : ''}</p><p className="text-xs text-muted">{when(o.placedAt)}</p></div>
        <div className="text-right">
          {active && <p className={'font-sans text-2xl font-semibold tabular-nums ' + (late ? 'text-[#c2371f]' : '')}><span className="sr-only">Elapsed </span>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</p>}
          {late && <p className="rounded-full bg-[#c2371f] px-2 py-0.5 text-xs font-bold text-white">OVERDUE</p>}
          {!active && <span className="badge">{o.status.toLowerCase()}</span>}
        </div>
      </header>
      {o.allergyNote && <p className="rounded-xl bg-[#c2371f] px-3 py-2 text-base font-bold text-white">⚠ ALLERGY: {o.allergyNote}</p>}
      <ul className="space-y-2 border-y border-line py-3">
        {o.items.map((i: any, n: number) => <li key={n} className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink font-bold text-bg">{i.qty}</span><span><span className="block text-base font-semibold">{i.name}</span><span className="text-sm text-muted">{i.options}</span></span></li>)}
      </ul>
      {allergens.length > 0 && <p className="text-xs font-semibold text-highlight-ink">Contains: {allergens.join(', ') as string}</p>}
      {o.notes && <p className="rounded-xl bg-cream px-3 py-2 text-sm">Note: {o.notes}</p>}
      <p className="text-xs text-muted">{o.paymentStatus === 'paid' ? 'Paid' : 'Collect ' + rupees(o.total)}</p>
      {active && (
        <div className="mt-auto flex gap-2">
          <button type="button" className="btn-primary min-h-14 flex-1 text-base" disabled={busy} onClick={() => {
            if (to === 'COMPLETED' && o.paymentStatus !== 'paid' && !confirm(`Confirm ${rupees(o.total)} was collected for ${o.number} before completing this order?`)) return;
            act(o.number, to!);
          }}>{label}</button>
          {['NEW', 'ACCEPTED'].includes(o.status) && <button type="button" className="btn-ghost min-h-14" disabled={busy} onClick={() => confirm(`Reject order ${o.number}? The customer will see it as cancelled.`) && act(o.number, 'CANCELLED')}>Reject</button>}
        </div>
      )}
    </article>
  );
}

export function KitchenPage() {
  const { user, setUser, toast } = useStore();
  const [tab, setTab] = useState<'active' | 'done' | 'menu'>('active');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [sound, setSound] = useStored('bb-sound', false);
  const [now, setNow] = useState(Date.now());
  const [newOrders, setNewOrders] = useState<string[]>([]);
  const orders = useLoad<any>('/staff/orders');
  const menu = useLoad<any>(tab === 'menu' ? '/staff/products' : null);
  const action = useAction();
  const soundOn = useRef(sound); soundOn.current = sound;
  const live = useEvents('/api/events/staff', (e) => {
    if (e.type === 'order:new') {
      toast(`New order ${e.number}`);
      setNewOrders((list) => list.includes(e.number) ? list : [...list, e.number]);
      if (soundOn.current) chime();
    }
    orders.reload();
    if (e.type === 'menu') menu.reload();
  });
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const act = (number: string, status: string) => action.run(async () => {
    try { await api(`/staff/orders/${number}/status`, { status }); } finally { orders.reload(); }
  });
  const match = (o: any) => (type === 'all' || o.type === type) && `${o.number} ${o.name} ${o.items.map((i: any) => i.name).join(' ')}`.toLowerCase().includes(query.toLowerCase());
  const data = orders.data;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <h1 className="mr-2 text-2xl">Kitchen</h1>
          <span role="status" className={'badge ' + (live ? 'bg-accent text-white' : 'bg-highlight text-white')}>{live ? '● Live' : 'Reconnecting…'}</span>
          <div className="flex gap-2" role="group" aria-label="View">
            {([['active', `Active${data ? ` (${data.active.length})` : ''}`], ['done', 'Completed'], ['menu', 'Availability']] as const).map(([v, l]) => <button type="button" key={v} aria-pressed={tab === v} className={'chip min-h-12 ' + (tab === v ? 'chip-on' : '')} onClick={() => setTab(v)}>{l}</button>)}
          </div>
          <input className="field min-h-12 max-w-56" type="search" placeholder="Search orders or items" aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select className="field min-h-12 w-auto" aria-label="Order type" value={type} onChange={(e) => setType(e.target.value)}><option value="all">All types</option><option value="takeaway">Takeaway</option><option value="dine-in">Dine-in</option></select>
          <button type="button" aria-pressed={sound} className={'chip min-h-12 ' + (sound ? 'chip-on' : '')} onClick={() => { if (!sound) chime(); setSound(!sound); }}>Sound {sound ? 'on' : 'off'}</button>
          <div className="ml-auto flex gap-2">
            {user.role === 'owner' && <Link to="/owner" className="btn-ghost">Owner</Link>}
            <button type="button" className="btn-ghost" onClick={async () => { await api('/auth/logout', {}); setUser(null); }}>Sign out</button>
          </div>
        </div>
      </header>
      <main id="main" className="p-4">
        {newOrders.length > 0 && <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent px-4 py-3 text-white">
          <span className="font-semibold">New orders received · {newOrders.join(', ')}</span>
          <button type="button" className="rounded-full border border-white/60 px-4 py-2 text-sm" onClick={() => { setTab('active'); setNewOrders([]); }}>View active orders</button>
        </div>}
        <ErrorNote>{action.error || orders.error}</ErrorNote>
        {!data ? !orders.error && <Spinner /> : tab === 'active' ? (
          <div className="grid items-start gap-4 md:grid-cols-3">
            {columns.map(([title, statuses]) => {
              const list = data.active.filter((o: any) => (statuses as readonly string[]).includes(o.status) && match(o));
              return (
                <section key={title} aria-label={title} className="rounded-3xl bg-cream p-3">
                  <h2 className="px-2 pb-3 pt-1 text-xl">{title} <span className="text-muted">{list.length}</span></h2>
                  <div className="space-y-3">{list.map((o: any) => <Ticket key={o.number} order={o} now={now} prep={data.prepMinutes} act={act} busy={action.busy} />)}
                    {!list.length && <p className="px-2 pb-4 text-sm text-muted">Nothing here.</p>}</div>
                </section>
              );
            })}
          </div>
        ) : tab === 'done' ? (
          data.done.filter(match).length ? <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.done.filter(match).map((o: any) => <Ticket key={o.number} order={o} now={now} prep={data.prepMinutes} act={act} busy />)}</div>
            : <Empty title="No completed orders in the last 12 hours" />
        ) : !menu.data ? <Spinner /> : (
          <ul className="mx-auto max-w-2xl divide-y divide-line">
            {menu.data.products.filter((p: any) => p.name.toLowerCase().includes(query.toLowerCase())).map((p: any) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <span><span className="block font-semibold">{p.name}</span><span className="text-xs text-muted">{p.category}</span></span>
                <button type="button" role="switch" aria-checked={p.available} aria-label={`${p.name} available`} disabled={action.busy}
                  className={'min-h-12 w-36 rounded-full text-sm font-bold ' + (p.available ? 'bg-accent text-white' : 'bg-highlight text-white')}
                  onClick={() => action.run(async () => { await api(`/staff/products/${p.id}/availability`, { available: !p.available }); menu.reload(); })}>{p.available ? 'Available' : 'Sold out'}</button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
