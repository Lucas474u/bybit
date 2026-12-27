const tg = window.Telegram?.WebApp;
tg?.ready(); tg?.expand();
const $ = s => document.querySelector(s);

let me = null;
let crashRound = null;
let minesRound = null;
let crashTimer = null;
let currentMult = 1;
let selectedCase = null;

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
}

function openPage(id) {
  document.querySelectorAll('.screen').forEach(x => x.classList.toggle('active', x.id === id));
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('active', x.dataset.open === id));
  if (id === 'crash') claimTask('opened_crash', false);
  if (id === 'mines') claimTask('opened_mines', false);
  if (id === 'cases') claimTask('opened_cases', false);
  window.scrollTo(0, 0);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-open]');
  if (b) openPage(b.dataset.open);
});

async function api(path, body) {
  const initData = tg?.initData || '';
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': initData },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'API error');
  return data;
}

async function loadMe() {
  if (!tg?.initData) {
    toast('Открой Mini App через Telegram-бота');
    return;
  }
  try {
    me = await api('/api/me');
    const name = me.user.first_name || 'игрок';
    $('#player-name').textContent = name;
    $('#profile-name').textContent = name;
    $('#profile-id').textContent = 'ID: ' + me.user.telegram_id;
    $('#avatar').textContent = name[0].toUpperCase();
    renderBalance();
  } catch (e) {
    toast(e.message);
  }
}

function renderBalance() {
  if (!me) return;
  const n = Number(me.wallet.available || 0).toFixed(2);
  $('#balance').textContent = n + ' GRAM';
  $('#profile-balance').textContent = n;
}

async function claimTask(key, notify = true) {
  try {
    const r = await api(`/api/tasks/${key}/claim`, {});
    if (r.wallet && me) {
      me.wallet = r.wallet;
      renderBalance();
    }
    if (notify) toast(r.claimed ? `Начислено ${r.reward} GRAM` : 'Задание уже выполнено');
  } catch (e) {
    if (notify) toast(e.message);
  }
}

document.querySelectorAll('[data-task]').forEach(b => b.addEventListener('click', () => claimTask(b.dataset.task)));

$('#crash-start').addEventListener('click', async () => {
  try {
    const stake = Number($('#crash-stake').value);
    const r = await api('/api/games/crash/start', { stake });
    crashRound = r.id;
    currentMult = 1;
    $('#crash-round').textContent = r.id.slice(0, 8);
    $('#crash-state').textContent = 'РАКЕТА ВЗЛЕТЕЛА';
    $('#crash-start').disabled = true;
    $('#crash-cashout').disabled = false;
    let started = Date.now();
    clearInterval(crashTimer);
    crashTimer = setInterval(() => {
      currentMult = Math.exp((Date.now() - started) / 18000);
      $('#mult').textContent = currentMult.toFixed(2) + '×';
      $('#rocket').style.transform = `translate(${Math.min(170, (currentMult - 1) * 34)}px,${-Math.min(125, (currentMult - 1) * 24)}px) rotate(34deg)`;
    }, 100);
    toast('Раунд запущен');
  } catch (e) {
    toast(e.message);
  }
});

$('#crash-cashout').addEventListener('click', async () => {
  try {
    clearInterval(crashTimer);
    const r = await api('/api/games/crash/cashout', { roundId: crashRound, multiplier: currentMult });
    $('#crash-state').textContent = 'ЗАБРАНО';
    $('#crash-hint').textContent = `Результат: ${r.payout} GRAM`;
    $('#crash-start').disabled = false;
    $('#crash-cashout').disabled = true;
    await loadMe();
  } catch (e) {
    toast(e.message);
  }
});

const board = $('#mine-board');
for (let i = 0; i < 25; i++) {
  const c = document.createElement('button');
  c.className = 'cell';
  c.dataset.cell = i;
  c.addEventListener('click', async () => {
    if (!minesRound || c.disabled) return;
    try {
      const r = await api('/api/games/mines/reveal', { roundId: minesRound, cell: i });
      c.disabled = true;
      c.textContent = r.hit ? '✹' : '✦';
      c.classList.add(r.hit ? 'hit' : 'safe');
      if (r.hit) {
        minesRound = null;
        $('#mines-cashout').disabled = true;
        toast('Мина! Раунд завершён');
      } else {
        $('#mine-mult').textContent = `Множитель: ${r.multiplier.toFixed(2)}×`;
        $('#mines-cashout').disabled = false;
      }
    } catch (e) {
      toast(e.message);
    }
  });
  board.appendChild(c);
}

$('#mines-start').addEventListener('click', async () => {
  try {
    const r = await api('/api/games/mines/start', {
      stake: Number($('#mines-stake').value),
      mineCount: Number($('#mine-count').value)
    });
    minesRound = r.id;
    document.querySelectorAll('.cell').forEach(c => {
      c.disabled = false;
      c.textContent = '';
      c.className = 'cell';
    });
    $('#mine-mult').textContent = 'Множитель: 1.00×';
    $('#mines-cashout').disabled = true;
    toast('Раунд начат');
  } catch (e) {
    toast(e.message);
  }
});

$('#mines-cashout').addEventListener('click', async () => {
  try {
    const r = await api('/api/games/mines/cashout', { roundId: minesRound });
    minesRound = null;
    $('#mines-cashout').disabled = true;
    toast(`Выигрыш: ${r.payout} GRAM`);
    await loadMe();
  } catch (e) {
    toast(e.message);
  }
});

document.querySelectorAll('.case-card').forEach(card => {
  card.addEventListener('click', () => {
    document.querySelectorAll('.case-card').forEach(c => c.classList.remove('active'));
    card.classList.add('active');
    selectedCase = card.dataset.case;
    $('#case-open').disabled = false;
    $('#case-result').textContent = 'Кейс выбран: ' + selectedCase;
  });
});

$('#case-open').addEventListener('click', async () => {
  try {
    const stake = Number($('#case-stake').value);
    const r = await api('/api/games/cases/open', { caseKey: selectedCase, stake });
    $('#case-result').textContent = `Выпало: ${r.item.name} — выплата ${r.payout} GRAM`;
    await loadMe();
  } catch (e) {
    toast(e.message);
  }
});

async function pay(provider) {
  try {
    const amount = Number($('#deposit-amount').value);
    const r = await api(`/api/payments/${provider}`, { amount });
    if (r.payUrl) window.open(r.payUrl, '_blank', 'noopener');
    else toast('Инвойс создан');
  } catch (e) {
    toast(e.message);
  }
}

$('#cryptobot').addEventListener('click', () => pay('cryptobot'));
$('#xrocket').addEventListener('click', () => pay('xrocket'));
$('#stars').addEventListener('click', async () => {
  try {
    const stars = Number($('#stars-amount').value);
    const r = await api('/api/payments/stars', { stars });
    if (r.payUrl) window.open(r.payUrl, '_blank', 'noopener');
    else toast('Инвойс Stars создан');
  } catch (e) {
    toast(e.message);
  }
});

loadMe();
