export function sendReservationMail(booking: {
  id: number | string; name: string; email: string; startsAt: string; table: string; guests: number;
}, demo?: boolean): Promise<'sent' | 'failed' | 'not_configured'>;
