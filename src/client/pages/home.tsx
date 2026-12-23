import { useEffect, type ReactNode } from 'react';
import { rupees } from '../../shared/pricing';
import { Link, navigate, Picture, useStore } from '../lib';
import { ProductCard } from './menu';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const time12 = (t: string) => new Date(`2000-01-01T${t}`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export function openStatus(hours: any[]) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const today = hours[now.getDay()], hm = now.toTimeString().slice(0, 5);
  const open = !today.closed && hm >= today.open && hm < today.close;
  return { open, day: now.getDay(), text: open ? `Open now until ${time12(today.close)}` : !today.closed && hm < today.open ? `Opens today at ${time12(today.open)}` : 'Closed for now' };
}

function Section({ eyebrow, title, action, children }: { eyebrow: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="wrap reveal mt-20 sm:mt-28">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3"><div><p className="eyebrow">{eyebrow}</p><h2 className="title mt-2">{title}</h2></div>{action}</div>
      {children}
    </section>
  );
}

export function HomePage() {
  const { catalog, openProduct, cart } = useStore();
  const { settings: s, products, reviews } = catalog;
  const specials = products.filter((p: any) => p.special).slice(0, 3);
  const best = products.filter((p: any) => p.bestseller).slice(0, 4);
  const season = products.filter((p: any) => p.collection);
  const status = openStatus(s.hours);
  const hero = specials[0];

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -40px' });
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <>
      <section className="wrap grid items-center gap-10 pt-8 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium"><span className={'size-2 rounded-full ' + (status.open ? 'bg-accent' : 'bg-highlight')} />{status.text}</p>
          <h1 className="mt-6 text-5xl leading-[1.02] sm:text-6xl lg:text-7xl">{s.heroTitle}</h1>
          <p className="mt-6 max-w-md text-base leading-relaxed text-muted sm:text-lg">{s.heroText}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" className="btn-primary" onClick={() => navigate(cart.length ? '/checkout' : '/menu')}>Order Now →</button>
            <Link to="/menu" className="btn-dark">Explore Menu</Link>
            <Link to="/reserve" className="btn-ghost">Reserve a Table</Link>
          </div>
          <p className="mt-10 font-display text-lg italic text-muted">“{s.tagline}.”</p>
        </div>
        <div className="relative mx-auto w-full max-w-[30rem] pb-8">
          <div className="overflow-hidden rounded-t-[999px] rounded-b-[2rem] bg-[#2b1a10] shadow-2xl">
            <img src={s.heroImage || "/images/photos/hero.webp"} alt="A welcoming café setting" width="1200" height="1600" fetchPriority="high" className="aspect-[4/5] w-full object-cover object-center" />
          </div>
          {hero && (
            <button type="button" onClick={() => openProduct(hero.id)} className="card absolute -left-2 bottom-0 flex items-center gap-3 p-3 pr-5 text-left sm:-left-8">
              <Picture product={hero} className="size-16 rounded-2xl" />
              <span><span className="eyebrow block">Today’s pour</span><span className="block font-display text-base">{hero.name}</span><span className="text-sm text-muted">{rupees(hero.price)}</span></span>
            </button>
          )}
        </div>
      </section>

      <Section eyebrow="Fresh today" title="Today’s specials" action={<Link to="/menu" className="btn-ghost btn-sm">Full menu →</Link>}>
        <div className="grid gap-5 md:grid-cols-3">{specials.map((p: any) => <ProductCard key={p.id} product={p} />)}</div>
      </Section>

      <Section eyebrow="Loved by regulars" title="Bestsellers">
        <div className="grid gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">{best.map((p: any) => <ProductCard key={p.id} product={p} />)}</div>
      </Section>

      {season.length > 0 && (
        <section className="wrap reveal mt-20 sm:mt-28">
          <div className="rounded-[2.5rem] bg-[#33231a] p-6 text-[#faf6ee] sm:p-12">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e2b27c]">Seasonal collection</p>
            <h2 className="title mt-2">{season[0].collection}</h2>
            <p className="mt-2 max-w-md text-sm text-[#d9c9b6]">Cardamom, jaggery and slow warmth, here while the evenings stay cool.</p>
            <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {season.slice(0, 4).map((p: any) => (
                <button type="button" key={p.id} onClick={() => openProduct(p.id)} className="group text-left">
                  <span className="block overflow-hidden rounded-3xl"><Picture product={p} className="aspect-square w-full transition duration-500 group-hover:scale-105" /></span>
                  <span className="mt-3 block font-display text-lg leading-tight">{p.name}</span><span className="text-sm text-[#d9c9b6]">{rupees(p.price)}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      <Section eyebrow="Come sit" title="Inside the café">
        <div className="grid auto-rows-[11rem] grid-cols-2 gap-3 sm:auto-rows-[15rem] md:grid-cols-3">
          {s.gallery.map((g: string, i: number) => (
            <figure key={g + i} className={'overflow-hidden rounded-3xl ' + (i % 4 === 0 || i % 4 === 3 ? 'col-span-2' : '')}>
              <img src={g.startsWith('scene:') ? `/images/photos/${['window', 'counter', 'table', 'shelf'].includes(g.slice(6)) ? g.slice(6) : 'window'}.webp` : g}
                alt={`${s.name} interior ${i + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
            </figure>
          ))}
        </div>
      </Section>

      {reviews.length > 0 && (
        <Section eyebrow="Kind words" title="From our regulars">
          <div className="grid gap-5 md:grid-cols-3">
            {reviews.slice(0, 3).map((r: any) => (
              <figure key={r.id} className="card p-6">
                <p className="text-caramel" aria-label={`${r.rating} out of 5 stars`}>{'★'.repeat(r.rating)}<span className="opacity-25">{'★'.repeat(5 - r.rating)}</span></p>
                <blockquote className="mt-3 font-display text-lg leading-snug">{r.comment}</blockquote>
                <figcaption className="mt-4 text-sm font-semibold">{r.author}</figcaption>
                {r.reply && <p className="mt-3 border-l-2 border-accent pl-3 text-xs text-muted">Café: {r.reply}</p>}
              </figure>
            ))}
          </div>
        </Section>
      )}

      <Section eyebrow="Visit" title="Find your corner">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="card p-6 sm:p-8">
            <h3 className="text-xl">Opening hours</h3>
            <dl className="mt-4 divide-y divide-line text-sm">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <div key={d} className={'flex justify-between py-2.5 ' + (d === status.day ? 'font-semibold text-accent-ink' : '')}>
                  <dt>{days[d]}{d === status.day ? ' · today' : ''}</dt><dd>{s.hours[d].closed ? 'Closed' : `${time12(s.hours[d].open)} – ${time12(s.hours[d].close)}`}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="card flex flex-col gap-4 p-6 sm:p-8">
            <h3 className="text-xl">Say hello</h3>
            <address className="text-sm not-italic leading-relaxed text-muted">{s.address}</address>
            <p className="text-sm"><a className="underline underline-offset-4" href={`tel:${s.phone.replace(/\s/g, '')}`}>{s.phone}</a><br /><a className="underline underline-offset-4" href={`mailto:${s.email}`}>{s.email}</a></p>
            <div className="mt-auto flex flex-wrap gap-3">
              <a className="btn-ghost" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address)}`}>Get directions ↗</a>
              <Link to="/reserve" className="btn-primary">Reserve a Table</Link>
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}
