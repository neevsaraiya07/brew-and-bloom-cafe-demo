/** Send a booking notification when a mail provider has been configured. */
export async function sendReservationMail(booking, demo = false) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESERVATION_EMAIL_FROM;
  if (!key || !from) return 'not_configured';
  const when = new Date(booking.startsAt).toLocaleString('en-IN', {
    timeZone:'Asia/Kolkata', dateStyle:'full', timeStyle:'short'
  });
  const prefix = demo ? 'Demo reservation' : 'Reservation confirmed';
  const text = [
    `${prefix} at Brew & Bloom Café`,
    `Name: ${booking.name}`, `When: ${when} IST`,
    `Table: ${booking.table}`, `Guests: ${booking.guests}`,
    demo ? 'This is a preview booking and does not reserve a real table.' : 'We look forward to welcoming you.'
  ].join('\n');
  const send = async (to, subject) => {
    const res = await fetch('https://api.resend.com/emails', {
      method:'POST', headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',
        'Idempotency-Key':`reservation-${demo?'demo':'live'}-${booking.id}-${subject==='owner'?'owner':'guest'}`},
      body:JSON.stringify({from,to:[to],subject:subject==='owner' ? `${prefix} · café notification` : `${prefix} · Brew & Bloom Café`,text}),
      signal:AbortSignal.timeout(10000)
    });
    if (!res.ok) throw Error('Email provider did not accept the message.');
  };
  let status = 'sent';
  try { await send(booking.email,'guest'); } catch { status = 'failed'; }
  const owner = process.env.RESERVATION_NOTIFY_EMAIL;
  if (owner && owner.toLowerCase() !== booking.email.toLowerCase()) {
    try { await send(owner,'owner'); } catch { console.warn('Owner reservation notification failed.'); }
  }
  return status;
}
