// Stripe represents most charges in hundredths, including ISK and UGX.
// The charge units below follow https://docs.stripe.com/currencies.
const zeroDecimal = new Set('bif clp djf gnf jpy kmf krw mga pyg rwf vnd vuv xaf xof xpf'.split(' '));
const threeDecimal = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd']);

function stripeId(value) {
  return typeof value === 'string' ? value : value?.id;
}

export function paymentLinkKeyboard(session, testMode) {
  const id = stripeId(session.payment_intent);
  if (!/^pi_[A-Za-z0-9_]+$/.test(id || '')) return undefined;
  const url = 'https://dashboard.stripe.com/' + (testMode ? 'test/' : '') + 'payments/' + id;
  return { inline_keyboard: [[{ text: 'View payment in Stripe', url }]] };
}

function textField(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 180) : '';
}

export function paymentLinkAlertText(session, testMode) {
  if (session.mode !== 'payment' || session.payment_status !== 'paid' || !session.id ||
      !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0 ||
      typeof session.currency !== 'string' || !/^[a-z]{3}$/i.test(session.currency)) return null;

  const currency = session.currency.toLowerCase();
  const digits = zeroDecimal.has(currency) ? 0 : threeDecimal.has(currency) ? 3 : 2;
  const amount = new Intl.NumberFormat('en-GB', {
    style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(session.amount_total / 10 ** digits);
  const name = textField(session.customer_details?.name);
  const invoice = textField(session.metadata?.invoice_number);
  const paymentId = stripeId(session.payment_intent);
  return [
    (testMode ? '[TEST] ' : '') + 'Payment received via Stripe',
    'Amount paid: ' + amount,
    name && 'Paid by: ' + name,
    invoice && 'Invoice: ' + invoice,
    'Stripe reference: ' + (paymentId || session.id),
  ].filter(Boolean).join('\n');
}

// The key is per paid session. Two customers can use the same link, and
// one checkout can arrive through both completion and delayed success events.
export async function deliverPaymentLinkAlert(db, session, text, send) {
  if (!db) throw new Error('Payment alert database unavailable');
  const key = 'telegram:payment-link:' + session.id;
  const table = () => db.from('processed_stripe_events');
  const processing = { status: 'processing', claimed_at: new Date().toISOString(), error_detail: null };
  const { error } = await table().insert({ event_id: key, event_type: 'telegram.payment_link_paid', ...processing });
  if (error) {
    if (error.code !== '23505') throw error;
    // Only a definite rejection is safe to send again. A prior invocation
    // might have reached Telegram even if its response never reached us.
    const retry = await table().update(processing).eq('event_id', key)
      .eq('status', 'failed').eq('error_detail', 'telegram_rejected').select('event_id').maybeSingle();
    if (retry.error) throw retry.error;
    if (!retry.data) return;
  }

  try {
    await send(text);
  } catch (sendError) {
    const rejected = /^http_4\d\d$/.test(sendError.code || '') && sendError.code !== 'http_408';
    const saved = await table().update({ status: 'failed', error_detail: rejected ? 'telegram_rejected' : 'telegram_delivery_unknown' })
      .eq('event_id', key);
    if (saved.error) throw saved.error;
    throw sendError;
  }

  const saved = await table().update({ status: 'completed', completed_at: new Date().toISOString() }).eq('event_id', key);
  if (saved.error) throw saved.error;
}
