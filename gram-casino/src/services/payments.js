const crypto = require('node:crypto');
const db = require('../db');
const wallet = require('./wallet');

async function createCryptoPayInvoice(userId, amount) {
  const token = process.env.CRYPTOPAY_API_TOKEN;
  if (!token) throw new Error('Crypto Pay is not configured.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid amount');
  const response = await fetch(`${process.env.CRYPTOPAY_API_BASE || 'https://pay.crypt.bot/api'}/createInvoice`, {
    method: 'POST',
    headers: { 'Crypto-Pay-API-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      currency_type: 'crypto',
      asset: process.env.PAYMENT_ASSET || 'TON',
      amount: String(amount),
      description: 'GRAM CASINO account funding',
      paid_btn_name: 'openBot',
      paid_btn_url: process.env.APP_URL
    })
  });
  const body = await response.json();
  if (!response.ok || !body.ok || !body.result?.invoice_id || !body.result?.pay_url) {
    throw new Error(body.error?.name || 'Crypto Pay invoice creation failed');
  }
  const id = `cp_${body.result.invoice_id}`;
  db.prepare(`INSERT INTO payment_intents (id,telegram_id,provider,provider_invoice_id,amount,asset,status,pay_url,created_at)
    VALUES (?,?,?,?,?,?, 'pending', ?, ?)`)
    .run(id, String(userId), 'cryptobot', String(body.result.invoice_id), amount, process.env.PAYMENT_ASSET || 'TON', body.result.pay_url, Date.now());
  return { id, payUrl: body.result.pay_url };
}

function verifyCryptoPaySignature(rawBody, signature) {
  const token = process.env.CRYPTOPAY_API_TOKEN || '';
  if (!token || !signature) return false;
  const secret = crypto.createHash('sha256').update(token).digest();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'hex'), b = Buffer.from(signature, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function settleCryptoPay(payload) {
  if (payload?.update_type !== 'invoice_paid' || !payload.payload?.invoice_id) return false;
  const invoiceId = String(payload.payload.invoice_id);
  const intent = db.prepare(`SELECT * FROM payment_intents WHERE provider='cryptobot' AND provider_invoice_id=?`).get(invoiceId);
  if (!intent || intent.status === 'paid') return false;
  if (payload.payload.status !== 'paid' || String(payload.payload.amount) !== String(intent.amount)) return false;
  const tx = db.transaction(() => {
    const changed = db.prepare(`UPDATE payment_intents SET status='paid', paid_at=? WHERE id=? AND status='pending'`)
      .run(Date.now(), intent.id);
    if (changed.changes !== 1) return false;
    wallet.credit(intent.telegram_id, intent.amount, `payment:${intent.id}`, 'deposit', { provider: 'cryptobot', asset: intent.asset });
    return true;
  });
  return tx();
}

async function createTelegramStarsInvoice(userId, amountStars) {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new Error('BOT_TOKEN required for Telegram Stars');
  if (!Number.isInteger(amountStars) || amountStars <= 0) throw new Error('Invalid stars amount');
  const response = await fetch(`https://api.telegram.org/bot${token}/createInvoiceLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'GRAM CASINO top-up',
      description: `Deposit ${amountStars} Stars`,
      payload: `stars:${userId}:${Date.now()}`,
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: 'Stars', amount: amountStars }]
    })
  });
  const body = await response.json();
  if (!body.ok) throw new Error(body.description || 'Stars invoice failed');
  const id = `stars_${crypto.randomUUID()}`;
  db.prepare(`INSERT INTO payment_intents (id,telegram_id,provider,provider_invoice_id,amount,asset,status,pay_url,created_at)
    VALUES (?,?,?,?,?,?, 'pending', ?, ?)`)
    .run(id, String(userId), 'telegram_stars', body.result, amountStars, 'XTR', body.result, Date.now());
  return { id, payUrl: body.result };
}

async function createXRocketInvoice(userId, amount) {
  if (!process.env.XROCKET_API_BASE || !process.env.XROCKET_API_TOKEN) {
    throw new Error('xRocket is not configured.');
  }
  const response = await fetch(`${process.env.XROCKET_API_BASE}/createInvoice`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.XROCKET_API_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      amount: String(amount),
      currency: process.env.PAYMENT_ASSET || 'TON',
      description: 'GRAM CASINO funding',
      expired_in: 3600
    })
  });
  const body = await response.json();
  if (!response.ok || !body?.id) throw new Error(body?.message || 'xRocket invoice failed');
  const id = `xr_${body.id}`;
  db.prepare(`INSERT INTO payment_intents (id,telegram_id,provider,provider_invoice_id,amount,asset,status,pay_url,created_at)
    VALUES (?,?,?,?,?,?, 'pending', ?, ?)`)
    .run(id, String(userId), 'xrocket', String(body.id), amount, process.env.PAYMENT_ASSET || 'TON', body.link, Date.now());
  return { id, payUrl: body.link };
}

module.exports = { createCryptoPayInvoice, verifyCryptoPaySignature, settleCryptoPay, createTelegramStarsInvoice, createXRocketInvoice };
