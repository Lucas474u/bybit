const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

const file = process.env.DATABASE_FILE || './data/gram-casino.sqlite';
fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  photo_url TEXT,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS wallets (
  telegram_id TEXT PRIMARY KEY REFERENCES users(telegram_id),
  available REAL NOT NULL DEFAULT 0,
  locked REAL NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL REFERENCES users(telegram_id),
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GRAM',
  reference TEXT UNIQUE,
  meta TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payment_intents (
  id TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL REFERENCES users(telegram_id),
  provider TEXT NOT NULL,
  provider_invoice_id TEXT,
  amount REAL NOT NULL,
  asset TEXT NOT NULL,
  status TEXT NOT NULL,
  pay_url TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE TABLE IF NOT EXISTS game_rounds (
  id TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL REFERENCES users(telegram_id),
  game TEXT NOT NULL,
  stake REAL NOT NULL,
  status TEXT NOT NULL,
  result_json TEXT,
  server_seed_hash TEXT,
  created_at INTEGER NOT NULL,
  settled_at INTEGER
);
CREATE TABLE IF NOT EXISTS tasks (
  telegram_id TEXT NOT NULL REFERENCES users(telegram_id),
  task_key TEXT NOT NULL,
  completed_at INTEGER NOT NULL,
  reward REAL NOT NULL,
  PRIMARY KEY (telegram_id, task_key)
);
`);

module.exports = db;
