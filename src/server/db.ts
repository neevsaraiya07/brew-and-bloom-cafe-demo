import { readFileSync } from 'node:fs';
import { config } from './config';
import { Pool, type Queryable } from './pg';

export const db = new Pool(config.databaseUrl);
export type { Queryable };
export const migrate = () => db.exec(readFileSync('db/schema.sql', 'utf8'));

export type Settings = {
  name: string; tagline: string; heroTitle: string; heroText: string;
  address: string; phone: string; email: string; logoUrl: string; heroImage: string;
  instagram: string; facebook: string; x: string;
  accent: string; highlight: string; defaultTheme: 'light' | 'dark';
  taxPercent: number; ordersPaused: boolean; prepMinutes: number;
  hours: { open: string; close: string; closed: boolean }[];
  loyalty: { enabled: boolean; pointsPer100: number; redeemPoints: number; redeemValue: number };
  gallery: string[];
};

export const defaultSettings: Settings = {
  name: 'Brew & Bloom Café',
  tagline: 'Slow coffee, bright days',
  heroTitle: 'Coffee worth slowing down for.',
  heroText: 'Single-origin espresso, stone-whisked matcha and bakes pulled from the oven each morning. Order ahead, or stay a while.',
  address: '12 Gulmohar Lane, Navrangpura, Ahmedabad 380009',
  phone: '8758718764',
  email: 'saraiyaneev@gmail.com',
  logoUrl: '', heroImage: '',
  instagram: 'https://instagram.com/', facebook: 'https://facebook.com/', x: 'https://x.com/',
  accent: '#4d6b3c', highlight: '#a84f32', defaultTheme: 'light',
  taxPercent: 5, ordersPaused: false, prepMinutes: 12,
  hours: Array.from({ length: 7 }, (_, d) => ({ open: '08:00', close: d === 5 || d === 6 ? '23:00' : '22:00', closed: false })),
  loyalty: { enabled: true, pointsPer100: 10, redeemPoints: 100, redeemValue: 7500 },
  gallery: ['scene:window', 'scene:counter', 'scene:table', 'scene:shelf'],
};

export async function getSettings(q: Queryable = db): Promise<Settings> {
  const { rows } = await q.query<{ data: Settings }>('SELECT data FROM cafe_settings WHERE id = 1');
  return { ...defaultSettings, ...rows[0]?.data };
}
