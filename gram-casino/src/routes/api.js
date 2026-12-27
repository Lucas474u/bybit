const express = require('express');
const db = require('../db');
const { requireTelegram } = require('../middleware/auth');
const wallet = require('../services/wallet');
const games = require('../services/games');
const payments = require('../services/payments');

const router = express.Router();
router.use(requireTelegram);

router.get('/api/me', (req, res) => {
  wallet.ensureUser(req.telegramUser);
  const id = String(req.telegramUser.id);
  const user = db.prepare('SELECT telegram_id,username,first_name,photo_url FROM users WHERE telegram_id=?').get(id);
  const balance = wallet.getWallet(id);
  const tasks = db.prepare('SELECT task_key FROM tasks WHERE telegram_id=?').all(id).map(x => x.task_key);
  res.json({ user, wallet: balance, tasks });
});

router.get('/api/history', (req, res) => {
  const rows = db.prepare('SELECT type,amount,currency,reference,created_at FROM ledger WHERE telegram_id=? ORDER BY id DESC LIMIT 50')
    .all(String(req.telegramUser.id));
  res.json({ rows });
});

router.post('/api/payments/cryptobot', async (req, res, next) => {
  try {
    res.json(await payments.createCryptoPayInvoice(req.telegramUser.id, Number(req.body.amount)));
  } catch (e) { next(e); }
});

router.post('/api/payments/xrocket', async (req, res, next) => {
  try {
    res.json(await payments.createXRocketInvoice(req.telegramUser.id, Number(req.body.amount)));
  } catch (e) { next(e); }
});

router.post('/api/payments/stars', async (req, res, next) => {
  try {
    res.json(await payments.createTelegramStarsInvoice(req.telegramUser.id, Number(req.body.stars)));
  } catch (e) { next(e); }
});

router.post('/api/tasks/:key/claim', (req, res, next) => {
  try {
    const allowed = { daily: 25, opened_crash: 15, opened_mines: 15, opened_cases: 15 };
    const reward = allowed[req.params.key];
    if (!reward) return res.status(404).json({ error: 'Unknown task' });
    const id = String(req.telegramUser.id);
    const insert = db.prepare('INSERT OR IGNORE INTO tasks (telegram_id,task_key,completed_at,reward) VALUES (?,?,?,?)')
      .run(id, req.params.key, Date.now(), reward);
    if (insert.changes) wallet.credit(id, reward, `task:${id}:${req.params.key}`, 'task_reward', { task: req.params.key });
    res.json({ claimed: Boolean(insert.changes), reward: insert.changes ? reward : 0, wallet: wallet.getWallet(id) });
  } catch (e) { next(e); }
});

router.post('/api/games/crash/start', (req, res, next) => {
  try { res.json(games.startCrash(req.telegramUser.id, Number(req.body.stake))); } catch (e) { next(e); }
});
router.post('/api/games/crash/cashout', (req, res, next) => {
  try { res.json(games.cashoutCrash(req.telegramUser.id, String(req.body.roundId), Number(req.body.multiplier))); } catch (e) { next(e); }
});

router.post('/api/games/mines/start', (req, res, next) => {
  try { res.json(games.startMines(req.telegramUser.id, Number(req.body.stake), Number(req.body.mineCount))); } catch (e) { next(e); }
});
router.post('/api/games/mines/reveal', (req, res, next) => {
  try { res.json(games.revealMine(req.telegramUser.id, String(req.body.roundId), Number(req.body.cell))); } catch (e) { next(e); }
});
router.post('/api/games/mines/cashout', (req, res, next) => {
  try { res.json(games.cashoutMines(req.telegramUser.id, String(req.body.roundId))); } catch (e) { next(e); }
});

router.post('/api/games/cases/open', (req, res, next) => {
  try { res.json(games.openCase(req.telegramUser.id, String(req.body.caseKey || 'standard'), Number(req.body.stake))); } catch (e) { next(e); }
});

module.exports = router;
