import type { JSX } from 'react';
/** Original vector artwork, retained for reference. */
const bg: Record<string, string> = {
  espresso: '#e7d3bd', cortado: '#ead9c4', black: '#dccbb8', latte: '#eed8cc', flatwhite: '#e6dccb', cappuccino: '#ebd2b4',
  coldbrew: '#d9c3a8', matcha: '#dbe3c8', strawmatcha: '#f0d5d1', hibiscus: '#f1d2d6', yuzu: '#efe7bd', cheesecake: '#e9d8bd',
  tiramisu: '#dfd0c0', croissant: '#efdcb9', bun: '#e8d3b8', cookie: '#ddcbb9', avotoast: '#dce2c6', sandwich: '#e7dcb8', bowl: '#e6d3df',
};

function Cup({ liquid, foam, small = false }: { liquid: string; foam?: 'rosetta' | 'heart' | 'dust' | 'crema'; small?: boolean }) {
  const r = small ? 46 : 58;
  return (
    <g>
      <circle cx="100" cy="106" r={r + 24} fill="#000" opacity=".08" />
      <circle cx="100" cy="100" r={r + 22} fill="#fbf7ef" />
      <circle cx="100" cy="100" r={r + 13} fill="none" stroke="#e3d8c5" strokeWidth="1.5" />
      <rect x={100 + r - 4} y="90" width="30" height="20" rx="10" fill="none" stroke="#fffdf8" strokeWidth="8" />
      <circle cx="100" cy="100" r={r} fill="#fffdf8" />
      <circle cx="100" cy="100" r={r - 7} fill={liquid} />
      {foam === 'rosetta' && <g fill="#f6e6cf">{[0, 1, 2, 3].map((i) => <path key={i} d={`M${74 + i * 5} ${84 + i * 12}q${26 - i * 5} ${20 - i * 2} ${52 - i * 10} 0q-${26 - i * 5} ${9 - i} -${52 - i * 10} 0z`} />)}<path d="M99 80h2v60h-2z" /></g>}
      {foam === 'heart' && <path d="M100 126C70 106 72 80 89 79c6 0 10 4 11 9 1-5 5-9 11-9 17 1 19 27-11 47z" fill="#f6e6cf" />}
      {foam === 'dust' && <g><circle cx="100" cy="100" r={r - 17} fill="#f1dfc4" /><g fill="#9a5b30">{Array.from({ length: 34 }, (_, i) => <circle key={i} cx={100 + Math.cos(i * 2.4) * (i * 0.9)} cy={100 + Math.sin(i * 2.4) * (i * 0.9)} r="1.4" />)}</g></g>}
      {foam === 'crema' && <path d={`M${100 - r + 20} 92q${r - 20} -24 ${2 * r - 40} 0`} fill="none" stroke="#d29a5b" strokeWidth="6" strokeLinecap="round" />}
    </g>
  );
}

function Glass({ layers, garnish }: { layers: [string, number][]; garnish?: string }) {
  let y = 170;
  return (
    <g>
      <ellipse cx="100" cy="173" rx="50" ry="8" fill="#000" opacity=".12" />
      <path d="M112 62l18-42" stroke="#8a6a4f" strokeWidth="5" strokeLinecap="round" />
      <clipPath id={`g${layers[0]![0].slice(1)}`}><path d="M60 45h80l-10 120q-1 8-9 8H79q-8 0-9-8z" /></clipPath>
      <g clipPath={`url(#g${layers[0]![0].slice(1)})`}>
        <rect x="55" y="40" width="90" height="140" fill="#fff" opacity=".5" />
        {layers.map(([c, h], i) => { y -= h; return <rect key={i} x="55" y={y} width="90" height={h + 4} fill={c} />; })}
        {[[72, 62, -12], [103, 74, 15], [84, 97, 8]].map(([x, yy, a], i) => <rect key={i} x={x} y={yy} width="28" height="26" rx="7" fill="#fff" opacity=".38" transform={`rotate(${a} ${x! + 14} ${yy! + 13})`} />)}
      </g>
      <path d="M60 45h80l-10 120q-1 8-9 8H79q-8 0-9-8z" fill="none" stroke="#fffdf8" strokeWidth="4" />
      <path d="M70 58l7 98" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".6" />
      {garnish && <g transform="translate(62 45)"><circle r="17" fill={garnish} /><circle r="12" fill="none" stroke="#fff" strokeWidth="2" opacity=".6" /><path d="M-12 0h24M0-12v24" stroke="#fff" strokeWidth="1.5" opacity=".6" /></g>}
    </g>
  );
}

