import { useEffect, useState } from 'react';
import { rupees } from '../../shared/pricing';
import { api, Empty, ErrorNote, Link, useAction, useLoad, when } from '../lib';

const stages: Record<string, [string,string]> = {
  NEW:['ACCEPTED','Accept'], ACCEPTED:['PREPARING','Start preparing'],
  PREPARING:['READY','Mark ready'], READY:['COMPLETED','Complete']
};

export function TeamPreview({ owner = false }: { owner?: boolean }) {
  const data = useLoad<any>('/preview/team');
  const action = useAction();
  const [tab, setTab] = useState('orders');
  useEffect(() => { const timer = setInterval(data.reload, 2500); return () => clearInterval(timer); }, []);
  const orders: any[] = data.data?.orders ?? [];
  const completed = orders.filter(o=>o.status==='COMPLETED');
  const active = orders.filter(o=>!['COMPLETED','CANCELLED'].includes(o.status));
  const update = (number: string, status: string) => action.run(async () => {
    await api(`/preview/orders/${number}/status`,{status}); data.reload();
  });
  return (
    <main className="wrap min-h-dvh py-8">
      <p className="eyebrow">Local café workspace · demo</p>
      <h1 className="mt-2 text-4xl">{owner ? 'Owner dashboard' : 'Kitchen dashboard'}</h1>
      <p className="mt-2 text-sm text-muted">Changes are saved to the local preview database. This workspace is for demonstration.</p>
      <nav className="my-5 flex flex-wrap gap-2" aria-label="Workspace">
        <Link to="/" className="btn-ghost btn-sm">Customer site</Link>
        <Link to="/kitchen" className={owner ? 'btn-ghost btn-sm' : 'btn-primary btn-sm'}>Kitchen</Link>
        <Link to="/owner" className={owner ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}>Owner</Link>
      </nav>
      <ErrorNote>{data.error || action.error}</ErrorNote>
      {owner && <>
        <div className="grid gap-3 sm:grid-cols-3">
          {[['Completed sales',rupees(completed.reduce((s,o)=>s+o.total,0))],['Completed orders',completed.length],['Active orders',active.length]].map(([label,value]) =>
            <div key={label} className="card p-5"><p className="text-sm text-muted">{label}</p><p className="mt-2 font-display text-3xl">{value}</p></div>)}
        </div>
        <nav className="my-5 flex flex-wrap gap-2" aria-label="Owner sections">
          {[['orders','Orders'],['bookings','Reservations'],['menu','Menu availability']].map(([key,label]) =>
            <button key={key} className={'chip '+(tab===key?'chip-on':'')} onClick={()=>setTab(key!)}>{label}</button>)}
        </nav>
      </>}
      {owner && tab==='bookings' ? (
        <section className="card p-5"><h2 className="text-xl">Reservations</h2>
          {data.data?.bookings.length ? <ul className="divide-y divide-line">{data.data.bookings.map((b:any)=><li key={b.id} className="py-3">{when(b.startsAt)} · {b.table} · {b.guests} guests</li>)}</ul> : <p className="mt-3 text-sm text-muted">No reservations yet.</p>}
        </section>
      ) : owner && tab==='menu' ? (
        <section className="card p-5"><h2 className="text-xl">Menu availability</h2>
          <ul className="divide-y divide-line">{data.data?.products.map((p:any)=><li key={p.id} className="flex items-center justify-between gap-3 py-3">
            <span>{p.name} · {rupees(p.price)}</span>
            <button className="btn-ghost btn-sm" disabled={action.busy} onClick={()=>action.run(async()=>{await api(`/preview/products/${p.id}`,{available:!p.available});data.reload();})}>{p.available?'Available':'Sold out'}</button>
          </li>)}</ul>
        </section>
      ) : <>
        {!orders.length && <Empty title="No orders yet"><Link to="/menu" className="btn-primary mt-3">Place a customer order</Link></Empty>}
        <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(owner ? orders : active).map(o=><article key={o.number} className="card space-y-3 p-5">
            <div className="flex items-start justify-between gap-2"><h2 className="text-xl">{o.number}</h2><span className="badge">{o.status.toLowerCase()}</span></div>
            <p className="text-sm text-muted">{o.name} · {o.type} · {when(o.placedAt)}</p>
            {o.allergyNote && <p className="rounded-xl bg-highlight p-3 font-semibold text-white">Allergy: {o.allergyNote}</p>}
            <ul className="divide-y divide-line">{o.items.map((i:any,n:number)=><li key={n} className="py-2">{i.qty} × {i.name}<span className="block text-xs text-muted">{i.options}</span></li>)}</ul>
            {o.notes && <p className="text-sm">Note: {o.notes}</p>}
            <p className="font-semibold">Collect {rupees(o.total)}</p>
            {!owner && stages[o.status] && <button className="btn-primary w-full" disabled={action.busy} onClick={()=>update(o.number,stages[o.status]![0])}>{stages[o.status]![1]}</button>}
          </article>)}
        </div>
        {!owner && orders.length>0 && !active.length && <Empty title="All caught up">New orders will appear here.</Empty>}
      </>}
    </main>
  );
}
