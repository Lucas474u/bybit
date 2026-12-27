const db = require('../db');

function ensureUser(user) {
  const now = Date.now();
  const tx = db.transaction(() => {
    db.prepare(`INSERT INTO users (telegram_id, username, first_name, photo_url, created_at, last_seen)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username,
      first_name=excluded.first_name, photo_url=excluded.photo_url, last_seen=excluded.last_seen`)
      .run(String(user.id), user.username || null, user.first_name || 'Player', user.photo_url || null, now, now);
    db.prepare(`INSERT OR IGNORE INTO wallets (telegram_id, available, locked, updated_at) VALUES (?, 0, 0, ?)`)
      .run(String(user.id), now);
  });
  tx();
}

function getWallet(id) {
  return db.prepare('SELECT available, locked FROM wallets WHERE telegram_id=?').get(String(id));
}

function credit(id, amount, reference, type = 'deposit', meta = {}) {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid credit amount');
  const now = Date.now();
  const tx = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM ledger WHERE reference=?').get(reference);
    if (existing) return false;
    db.prepare('UPDATE wallets SET available=available+?, updated_at=? WHERE telegram_id=?')
      .run(amount, now, String(id));
    db.prepare(`INSERT INTO ledger (telegram_id,type,amount,reference,meta,created_at)
      VALUES (?,?,?,?,?,?)`)
      .run(String(id), type, amount, reference, JSON.stringify(meta), now);
    return true;
  });
  return tx();
}

function debit(id, amount, reference, type = 'stake', meta = {}) {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid debit amount');
  const now = Date.now();
  const tx = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM ledger WHERE reference=?').get(reference);
    if (existing) throw new Error('Duplicate ledger reference');
    const result = db.prepare('UPDATE wallets SET available=available-?, updated_at=? WHERE telegram_id=? AND available>=?')
      .run(amount, now, String(id), amount);
    if (result.changes !== 1) throw new Error('Insufficient balance');
    db.prepare(`INSERT INTO ledger (telegram_id,type,amount,reference,meta,created_at)
      VALUES (?,?,?,?,?,?)`)
      .run(String(id), type, -amount, reference, JSON.stringify(meta), now);
  });
  tx();
}

module.exports = { ensureUser, getWallet, credit, debit };