const Plate = () => <g><circle cx="100" cy="107" r="82" fill="#000" opacity=".08" /><circle cx="100" cy="101" r="82" fill="#fbf7ef" /><circle cx="100" cy="101" r="66" fill="none" stroke="#e3d8c5" strokeWidth="1.5" /></g>;

const food: Record<string, JSX.Element> = {
  cheesecake: <g><path d="M45 130L150 62l8 62q-55 30-113 6z" fill="#f2dc9e" /><path d="M45 130L150 62l2 14-101 62z" fill="#7a3f20" /><path d="M51 133q55 22 107-9l1 8q-55 31-113 6z" fill="#c8955a" /></g>,
  tiramisu: <g><rect x="58" y="52" width="84" height="102" rx="14" fill="#fffdf8" stroke="#d8c8b0" strokeWidth="3" />{['#6d4128', '#f4e3c3', '#9b663f', '#f4e3c3', '#b98457'].map((c, i) => <rect key={i} x="64" y={70 + i * 16} width="72" height="16" fill={c} />)}<path d="M64 70q18-12 36-2t36 0v6H64z" fill="#57311d" /></g>,
  croissant: <g transform="rotate(-18 100 100)"><path d="M40 122q4-55 60-58 56 3 60 58-12 8-22-6-10-20-38-21-28 1-38 21-10 14-22 6z" fill="#d8913f" /><path d="M66 78q-8 18-4 36M88 67q-6 14-3 29M112 67q6 14 3 29M134 78q8 18 4 36" stroke="#a9622a" strokeWidth="5" fill="none" strokeLinecap="round" /><path d="M62 82q38-22 76 0" stroke="#f0bd6c" strokeWidth="7" fill="none" strokeLinecap="round" /></g>,
  bun: <g><circle cx="100" cy="100" r="50" fill="#c98742" /><path d="M100 101a7 7 0 1110-6 16 16 0 11-24 4 27 27 0 1142 8 39 39 0 11-64-20" fill="none" stroke="#8c4f24" strokeWidth="7" strokeLinecap="round" />{Array.from({ length: 14 }, (_, i) => <rect key={i} x={100 + Math.cos(i * 1.7) * (14 + i * 2.2)} y={100 + Math.sin(i * 1.7) * (14 + i * 2.2)} width="4" height="4" fill="#fff" />)}</g>,
  cookie: <g><circle cx="86" cy="108" r="43" fill="#8a5330" /><circle cx="120" cy="90" r="43" fill="#a4693d" /><g fill="#3f2316">{[[108, 72], [137, 88], [112, 108], [95, 90], [128, 114]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="7" />)}</g><g fill="#fff">{[[120, 82], [105, 96], [133, 102], [123, 98]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="4" height="3" />)}</g></g>,
  avotoast: <g transform="rotate(8 100 100)"><rect x="50" y="52" width="100" height="96" rx="26" fill="#c78b4a" /><rect x="58" y="60" width="84" height="80" rx="20" fill="#e9c58a" />{[0, 1, 2, 3].map((i) => <path key={i} d={`M${68 + i * 17} 128q-6-30 10-58 14 26 2 56z`} fill={i % 2 ? '#8fae4a' : '#a9c25c'} />)}<g fill="#c4432b">{Array.from({ length: 16 }, (_, i) => <circle key={i} cx={66 + ((i * 29) % 68)} cy={68 + ((i * 17) % 62)} r="2.2" />)}</g></g>,
  sandwich: <g><path d="M42 132l58-78 58 78z" fill="#c78b4a" /><path d="M52 127l48-63 48 63z" fill="#eecb8c" /><path d="M42 132q15 12 29 2t29 2 29-2 29-2v10H42z" fill="#6f9440" /><path d="M46 143h108l-6 9H52z" fill="#c78b4a" /><path d="M72 108l48 0M62 120h72M86 90h28" stroke="#9c6230" strokeWidth="4" strokeLinecap="round" /></g>,
  bowl: <g><circle cx="100" cy="101" r="60" fill="#8b5f7c" /><circle cx="100" cy="101" r="52" fill="#f7efe6" /><g fill="#b8874f">{Array.from({ length: 26 }, (_, i) => <circle key={i} cx={66 + ((i * 13) % 34)} cy={76 + ((i * 19) % 52)} r="4.5" />)}</g><g fill="#c23b53">{[[118, 78], [134, 98], [114, 100]].map(([x, y]) => <circle key={y} cx={x} cy={y} r="10" />)}</g><g fill="#3f4f86">{[[124, 120], [106, 130], [140, 118], [110, 117]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="7" />)}</g></g>,
};

