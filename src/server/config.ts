import { existsSync, readFileSync } from 'node:fs';

// Tiny .env loader; real environment variables win.
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.trim().replace(/^["']|["']$/g, '');
  }
}
export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/brewbloom',
  production: process.env.NODE_ENV === 'production',
  appOrigin: process.env.APP_ORIGIN ?? '',
  trustProxy: process.env.TRUST_PROXY === 'true',
  razorpay: {
    apiUrl: process.env.RAZORPAY_API_URL ?? 'https://api.razorpay.com',
    keyId: process.env.RAZORPAY_KEY_ID ?? '',
    keySecret: process.env.RAZORPAY_KEY_SECRET ?? '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? '',
  },
};
export const razorpayEnabled = () => Boolean(config.razorpay.keyId && config.razorpay.keySecret && config.razorpay.webhookSecret);
