require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const path = require('node:path');
const payments = require('./services/payments');
const api = require('./routes/api');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({
  verify: (req, res, buf) => { req.rawBody = buf; }
}));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(api);

app.post('/webhooks/cryptobot', (req, res) => {
  const signature = req.get('crypto-pay-api-signature');
  const raw = req.rawBody;
  if (!raw || !payments.verifyCryptoPaySignature(raw, signature)) return res.status(401).send('invalid signature');
  try {
    payments.settleCryptoPay(req.body);
    res.send('OK');
  } catch (e) {
    console.error('CryptoBot webhook error:', e.message);
    res.status(500).send('retry');
  }
});

app.get('/health', (req, res) => res.json({ ok: true, service: 'gram-casino-api' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 400).json({ error: err.message || 'Request failed' });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`GRAM CASINO listening on :${port}`));

module.exports = app;
