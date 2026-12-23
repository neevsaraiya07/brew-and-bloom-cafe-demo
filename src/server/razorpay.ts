/** Razorpay Orders API + signature checks. Card data never touches this server. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config';

export async function createGatewayOrder(amount: number, receipt: string): Promise<string> {
  const { keyId, keySecret, apiUrl } = config.razorpay;
  const res = await fetch(`${apiUrl}/v1/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64') },
    body: JSON.stringify({ amount, currency: 'INR', receipt }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Razorpay responded ${res.status}`);
  return ((await res.json()) as { id: string }).id;
}
export function validSignature(payload: string | Buffer, signature: string, secret: string) {
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  return signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
