import { useState } from 'react';
import { rupees } from '../../shared/pricing';
import { api, Empty, ErrorNote, Field, formData, Link, navigate, priceCart, Spinner, todayIST, useAction, useLoad, usePath, useStore, useStored, when } from '../lib';
import { time12 } from './home';
import { ProductCard } from './menu';

export function AuthForm({ title, allowRegister = true, initialMode = 'login', onDone }: { title: string; allowRegister?: boolean; initialMode?: 'login' | 'register'; onDone: (user: any) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const { busy, error, run, setError } = useAction();
  return (
    <form className="card mx-auto max-w-md space-y-4 p-6 sm:p-8" onSubmit={(e) => { const f = formData(e); run(async () => onDone((await api(`/auth/${mode}`, f)).user)); }}>
      <h1 className="text-3xl">{mode === 'login' ? title : 'Create your account'}</h1>
      {mode === 'register' && <><Field label="Name"><input className="field" name="name" required minLength={2} autoComplete="name" /></Field><Field label="Phone"><input className="field" name="phone" type="tel" required pattern="\+?[0-9 ]{10,15}" autoComplete="tel" /></Field></>}
      <Field label="Email"><input className="field" name="email" type="email" required autoComplete="email" /></Field>
      <Field label="Password" hint={mode === 'register' ? 'At least 8 characters' : undefined}><input className="field" name="password" type="password" required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></Field>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="btn-primary w-full" disabled={busy}>{busy ? 'One moment…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      {allowRegister && <button type="button" className="w-full text-sm underline" onClick={() => { setError(''); setMode(mode === 'login' ? 'register' : 'login'); }}>{mode === 'login' ? 'New here? Create an account' : 'I already have an account'}</button>}
    </form>
  );
}

export function AccountPage() {
  const { user, setUser, favorites, catalog } = useStore();
  const url = usePath();
  const [recent] = useStored<any[]>('bb-orders', []);
  const [bookings] = useStored<any[]>('bb-bookings', []);
  if (catalog.preview) return (
    <div className="wrap max-w-4xl py-12">
      <p className="eyebrow">Your café space</p>
      <h1 className="mt-2 text-4xl">Guest dashboard</h1>
      <p className="mt-3 max-w-xl text-sm text-muted">This local preview saves favourites and recent activity on this device. Registered accounts are available in the database-backed application.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <section className="card space-y-3 p-6">
          <h2 className="text-xl">Recent orders</h2>
          {recent.length ? <ul className="space-y-2">{recent.map((o) => <li key={o.number}><Link className="underline" to={`/order/${o.number}?t=${o.token}`}>Track {o.number}</Link></li>)}</ul> :
            <p className="text-sm text-muted">Your demo orders will appear here.</p>}
          <Link to="/menu" className="btn-primary btn-sm">Explore menu</Link>
        </section>
        <section className="card space-y-3 p-6">
          <h2 className="text-xl">Table bookings</h2>
          {bookings.length ? <ul className="space-y-2 text-sm">{bookings.map((b) => <li key={b.id}>{when(b.startsAt)} · {b.table}</li>)}</ul> :
            <p className="text-sm text-muted">No demo bookings on this device yet.</p>}
          <Link to="/reserve" className="btn-ghost btn-sm">Reserve a table</Link>
        </section>
      </div>
      <section className="mt-8">
        <h2 className="mb-4 text-2xl">Saved favourites</h2>
        {favorites.length ? <div className="grid gap-4 sm:grid-cols-3">{catalog.products.filter((p: any) => favorites.includes(p.id)).map((p: any) => <ProductCard key={p.id} product={p} />)}</div> :
          <p className="text-sm text-muted">Tap the heart on a menu item to save it here.</p>}
      </section>
    </div>
  );
  if (user === undefined) return <Spinner />;
  if (!user) return (
    <div className="wrap py-12">
      <AuthForm title="Welcome back" initialMode={url.searchParams.get('mode') === 'register' ? 'register' : 'login'} onDone={(u) => { setUser(u); const next = url.searchParams.get('next'); if (next?.startsWith('/') && !next.startsWith('//')) navigate(next); }} />
      {recent.length > 0 && <div className="mx-auto mt-6 max-w-md text-sm"><h2 className="text-lg">Recent orders on this device</h2><ul className="mt-2 space-y-1">{recent.map((o) => <li key={o.number}><Link className="underline" to={`/order/${o.number}?t=${o.token}`}>Track {o.number}</Link></li>)}</ul></div>}
      {favorites.length > 0 && <div className="mt-10"><h2 className="mb-4 text-2xl">Your saved picks</h2><div className="grid gap-4 sm:grid-cols-3">{catalog.products.filter((p: any) => favorites.includes(p.id)).map((p: any) => <ProductCard key={p.id} product={p} />)}</div></div>}
    </div>
  );
  return <Dashboard />;
}

function Dashboard() {
  const { user, setUser, catalog, favorites, setCart, openCart, toast } = useStore();
  const url = usePath();
  const tab = url.searchParams.get('tab') ?? 'orders';
  const { data, error, reload } = useLoad<any>('/me/summary');
  const profile = useAction(), cancel = useAction();
  const { loyalty } = catalog.settings;

  const reorder = (order: any) => {
    const lines = order.items.map((i: any) => ({ key: `${i.productId}:${[...i.optionIds].sort((a: number, b: number) => a - b).join(',')}`, productId: i.productId, optionIds: i.optionIds, qty: i.qty }));
    const good = lines.filter((l: any) => priceCart(catalog, [l]).rows[0]!.ok);
    setCart((c) => [...c.filter((x) => !good.some((g: any) => g.key === x.key)), ...good]);
    if (good.length < lines.length) toast('Some items are unavailable and were left out');
    if (good.length) openCart();
  };

  return (
    <div className="wrap py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">Your account</p><h1 className="mt-2 text-4xl">Hi, {user.name.split(' ')[0]}</h1></div>
        <div className="flex gap-2">
          {user.role !== 'customer' && <Link to="/staff" className="btn-dark btn-sm">Team dashboard</Link>}
          <button type="button" className="btn-ghost btn-sm" onClick={async () => { await api('/auth/logout', {}); localStorage.removeItem('bb-favorites'); location.assign('/'); }}>Sign out</button>
        </div>
      </div>
      {data && loyalty.enabled && <Link to="/account?tab=rewards" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-cream p-4">
        <span><span className="eyebrow block">Bloom rewards</span><span className="font-semibold">{data.points} points</span></span>
        <span className="text-sm text-muted">{data.points >= loyalty.redeemPoints ? 'Reward available at checkout' : `${loyalty.redeemPoints - data.points} points to your next reward`} →</span>
      </Link>}
      <nav className="mt-6 flex gap-2 overflow-x-auto" aria-label="Account sections">
        {[['orders', 'Orders'], ['favorites', 'Favourites'], ['rewards', 'Rewards'], ['reservations', 'Reservations'], ['profile', 'Profile']].map(([v, l]) => <Link key={v} to={`/account?tab=${v}`} aria-current={tab === v ? 'page' : undefined} className={'chip ' + (tab === v ? 'chip-on' : '')}>{l}</Link>)}
      </nav>
      <div className="mt-6">
        {error && <ErrorNote retry={reload}>{error}</ErrorNote>}
        {!data ? !error && <Spinner /> : tab === 'orders' ? (
          data.orders.length === 0 ? <Empty title="No orders yet"><Link to="/menu" className="btn-primary mt-3">Order something lovely</Link></Empty> :
          <ul className="space-y-3">{data.orders.map((o: any) => (
            <li key={o.number} className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <div><p className="font-semibold">{o.number} <span className="badge ml-1">{o.status.replace('_', ' ').toLowerCase()}</span></p><p className="text-sm text-muted">{o.items.map((i: any) => `${i.qty}× ${i.name}`).join(', ')}</p><p className="text-xs text-muted">{when(o.placedAt)} · {rupees(o.total)}</p></div>
              <div className="flex gap-2"><Link to={`/order/${o.number}`} className="btn-ghost btn-sm">{o.status === 'COMPLETED' && !data.reviewed.includes(o.number) ? 'Rate & view' : 'View'}</Link><button type="button" className="btn-primary btn-sm" onClick={() => reorder(o)}>Reorder</button></div>
            </li>
          ))}</ul>
        ) : tab === 'favorites' ? (
          favorites.length === 0 ? <Empty title="No favourites yet">Tap the heart on any item to save it.</Empty> :
          <div className="grid gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">{catalog.products.filter((p: any) => favorites.includes(p.id)).map((p: any) => <ProductCard key={p.id} product={p} />)}</div>
        ) : tab === 'rewards' ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-3xl bg-[#33231a] p-7 text-[#faf6ee]">
              <p className="text-xs uppercase tracking-widest text-[#e2b27c]">Bloom rewards</p>
              <p className="mt-3 font-display text-5xl">{data.points}<span className="ml-2 text-lg">points</span></p>
              <div className="mt-5 h-2.5 rounded-full bg-white/15" role="progressbar" aria-label="Progress to next reward" aria-valuenow={Math.min(data.points, loyalty.redeemPoints)} aria-valuemax={loyalty.redeemPoints}><div className="h-full rounded-full bg-[#e2b27c]" style={{ width: `${Math.min(100, (data.points / loyalty.redeemPoints) * 100)}%` }} /></div>
              <p className="mt-3 text-sm text-[#d9c9b6]">{!loyalty.enabled ? 'Rewards are paused at the moment.' : data.points >= loyalty.redeemPoints ? `You have ${rupees(loyalty.redeemValue)} off waiting. Tick it at checkout.` : `${loyalty.redeemPoints - data.points} more points for ${rupees(loyalty.redeemValue)} off.`}</p>
              <p className="mt-1 text-xs text-[#d9c9b6]">Earn {loyalty.pointsPer100} points for every ₹100, added when your order is completed.</p>
            </div>
            <div className="card p-6"><h2 className="text-xl">Points history</h2>
              <ul className="mt-3 divide-y divide-line text-sm">{data.ledger.map((l: any, i: number) => <li key={i} className="flex justify-between py-2"><span className="capitalize">{l.kind}{l.number ? ` · ${l.number}` : ''}</span><span className="font-semibold">{l.points > 0 ? '+' : ''}{l.points}</span></li>)}</ul>
              {!data.ledger.length && <p className="mt-2 text-sm text-muted">Nothing yet.</p>}</div>
          </div>
        ) : tab === 'reservations' ? (
          <div className="space-y-3">
            <Link to="/reserve" className="btn-primary">Book a table</Link>
            <ErrorNote>{cancel.error}</ErrorNote>
            {data.reservations.map((r: any) => (
              <div key={r.id} className="card flex flex-wrap items-center justify-between gap-3 p-5">
                <div><p className="font-semibold">{when(r.startsAt)}</p><p className="text-sm text-muted">{r.guests} guests · table {r.table} · {r.status}</p></div>
                {r.status === 'booked' && new Date(r.startsAt) > new Date() && <button type="button" className="btn-ghost btn-sm" disabled={cancel.busy} onClick={() => confirm('Cancel this booking?') && cancel.run(async () => { await api(`/reservations/${r.id}/cancel`, {}); reload(); })}>Cancel booking</button>}
              </div>
            ))}
            {!data.reservations.length && <Empty title="No bookings yet" />}
          </div>
        ) : (
          <form className="card max-w-lg space-y-4 p-6" onSubmit={(e) => { const form = e.currentTarget; const f = formData(e); profile.run(async () => { setUser((await api('/me/profile', f)).user); toast('Profile saved'); form.currentPassword.value = form.newPassword.value = ''; }); }}>
            <Field label="Name"><input className="field" name="name" defaultValue={user.name} required minLength={2} /></Field>
            <Field label="Phone"><input className="field" name="phone" defaultValue={user.phone} required /></Field>
            <Field label="Email"><input className="field opacity-60" value={user.email} disabled /></Field>
            <Field label="Current password"><input className="field" name="currentPassword" type="password" autoComplete="current-password" /></Field>
            <Field label="New password" hint="Leave blank to keep your current one"><input className="field" name="newPassword" type="password" minLength={8} autoComplete="new-password" /></Field>
            <ErrorNote>{profile.error}</ErrorNote>
            <button type="submit" className="btn-primary" disabled={profile.busy}>Save changes</button>
          </form>
        )}
      </div>
    </div>
  );
}

export function ReservePage() {
  const { user, catalog } = useStore();
  const [date, setDate] = useState(todayIST(1));
  const [guests, setGuests] = useState(2);
  const [time, setTime] = useState('');
  const [timeError, setTimeError] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [mine, setMine] = useStored<any[]>('bb-bookings', []);
  const slots = useLoad<any>(date ? `/reservations/slots?date=${date}&guests=${guests}` : null);
  const action = useAction();
  const upcoming = mine.filter((b) => new Date(b.startsAt) > new Date());

  if (done) return (
    <div className="wrap py-16"><div className="card mx-auto max-w-md p-8 text-center">
      <p className="eyebrow">{catalog.preview ? 'Demo booking' : 'Booked'}</p><h1 className="mt-2 text-3xl">{catalog.preview ? 'Demo booking saved' : 'See you soon'}</h1>
      {catalog.preview && <p className="mt-2 text-sm text-muted">This preview does not reserve a real café table.</p>}
      <p className="mt-3 text-muted">{when(done.startsAt)} · table {done.table} · {done.guests} guests</p>
      <p className="mt-3 text-sm text-muted" role="status">
        {done.emailStatus === 'sent' ? `Confirmation email sent to ${done.email}.` :
          done.emailStatus === 'failed' ? 'Your booking was saved, but the confirmation email could not be sent.' :
          'Your booking was saved. Email delivery is not configured yet.'}
      </p>
      <Link to={user ? '/account?tab=reservations' : '/menu'} className="btn-primary mt-5">{user ? 'View my bookings' : 'Browse the menu'}</Link>
      {!user && <button type="button" className="mt-3 block w-full text-sm underline" onClick={() => setDone(null)}>Manage this booking</button>}
    </div></div>
  );
  return (
    <div className="wrap max-w-2xl py-10">
      <p className="eyebrow">Stay a while</p><h1 className="mt-2 text-4xl">Reserve a table</h1>
      <form className="card mt-6 space-y-5 p-6" onSubmit={(e) => { const f = formData(e); action.run(async () => {
        if (!time) {
          setTimeError(true);
          document.getElementById('reservation-times')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        const r = await api('/reservations', { date, time, guests, name: f.name, phone: f.phone, email: f.email, notes: f.notes });
        setMine((m) => [{ ...r, guests }, ...m]); setDone({ ...r, guests, email: f.email });
      }); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date"><input className="field" type="date" value={date} min={todayIST()} max={todayIST(59)} required onChange={(e) => { setDate(e.target.value); setTime(''); }} /></Field>
          <Field label="Guests"><select className="field" value={guests} onChange={(e) => { setGuests(Number(e.target.value)); setTime(''); }}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</select></Field>
        </div>
        <Field label="Email for confirmation"><input className="field" name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={user?.email} placeholder="you@example.com" /></Field>
        <fieldset id="reservation-times"><legend className="label">Time</legend>
          <p className="mb-2 text-sm text-muted">Select an available time to continue.</p>
          {slots.error ? <ErrorNote retry={slots.reload}>{slots.error}</ErrorNote> : !slots.data ? <Spinner /> : slots.data.slots.some((s: any) => s.available) ? (
            <div className="flex flex-wrap gap-2">{slots.data.slots.filter((s: any) => s.available).map((s: any) => <button type="button" key={s.time} aria-pressed={time === s.time} className={'chip ' + (time === s.time ? 'chip-on' : '')} onClick={() => { setTime(s.time); setTimeError(false); }}>{time12(s.time)}</button>)}</div>
          ) : <p className="text-sm text-muted">No tables left that day. Try another date.</p>}
        </fieldset>
        {timeError && !time && <p role="alert" className="text-sm text-red-600">Please select an available time above.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><input className="field" name="name" required minLength={2} defaultValue={user?.name} /></Field>
          <Field label="Phone"><input className="field" name="phone" type="tel" required pattern="\+?[0-9 ]{10,15}" defaultValue={user?.phone} /></Field>
        </div>
        <Field label="Anything we should know?"><input className="field" name="notes" maxLength={300} /></Field>
        <ErrorNote>{action.error}</ErrorNote>
        {catalog.preview && <p className="text-sm text-muted">Preview bookings are saved locally and do not reserve a real café table. Emails require a configured mail provider.</p>}
        <p className="text-sm text-muted" role="status">{time ? `Selected time: ${time12(time)}` : 'No time selected yet.'}</p>
        <button type="submit" className="btn-primary w-full" disabled={action.busy}>{action.busy ? 'Saving booking…' : catalog.preview ? 'Confirm demo booking' : 'Confirm booking'}</button>
      </form>
      {!user && upcoming.length > 0 && (
        <div className="mt-8"><h2 className="text-xl">Booked from this device</h2>
          {upcoming.map((b) => <div key={b.id} className="card mt-3 flex items-center justify-between gap-3 p-4 text-sm"><span>{when(b.startsAt)} · table {b.table} · {b.guests} guests</span>
            <button type="button" className="btn-ghost btn-sm" onClick={() => confirm('Cancel this booking?') && action.run(async () => { await api(`/reservations/${b.id}/cancel`, { t: b.token }); setMine((m) => m.filter((x) => x.id !== b.id)); slots.reload(); })}>Cancel</button></div>)}
        </div>
      )}
    </div>
  );
}