const drinks: Record<string, JSX.Element> = {
  espresso: <Cup liquid="#5a2f18" foam="crema" small />, cortado: <Cup liquid="#a56a3c" foam="heart" small />,
  black: <Cup liquid="#3a2014" />, latte: <Cup liquid="#b77a4a" foam="rosetta" />, flatwhite: <Cup liquid="#a86a3b" foam="heart" />,
  cappuccino: <Cup liquid="#a86a3b" foam="dust" />,
  coldbrew: <Glass layers={[['#4a2815', 70], ['#8a5430', 18], ['#f3e2c6', 26]]} />,
  matcha: <Glass layers={[['#f2ead6', 60], ['#b3c47c', 22], ['#7f9a47', 34]]} />,
  strawmatcha: <Glass layers={[['#cf5563', 34], ['#f6ebe0', 46], ['#86a14c', 36]]} />,
  hibiscus: <Glass layers={[['#9d2449', 70], ['#c9466a', 44]]} garnish="#e58a2e" />,
  yuzu: <Glass layers={[['#e6c64a', 60], ['#f2dd7d', 54]]} garnish="#7ea049" />,
};

export function Art({ kind, className = '', label }: { kind: string; className?: string; label?: string }) {
  if (kind.startsWith('scene:')) return <Scene kind={kind.slice(6)} className={className} label={label} />;
  return (
    <svg viewBox="0 0 200 200" className={className} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label ?? kind}>
      <rect x="-300" y="-300" width="800" height="800" fill={bg[kind] ?? bg.latte} />
      <path d="M-300 150H-10Q60 112 120 150T210 140L500 140V500H-300z" fill="#fff" opacity=".22" />
      {drinks[kind] ?? <><Plate />{food[kind] ?? food.cookie}</>}
    </svg>
  );
}

