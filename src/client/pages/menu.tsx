import { useMemo, useState } from 'react';
import { groupOptions, resolveOptions, rupees, unitPrice } from '../../shared/pricing';
import { Empty, Modal, Picture, Stepper, usePath, useStore } from '../lib';

const dietLabel: Record<string, string> = { vegan: 'Vegan', vegetarian: 'Vegetarian', 'non-veg': 'Contains egg / non-veg' };

export function DietMark({ diet }: { diet: string }) {
  const color = diet === 'non-veg' ? '#a8392a' : '#3f7d3a';
  return <span title={dietLabel[diet]} className="inline-grid size-4 shrink-0 place-items-center rounded-[4px] border-2" style={{ borderColor: color }}><span className="size-1.5 rounded-full" style={{ background: color }} /><span className="sr-only">{dietLabel[diet]}</span></span>;
}

/** Can this item be made without the allergen (by choosing another option)? */
export function canAvoid(p: any, allergen: string) {
  return !p.allergens.includes(allergen) && groupOptions<any>(p.options).every((g) => g.multi || g.items.some((o) => o.allergen !== allergen));
}

export function ProductCard({ product: p }: { product: any }) {
  const { openProduct, toggleFavorite, favorites } = useStore();
  const fav = favorites.includes(p.id);
  return (
    <article className="group card relative flex flex-col overflow-hidden">
      <button type="button" onClick={() => openProduct(p.id)} className="block overflow-hidden text-left" aria-label={`View ${p.name}`}>
        <Picture product={p} className={'aspect-[5/4] w-full transition duration-500 group-hover:scale-[1.04] ' + (p.available ? '' : 'opacity-50 grayscale')} />
      </button>
      <button type="button" aria-pressed={fav} aria-label={`${fav ? 'Remove' : 'Save'} ${p.name} ${fav ? 'from' : 'to'} favourites`} onClick={() => toggleFavorite(p.id)}
        className="absolute right-3 top-3 grid size-10 place-items-center rounded-full bg-surface/90 text-lg text-highlight-ink shadow">{fav ? '♥' : '♡'}</button>
      {!p.available && <span className="badge absolute left-3 top-3 bg-ink text-bg">Sold out</span>}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2"><h3 className="text-lg">{p.name}</h3><DietMark diet={p.diet} /></div>
        <p className="mt-1.5 line-clamp-2 text-sm text-muted">{p.description}</p>
        <p className="mt-2 text-xs text-muted">{[p.veganOption && 'Vegan option', p.allergens.length ? 'Contains ' + p.allergens.join(', ') : ''].filter(Boolean).join(' · ')}</p>
        <div className="mt-auto flex items-center justify-between pt-4">
          <span className="font-semibold">{rupees(p.price)}</span>
          <button type="button" className="btn-primary btn-sm" disabled={!p.available} onClick={() => openProduct(p.id)}>{p.available ? 'Add +' : 'Sold out'}</button>
        </div>
      </div>
    </article>
  );
}

