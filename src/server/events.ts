/** Server-Sent Events hub. In-process: run a single app instance, or replace publish() with Redis / LISTEN-NOTIFY. */
import type { ServerResponse } from 'node:http';

const channels = new Map<string, Set<ServerResponse>>();

export function subscribe(channel: string, res: ServerResponse) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\n');
  const set = channels.get(channel) ?? new Set();
  channels.set(channel, set.add(res));
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  res.on('close', () => { clearInterval(ping); set.delete(res); if (!set.size) channels.delete(channel); });
}
export function publish(channel: string, event: Record<string, unknown>) {
  for (const res of channels.get(channel) ?? []) res.write(`data: ${JSON.stringify(event)}\n\n`);
}
export function closeAll() { for (const set of channels.values()) for (const res of set) res.end(); }
