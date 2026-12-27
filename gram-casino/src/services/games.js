const crypto = require('node:crypto');
const db = require('../db');
const wallet = require('./wallet');

function startCrash(userId, stake) {
  if (!Number.isFinite(stake) || stake <= 0) throw new Error('Invalid stake');
  const id = crypto.randomUUID();
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(serverSeed).digest('hex');
  wallet.debit(userId, stake, `crash:${id}:stake`, 'stake', { game: 'crash' });
  db.prepare(`INSERT INTO game_rounds (id,telegram_id,game,stake,status,server_seed_hash,result_json,created_at)
    VALUES (?,?, 'crash', ?, 'running', ?, ?, ?)`)
    .run(id, String(userId), stake, hash, JSON.stringify({ serverSeed }), Date.now());
  return { id, serverSeedHash: hash };
}

function cashoutCrash(userId, roundId, multiplier) {
  if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 1000) throw new Error('Invalid multiplier');
  const round = db.prepare(`SELECT * FROM game_rounds WHERE id=? AND telegram_id=? AND game='crash' AND status='running'`)
    .get(roundId, String(userId));
  if (!round) throw new Error('Round not active');
  const payout = Math.floor(round.stake * multiplier * 100) / 100;
  const tx = db.transaction(() => {
    const changed = db.prepare(`UPDATE game_rounds SET status='cashed_out', settled_at=?, result_json=? WHERE id=? AND status='running'`)
      .run(Date.now(), JSON.stringify({ multiplier, payout }), roundId);
    if (changed.changes !== 1) throw new Error('Round already settled');
    wallet.credit(userId, payout, `crash:${roundId}:payout`, 'game_payout', { game: 'crash', multiplier });
  });
  tx();
  return { payout, multiplier };
}

function minesMultiplier(safe, mineCount) {
  let probability = 1;
  for (let i = 0; i < safe; i++) probability *= (25 - i - mineCount) / (25 - i);
  return probability > 0 ? Math.floor((0.97 / probability) * 100) / 100 : 0;
}

function startMines(userId, stake, mineCount) {
  if (![3, 5, 7, 10, 15, 20].includes(Number(mineCount))) throw new Error('Invalid mine count');
  const id = crypto.randomUUID();
  const positions = crypto.randomBytes(25);
  const mines = [...positions].map((v, i) => ({ i, v })).sort((a, b) => a.v - b.v).slice(0, Number(mineCount)).map(x => x.i);
  wallet.debit(userId, stake, `mines:${id}:stake`, 'stake', { game: 'mines' });
  db.prepare(`INSERT INTO game_rounds (id,telegram_id,game,stake,status,result_json,created_at)
    VALUES (?,?, 'mines', ?, 'running', ?, ?)`)
    .run(id, String(userId), stake, JSON.stringify({ mines, revealed: [] }), Date.now());
  return { id, mineCount: Number(mineCount) };
}

function revealMine(userId, roundId, cell) {
  if (!Number.isInteger(cell) || cell < 0 || cell > 24) throw new Error('Invalid cell');
  const round = db.prepare(`SELECT * FROM game_rounds WHERE id=? AND telegram_id=? AND game='mines' AND status='running'`)
    .get(roundId, String(userId));
  if (!round) throw new Error('Round not active');
  const result = JSON.parse(round.result_json);
  if (result.revealed.includes(cell)) throw new Error('Cell already revealed');
  result.revealed.push(cell);
  const hit = result.mines.includes(cell);
  if (hit) {
    db.prepare(`UPDATE game_rounds SET status='lost', result_json=?, settled_at=? WHERE id=?`)
      .run(JSON.stringify(result), Date.now(), roundId);
    return { hit: true, revealed: result.revealed.length };
  }
  db.prepare(`UPDATE game_rounds SET result_json=? WHERE id=?`).run(JSON.stringify(result), roundId);
  return { hit: false, revealed: result.revealed.length, multiplier: minesMultiplier(result.revealed.length, result.mines.length) };
}

function cashoutMines(userId, roundId) {
  const round = db.prepare(`SELECT * FROM game_rounds WHERE id=? AND telegram_id=? AND game='mines' AND status='running'`)
    .get(roundId, String(userId));
  if (!round) throw new Error('Round not active');
  const result = JSON.parse(round.result_json);
  if (!result.revealed.length) throw new Error('Reveal at least one safe cell first');
  const multiplier = minesMultiplier(result.revealed.length, result.mines.length);
  const payout = Math.floor(round.stake * multiplier * 100) / 100;
  const tx = db.transaction(() => {
    db.prepare(`UPDATE game_rounds SET status='cashed_out', settled_at=? WHERE id=? AND status='running'`).run(Date.now(), roundId);
    wallet.credit(userId, payout, `mines:${roundId}:payout`, 'game_payout', { game: 'mines', multiplier });
  });
  tx();
  return { payout, multiplier };
}

function openCase(userId, caseKey, stake) {
  const items = [
    { name: 'Common', weight: 70, multiplier: 0.5 },
    { name: 'Rare', weight: 22, multiplier: 1.5 },
    { name: 'Epic', weight: 7, multiplier: 4 },
    { name: 'Legend', weight: 1, multiplier: 15 }
  ];
  const totalWeight = items.reduce((s, i) => s + i.weight, 0);
  let roll = Math.floor(Math.random() * totalWeight);
  let pick = items[0];
  for (const item of items) {
    if (roll < item.weight) { pick = item; break; }
    roll -= item.weight;
  }
  const payout = Math.floor(stake * pick.multiplier * 100) / 100;
  const id = crypto.randomUUID();
  wallet.debit(userId, stake, `case:${id}:stake`, 'stake', { game: 'case' });
  wallet.credit(userId, payout, `case:${id}:payout`, 'case_payout', { item: pick.name, multiplier: pick.multiplier });
  db.prepare(`INSERT INTO game_rounds (id,telegram_id,game,stake,status,result_json,created_at,settled_at)
    VALUES (?,?, 'case', ?, 'settled', ?, ?, ?)`)
    .run(id, String(userId), stake, JSON.stringify({ case: caseKey, item: pick, payout }), Date.now(), Date.now());
  return { item: pick, payout };
}

module.exports = { startCrash, cashoutCrash, startMines, revealMine, cashoutMines, minesMultiplier, openCase };
