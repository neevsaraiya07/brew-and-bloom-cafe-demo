import { resolveOptions, unitPrice, totals } from '../shared/pricing';

export const isPresentation = () => Boolean((window as any).__CAFE_PRESENTATION__);
let catalogPromise: Promise<any> | undefined;
const key = 'bb-presentation-data-v1';
function read() {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? {orders:[], bookings:[], availability:{}}; }
  catch { return {orders:[], bookings:[], availability:{}}; }
}
function save(data: any) { localStorage.setItem(key, JSON.stringify(data)); }
function id() { return crypto.randomUUID(); }

/** Browser-only presentation data. No real bookings, accounts or payments. */
export async function presentationApi(path: string, body: any = {}, method = 'GET') {
  catalogPromise ??= fetch('/demo-catalog.json').then(r => {
    if (!r.ok) throw Error('Could not load the café menu.');
    return r.json();
  });
  const catalog = structuredClone(await catalogPromise);
  const data = read();
  catalog.preview = true;
  catalog.tables = [{id:1,label:'Table 1',seats:2},{id:2,label:'Table 2',seats:4},{id:3,label:'Table 3',seats:8}];
  catalog.products.forEach((p:any) => { if (p.id in data.availability) p.available = data.availability[p.id]; });
  const url = new URL(path, location.origin), route = url.pathname;
  if (route === '/catalog') return catalog;
  if (route === '/me') return {user:null};
  if (route === '/preview/team') return {orders:[...data.orders].reverse().map((x:any)=>x.order),
    bookings:[...data.bookings].reverse(), products:catalog.products};
  const stage = route.match(/^\/preview\/orders\/([^/]+)\/status$/);
  if (stage && method === 'POST') {
    const row = data.orders.find((x:any)=>x.number===stage[1]);
    const next:Record<string,string> = {NEW:'ACCEPTED',ACCEPTED:'PREPARING',PREPARING:'READY',READY:'COMPLETED'};
    if (!row || next[row.order.status] !== body.status) throw Error('Choose the next order stage.');
    row.order.status=body.status; save(data); return {ok:true};
  }
  const product = route.match(/^\/preview\/products\/(\d+)$/);
  if (product && method === 'POST') {
    if (typeof body.available !== 'boolean') throw Error('Invalid availability.');
    data.availability[product[1]!] = body.available; save(data); return {ok:true};
  }
  if (route === '/quote' || route === '/orders' && method === 'POST') {
    if (!body.items?.length) throw Error('Your cart is empty.');
    if (body.couponCode || body.redeem) throw Error('Coupons and rewards require the full application.');
    const items = body.items.map((line:any) => {
      const p=catalog.products.find((x:any)=>x.id===line.productId && x.available);
      if (!p || !Number.isInteger(line.qty) || line.qty<1 || line.qty>20) throw Error('Invalid cart item.');
      const options=resolveOptions(p.options,line.optionIds??[]);
      return {name:p.name,qty:line.qty,unit:unitPrice(p.price,options),options:options.map((o:any)=>o.name).join(' · ')};
    });
    const sum=totals(items.reduce((s:number,i:any)=>s+i.qty*i.unit,0),0,0,catalog.settings.taxPercent);
    if (route==='/quote') return sum;
    if (!body.name || !body.phone) throw Error('Enter your name and phone.');
    const number='DEMO-'+String(data.orders.length+1).padStart(4,'0'), token=id();
    data.orders.push({number,token,order:{number,name:body.name,type:body.type,placedAt:new Date().toISOString(),
      status:'NEW',paymentStatus:'due',items,...sum,allergyNote:body.allergyNote,notes:body.notes}});
    save(data); return {number,token};
  }
  const cancel=route.match(/^\/orders\/([^/]+)\/cancel$/);
  if (cancel && method === 'POST') {
    const row=data.orders.find((x:any)=>x.number===cancel[1] && x.token===body.t);
    if (!row || row.order.status!=='NEW') throw Error('Only new orders can be cancelled.');
    row.order.status='CANCELLED'; row.order.paymentStatus='not_charged'; save(data); return {ok:true};
  }
  const order=route.match(/^\/orders\/([^/]+)$/);
  if (order) {
    const row=data.orders.find((x:any)=>x.number===order[1] && x.token===url.searchParams.get('t'));
    if (!row) throw Error('Order not found.');
    return {order:row.order};
  }
  const free = (date:string,time:string,guests:number) => {
    const at=Date.parse(date+'T'+time+':00+05:30');
    if (!Number.isFinite(at) || at<Date.now()+1800000 || at>Date.now()+60*86400000) return null;
    return catalog.tables.find((t:any)=>t.seats>=guests && !data.bookings.some((b:any)=>
      b.table===t.label && Math.abs(Date.parse(b.startsAt)-at)<90*60000));
  };
  if (route === '/reservations/slots') {
    const date=url.searchParams.get('date')??'', guests=Number(url.searchParams.get('guests'));
    const day=catalog.settings.hours[new Date(date+'T12:00:00+05:30').getUTCDay()];
    if (!day || day.closed || guests<1 || guests>8) return {slots:[]};
    const mins=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3));
    const slots=[];
    for(let m=mins(day.open);m<=mins(day.close)-60;m+=30) {
      const time=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
      slots.push({time,available:!!free(date,time,guests)});
    }
    return {slots};
  }
  if (route === '/reservations' && method === 'POST') {
    const table=free(body.date,body.time,body.guests);
    if (!table || !body.name || !body.email) throw Error('Choose an available time and enter your details.');
    const booking={id:id(),token:id(),name:body.name,startsAt:body.date+'T'+body.time+':00+05:30',table:table.label,guests:body.guests};
    data.bookings.push(booking); save(data); return {...booking,emailStatus:'not_configured'};
  }
  const cancelBooking=route.match(/^\/reservations\/([^/]+)\/cancel$/);
  if (cancelBooking && method === 'POST') {
    data.bookings=data.bookings.filter((x:any)=>!(x.id===cancelBooking[1] && x.token===body.t));
    save(data); return {ok:true};
  }
  throw Error('This feature is available in the full application.');
}
