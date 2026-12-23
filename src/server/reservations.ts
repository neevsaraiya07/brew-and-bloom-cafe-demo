import { z } from 'zod';
import { token } from './auth';
import { db, getSettings, type Queryable, type Settings } from './db';
import { publish } from './events';
import { HttpError, type User } from './http';
import { phone } from './orders';
import { sendReservationMail } from '../shared/reservation-mail.mjs';

export const reservationSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time'),
  guests: z.number().int().min(1).max(12),
  name: z.string().trim().min(2, 'Enter your name').max(60), phone,
  email: z.string().trim().email('Enter a valid email address').max(254),
  notes: z.string().trim().max(300).default(''),
});
const toDate = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Half-hour start times from opening until an hour before closing. */
function slotTimes(settings: Settings, date: string) {
  const day = settings.hours[new Date(`${date}T12:00:00+05:30`).getUTCDay()]!;
  const out: string[] = [];
  if (day.closed) return out;
  for (let m = minutes(day.open); m <= minutes(day.close) - 60; m += 30) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
}
const bookable = (at: Date) => at.getTime() > Date.now() + 30 * 60_000 && at.getTime() < Date.now() + 60 * 86_400_000;

async function freeTable(q: Queryable, at: Date, guests: number) {
  const { rows } = await q.query(`SELECT id, label FROM tables t WHERE active AND seats >= $1 AND NOT EXISTS (
      SELECT 1 FROM reservations r WHERE r.table_id = t.id AND r.status IN ('booked','seated')
        AND r.starts_at > $2::timestamptz - interval '90 minutes' AND r.starts_at < $2::timestamptz + interval '90 minutes')
    ORDER BY seats, id LIMIT 1`, [guests, at]);
  return rows[0] as { id: number; label: string } | undefined;
}

export async function slots(date: string, guests: number) {
  const settings = await getSettings();
  const out: { time: string; available: boolean }[] = [];
  for (const time of slotTimes(settings, date)) {
    const at = toDate(date, time);
    out.push({ time, available: bookable(at) && Boolean(await freeTable(db, at, guests)) });
  }
  return out;
}

export async function book(input: z.output<typeof reservationSchema>, user: User | null) {
  const at = toDate(input.date, input.time);
  const booking = await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('reservations'))");
    if (!slotTimes(await getSettings(tx), input.date).includes(input.time) || !bookable(at)) {
      throw new HttpError(400, 'Pick a time during opening hours, at least 30 minutes from now and within 60 days');
    }
    const table = await freeTable(tx, at, input.guests);
    if (!table) throw new HttpError(409, 'No table is free then. Please try another time.');
    const row = (await tx.query(`INSERT INTO reservations(access_token, user_id, table_id, name, phone, guests, starts_at, notes, email)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, access_token AS token`,
      [token(), user?.id ?? null, table.id, input.name, input.phone, input.guests, at, input.notes, input.email])).rows[0];
    return { ...row, table: table.label, startsAt: at.toISOString() };
  });
  publish('staff', { type: 'reservation' });
  const emailStatus = await sendReservationMail({ ...booking, name: input.name, email: input.email, guests: input.guests });
  return { ...booking, emailStatus };
}