export function ProductModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { catalog, addToCart, toggleFavorite, favorites } = useStore();
  const p = catalog.products.find((x: any) => x.id === id);
  const [selected, setSelected] = useState<number[]>(() => p?.options.filter((o: any) => o.isDefault).map((o: any) => o.id) ?? []);
  const [qty, setQty] = useState(1);
  if (!p) return null;
  const chosen = resolveOptions<any>(p.options, selected.filter((i) => p.options.some((o: any) => o.id === i)));
  const allergens = [...new Set([...p.allergens, ...chosen.map((o) => o.allergen).filter(Boolean)])];
  const pick = (group: any, id: number) => setSelected((s) => group.multi
    ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])
    : [...s.filter((x) => !group.items.some((o: any) => o.id === x)), id]);
  return (
    <Modal label={p.name} onClose={onClose}>
      <div className="grid max-h-[inherit] overflow-y-auto md:grid-cols-[2fr_3fr] md:overflow-hidden">
        <div className="relative md:min-h-[32rem]">
          <Picture product={p} className="h-52 w-full md:absolute md:inset-0 md:h-full" />
          <button type="button" onClick={onClose} aria-label="Close" className="absolute left-3 top-3 grid size-10 place-items-center rounded-full bg-surface/90 text-xl shadow">×</button>
        </div>
        <div className="flex flex-col md:max-h-[min(92dvh,52rem)]">
          <div className="flex-1 space-y-5 p-5 sm:p-7 md:overflow-y-auto">
            <div>
              <div className="flex items-center gap-2"><DietMark diet={p.diet} /><span className="eyebrow">{p.category}</span></div>
              <h2 className="mt-2 text-3xl">{p.name}</h2>
              <p className="mt-2 text-sm text-muted">{p.description}</p>
              <button type="button" className="mt-3 text-sm font-semibold text-highlight-ink" onClick={() => toggleFavorite(p.id)}>{favorites.includes(p.id) ? '♥ Saved to favourites' : '♡ Save to favourites'}</button>
            </div>
            {groupOptions<any>(p.options).map((g) => (
              <fieldset key={g.name}>
                <legend className="label">{g.name}{g.multi ? ' (optional)' : ''}</legend>
                <div className="flex flex-wrap gap-2">
                  {g.items.map((o) => {
                    const on = chosen.some((c) => c.id === o.id);
                    return (
                      <label key={o.id} className={'chip cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-caramel ' + (on ? 'chip-on' : '')}>
                        <input type={g.multi ? 'checkbox' : 'radio'} name={g.name} className="sr-only" checked={on} onChange={() => pick(g, o.id)} />
                        {o.name}{o.price > 0 && <span className="opacity-70">+{rupees(o.price)}</span>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            <p className="rounded-xl bg-cream px-4 py-3 text-xs text-muted"><strong className="text-ink">Allergens with your choices: </strong>{allergens.join(', ') || 'none listed'}. Our kitchen handles nuts, dairy and gluten, so tell us about allergies at checkout.</p>
          </div>
          <div className="sticky bottom-0 flex items-center gap-3 border-t border-line bg-surface p-4 sm:px-7">
            <Stepper value={qty} onChange={setQty} label={p.name} />
            <button type="button" className="btn-primary flex-1" disabled={!p.available} onClick={() => { addToCart(p.id, chosen.map((o) => o.id), qty); onClose(); }}>
              {p.available ? `Add to cart · ${rupees(unitPrice(p.price, chosen) * qty)}` : 'Sold out today'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function MenuPage() {
  const { catalog } = useStore();
  const url = usePath();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(url.searchParams.get('category') ?? 'All');
  const [diet, setDiet] = useState('');
  const [avoid, setAvoid] = useState<string[]>([]);
  const list = useMemo(() => catalog.products.filter((p: any) =>
    (category === 'All' || p.category === category) &&
    (!query || `${p.name} ${p.description} ${p.category}`.toLowerCase().includes(query.trim().toLowerCase())) &&
    (!diet || (diet === 'vegan' ? p.diet === 'vegan' || p.veganOption : p.diet !== 'non-veg')) &&
    avoid.every((a) => canAvoid(p, a))), [catalog, query, category, diet, avoid]);
  const clear = () => { setQuery(''); setCategory('All'); setDiet(''); setAvoid([]); };
  const sections = catalog.categories.map((c: any) => ({ ...c, items: list.filter((p: any) => p.categoryId === c.id) })).filter((c: any) => c.items.length);
  return (
    <div className="wrap py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">Made to order</p><h1 className="mt-2 text-4xl sm:text-5xl">The menu</h1></div>
        <input type="search" className="field sm:max-w-72" placeholder="Search latte, matcha, croissant…" aria-label="Search the menu" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="sticky top-16 z-20 -mx-5 mt-6 space-y-2 border-b border-line bg-bg/95 px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Categories">
          {['All', ...catalog.categories.map((c: any) => c.name)].map((c) => <button type="button" key={c} aria-pressed={category === c} className={'chip ' + (category === c ? 'chip-on' : '')} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
        <div className="flex gap-2 overflow-x-auto text-xs" role="group" aria-label="Dietary filters">
          {[['vegetarian', 'Vegetarian'], ['vegan', 'Vegan friendly']].map(([v, l]) => <button type="button" key={v} aria-pressed={diet === v} className={'chip min-h-8 text-xs ' + (diet === v ? 'chip-on' : '')} onClick={() => setDiet(diet === v ? '' : v!)}>{l}</button>)}
          {[['dairy', 'No dairy'], ['gluten', 'No gluten'], ['tree nuts', 'No tree nuts']].map(([v, l]) => <button type="button" key={v} aria-pressed={avoid.includes(v!)} className={'chip min-h-8 text-xs ' + (avoid.includes(v!) ? 'chip-on' : '')} onClick={() => setAvoid((a) => a.includes(v!) ? a.filter((x) => x !== v) : [...a, v!])}>{l}</button>)}
        </div>
      </div>
      <p className="sr-only" role="status">{list.length} items</p>
      {sections.length === 0 && <div className="mt-8"><Empty title="Nothing matches yet"><button type="button" className="btn-ghost mt-3" onClick={clear}>Clear filters</button></Empty></div>}
      {sections.map((c: any) => (
        <section key={c.id} className="mt-10" aria-labelledby={`cat-${c.id}`}>
          <h2 id={`cat-${c.id}`} className="mb-4 text-2xl">{c.name}</h2>
          <div className="grid gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{c.items.map((p: any) => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      ))}
    </div>
  );
}