function Scene({ kind, className, label }: { kind: string; className: string; label?: string }) {
  const leaf = (x: number, y: number, a: number, c = '#5f7d48') => <ellipse key={`${x}${y}${a}`} cx={x} cy={y} rx="11" ry="28" fill={c} transform={`rotate(${a} ${x} ${y})`} />;
  const pot = (x: number, y: number) => <g>{[leaf(x - 20, y - 22, -45), leaf(x, y - 36, 4, '#4d6b3c'), leaf(x + 21, y - 22, 46), leaf(x - 8, y - 20, -14, '#7b9660')]}<path d={`M${x - 24} ${y}h48l-7 40h-34z`} fill="#b9603f" /></g>;
  const mug = (x: number, y: number, c: string) => <g><path d={`M${x} ${y}h30v22q0 12-15 12t-15-12z`} fill={c} /><path d={`M${x + 30} ${y + 6}q14 0 10 10t-12 8`} fill="none" stroke={c} strokeWidth="5" /></g>;
  const scenes: Record<string, JSX.Element> = {
    window: <g><rect width="400" height="300" fill="#e9d3b4" /><path d="M90 230V110a100 80 0 01200 0v120z" fill="#c5d5cf" /><circle cx="236" cy="92" r="24" fill="#f7dc9b" /><path d="M90 230V110a100 80 0 01200 0v120M190 30v200M90 140h200" fill="none" stroke="#6e4a33" strokeWidth="7" /><rect y="230" width="400" height="70" fill="#8a5b3c" />{pot(52, 204)}{mug(214, 196, '#fbf7ef')}<path d="M220 188q-7-10 0-19M235 188q-7-10 0-19" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" /></g>,
    counter: <g><rect width="400" height="300" fill="#4a3022" /><rect y="200" width="400" height="100" fill="#d9b98c" />{[70, 200, 330].map((x) => <g key={x}><path d={`M${x} 0v54`} stroke="#c48a52" strokeWidth="3" /><path d={`M${x - 30} 82q4-32 30-32t30 32z`} fill="#c48a52" /><path d={`M${x - 24} 82L${x - 62} 200h124L${x + 24} 82z`} fill="#f7dc9b" opacity=".14" /></g>)}<rect x="86" y="118" width="142" height="82" rx="12" fill="#cfc8bd" /><rect x="100" y="132" width="114" height="18" rx="9" fill="#6b625a" /><path d="M126 150h14v16h-14zM176 150h14v16h-14z" fill="#3b342f" />{mug(116, 176, '#fbf7ef')}{mug(166, 176, '#fbf7ef')}{pot(316, 170)}</g>,
    table: <g><rect width="400" height="300" fill="#a8714a" />{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${35 + i * 62}h400`} stroke="#935f3b" strokeWidth="3" />)}<circle cx="132" cy="132" r="74" fill="#fbf7ef" /><circle cx="132" cy="132" r="46" fill="#b77a4a" /><path d="M132 160c-28-18-27-42-11-43 6 0 9 4 11 8 2-4 5-8 11-8 16 1 17 25-11 43z" fill="#f6e6cf" /><g transform="rotate(12 285 190)"><rect x="220" y="130" width="130" height="120" rx="6" fill="#f1e9da" /><path d="M285 130v120" stroke="#d8c8b0" strokeWidth="3" />{[150, 168, 186, 204, 222].map((y) => <path key={y} d={`M234 ${y}h38M298 ${y}h38`} stroke="#b7a58d" strokeWidth="4" strokeLinecap="round" />)}</g><circle cx="300" cy="66" r="34" fill="#b9603f" />{[leaf(284, 52, -40), leaf(318, 54, 40), leaf(300, 40, 0, '#7b9660')]}</g>,
    shelf: <g><rect width="400" height="300" fill="#dce3cb" />{[110, 214].map((y) => <rect key={y} x="30" y={y} width="340" height="10" rx="4" fill="#8a5b3c" />)}{[52, 112, 172].map((x, i) => <g key={x}><rect x={x} y="46" width="46" height="64" rx="8" fill={['#a84f32', '#33231a', '#c48a52'][i]} /><rect x={x + 8} y="68" width="30" height="22" rx="3" fill="#faf6ee" /></g>)}{pot(304, 70)}{mug(58, 180, '#faf6ee')}{mug(122, 180, '#a84f32')}{mug(186, 180, '#4d6b3c')}{[262, 312].map((x) => <g key={x}><rect x={x} y="150" width="40" height="64" rx="10" fill="#fff" opacity=".65" /><rect x={x + 3} y="178" width="34" height="33" rx="6" fill="#6d4128" /><rect x={x + 6} y="142" width="28" height="10" rx="3" fill="#8a5b3c" /></g>)}</g>,
  };
  return <svg viewBox="0 0 400 300" className={className} preserveAspectRatio="xMidYMid slice" role="img" aria-label={label ?? `Illustration of our ${kind}`}>{scenes[kind] ?? scenes.window}</svg>;
}
