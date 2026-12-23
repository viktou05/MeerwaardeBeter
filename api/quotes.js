// Actuele koersen in euro, zonder API-sleutel.
//   ETF's en aandelen met ISIN: Tradegate (Berlijnse beurs, koers in euro), voor ETF's daarna justETF
//   Zonder ISIN of niet gevonden: Yahoo Finance (blokkeert servers soms, dus alleen als laatste poging)
//   Crypto: publieke koersen van Bitvavo (MARKT-EUR)
// POST /api/quotes  { items: [{ id, isin?, ticker?, name?, type, symbol? }] }
// GET  /api/quotes?isin=…&ticker=…&name=…&type=…&symbol=…   (één effect, om te testen)
// Er worden geen aantallen of bedragen verstuurd: alleen wat nodig is om het effect te vinden.

const UA = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
  Accept: 'application/json',
};
const MAX_ITEMS = 60;

// Beurzen die in euro noteren, in volgorde van voorkeur (Yahoo-codes)
const EUR_EX = ['AMS', 'GER', 'PAR', 'BRU', 'MIL', 'FRA', 'STU', 'MUN', 'DUS', 'BER', 'HAM', 'VIE', 'MCE', 'LIS', 'HEL', 'ISE'];
const US_EX = ['NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS', 'NAS', 'NYS'];

const CRYPTO_NAMES = {
  bitcoin: 'BTC', ethereum: 'ETH', ether: 'ETH', solana: 'SOL', cardano: 'ADA', ripple: 'XRP', xrp: 'XRP', polkadot: 'DOT',
  dogecoin: 'DOGE', chainlink: 'LINK', avalanche: 'AVAX', polygon: 'POL', litecoin: 'LTC', tether: 'USDT', 'usd coin': 'USDC',
};

async function getJSON(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const num = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')));

// Tradegate: laatste koers (of midden van bied/laat) in euro, op ISIN
async function tradegate(isin) {
  const r = await getJSON(`https://www.tradegatebsx.com/refresh.php?isin=${isin}`);
  const last = num(r?.last);
  const bid = num(r?.bid);
  const ask = num(r?.ask);
  const price = last > 0 ? last : bid > 0 && ask > 0 ? (bid + ask) / 2 : num(r?.close);
  if (!(price > 0)) throw new Error('geen koers bij Tradegate');
  return { price, currency: 'EUR', exchange: 'Tradegate', source: 'Tradegate', time: new Date().toISOString() };
}

// justETF: laatste koers van een ETF in euro, op ISIN
async function justetf(isin) {
  const r = await fetch(`https://www.justetf.com/api/etfs/${isin}/quote?locale=en&currency=EUR`, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const text = await r.text();
  let price;
  try {
    price = num(JSON.parse(text)?.latestQuote?.raw);
  } catch {
    price = num(text.match(/<latestQuote>\s*<raw>([\d.]+)<\/raw>/)?.[1]);
  }
  if (!(price > 0)) throw new Error('geen koers bij justETF');
  return { price, currency: 'EUR', exchange: 'justETF', source: 'justETF', time: new Date().toISOString() };
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function search(q) {
  const r = await getJSON(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0`);
  return (r?.quotes || []).filter((x) => x.symbol && ['ETF', 'EQUITY', 'MUTUALFUND'].includes(x.quoteType));
}

function rank(q, it) {
  const us = /^US/i.test(it.isin || '');
  const eur = EUR_EX.indexOf(q.exchange);
  const usi = US_EX.indexOf(q.exchange);
  let r;
  if (us) r = usi >= 0 ? usi : eur >= 0 ? 20 + eur : 60;
  else r = eur >= 0 ? eur : q.exchange === 'LSE' ? 40 : usi >= 0 ? 50 : 60;
  const wantType = it.type === 'ETF' ? 'ETF' : it.type === 'Fonds' ? 'MUTUALFUND' : it.type === 'Aandeel' ? 'EQUITY' : null;
  if (wantType && q.quoteType !== wantType) r += 5;
  return r;
}

async function resolveSymbol(it) {
  if (it.symbol) return { symbol: it.symbol, how: 'opgeslagen' };
  if (it.ticker && it.ticker.includes('.')) return { symbol: it.ticker, how: 'ticker' };
  let cands = [];
  let how = '';
  if (it.isin) {
    cands = await search(it.isin);
    how = 'ISIN';
    // De ISIN-zoekopdracht geeft soms alleen Londen of de VS: zoek dezelfde fonds/aandeel op andere beurzen
    if (cands.length && !cands.some((q) => EUR_EX.includes(q.exchange)) && !/^US/i.test(it.isin)) {
      const first = cands[0];
      const base = first.symbol.split('.')[0];
      const same = (q) => (first.longname && norm(q.longname) === norm(first.longname)) || (first.shortname && norm(q.shortname) === norm(first.shortname));
      const more = (await search(base).catch(() => [])).filter(same);
      cands = [...cands, ...more.filter((m) => !cands.some((c) => c.symbol === m.symbol))];
    }
  }
  if (!cands.length && it.ticker) {
    cands = await search(it.ticker);
    how = 'ticker';
  }
  if (!cands.length && it.name) {
    cands = await search(it.name.slice(0, 60));
    how = 'naam';
  }
  if (!cands.length) return null;
  cands.sort((a, b) => rank(a, it) - rank(b, it));
  return { symbol: cands[0].symbol, how, name: cands[0].longname || cands[0].shortname };
}

async function chart(symbol) {
  const r = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`);
  const m = r?.chart?.result?.[0]?.meta;
  if (!m) throw new Error('geen koers');
  const price = m.regularMarketPrice ?? m.chartPreviousClose;
  if (!(price > 0)) throw new Error('geen koers');
  return { price, currency: m.currency, exchange: m.fullExchangeName || m.exchangeName, time: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null, name: m.longName || m.shortName };
}

// Wisselkoersen en cryptokoersen worden kort onthouden (één minuut), zodat één verzoek met veel effecten
// maar één keer ophaalt. Langer niet: een server die wakker blijft zou anders uren oude koersen geven.
// Een mislukte ophaling wordt niet onthouden.
const TTL_MS = 60_000;
function cached(map, key, load) {
  const hit = map.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = load();
  map.set(key, { at: Date.now(), value });
  value.catch(() => {
    if (map.get(key)?.value === value) map.delete(key);
  });
  return value;
}

const fxCache = new Map();
async function toEUR(price, currency) {
  let cur = String(currency || 'EUR');
  let p = price;
  if (cur === 'GBp' || cur === 'GBX') {
    p = p / 100;
    cur = 'GBP';
  }
  cur = cur.toUpperCase();
  if (cur === 'EUR') return p;
  // Eerst de referentiekoers van de ECB (betrouwbaar bereikbaar); lukt dat niet, dan Yahoo.
  try {
    const rate = (await ecbRates()).get(cur);
    if (rate > 0) return p / rate;
  } catch {
    /* dan via Yahoo */
  }
  const perEur = await cached(fxCache, cur, () => chart(`EUR${cur}=X`).then((c) => c.price)); // zoveel vreemde munt voor 1 euro
  return p / perEur;
}

/** Referentiekoersen van de Europese Centrale Bank: zoveel vreemde munt voor 1 euro. */
function ecbRates() {
  return cached(fxCache, 'ecb', async () => {
    const r = await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml', { headers: UA, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`ECB ${r.status}`);
    const rates = new Map([...(await r.text()).matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]/g)].map((m) => [m[1], Number(m[2])]));
    if (!rates.size) throw new Error('geen wisselkoersen');
    return rates;
  });
}

// Yahoo weigert geregeld verzoeken van servers. Voor Amerikaanse aandelen met een ticker zijn er daarom twee
// bronnen zonder sleutel bij: de beurs Nasdaq (laatste koers, ook voor NYSE-aandelen) en Stooq (slotkoers).
async function nasdaq(ticker) {
  const r = await fetch(`https://api.nasdaq.com/api/quote/${encodeURIComponent(ticker)}/info?assetclass=stocks`, {
    headers: { ...UA, Accept: 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9' },
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw new Error(`Nasdaq ${r.status}`);
  const d = (await r.json())?.data;
  const usd = Number(String(d?.primaryData?.lastSalePrice ?? '').replace(/[^0-9.]/g, ''));
  if (!(usd > 0)) throw new Error('niet bij Nasdaq');
  return { price: await toEUR(usd, 'USD'), symbol: ticker, currency: 'USD', exchange: d.exchange || 'VS', name: d.companyName, found: 'ticker', source: 'Nasdaq', time: new Date().toISOString() };
}
async function stooqUS(ticker) {
  const r = await fetch(`https://stooq.com/q/l/?s=${encodeURIComponent(ticker.toLowerCase().replace('.', '-'))}.us&f=sd2t2ohlcv&h&e=csv`, { headers: UA, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`Stooq ${r.status}`);
  const [head, row] = (await r.text()).trim().split(/\r?\n/).map((l) => l.split(','));
  const usd = Number(row?.[head.indexOf('Close')]);
  if (!(usd > 0)) throw new Error('niet bij Stooq');
  const date = row[head.indexOf('Date')];
  return { price: await toEUR(usd, 'USD'), symbol: `${ticker}.US`, currency: 'USD', exchange: 'VS (slotkoers)', found: 'ticker', source: 'Stooq', time: /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T21:00:00.000Z` : new Date().toISOString() };
}
/** Een gewone Amerikaanse ticker (XOM, IONQ, BRK.B), bij een aandeel zonder ISIN of met een Amerikaanse ISIN. */
const usTicker = (it, isin) => !!it.ticker && /^[A-Z]{1,5}([.-][A-Z])?$/.test(it.ticker) && (!isin || /^US/.test(isin)) && it.type !== 'Fonds' && it.type !== 'Obligatie';

const bitvavoCache = new Map();
async function cryptoPrices() {
  return cached(bitvavoCache, 'all', () => getJSON('https://api.bitvavo.com/v2/ticker/price').then((list) => new Map(list.map((x) => [x.market, Number(x.price)]))));
}

function cryptoTicker(it) {
  if (it.symbol && /-EUR$/i.test(it.symbol)) return it.symbol.toUpperCase().replace(/-EUR$/, '');
  if (it.ticker) return it.ticker.toUpperCase().replace(/[-/]?EUR$/, '');
  const n = norm(it.name);
  for (const [k, v] of Object.entries(CRYPTO_NAMES)) if (n.includes(k)) return v;
  return null;
}

async function quoteOne(it) {
  if (it.type === 'Crypto') {
    const t = cryptoTicker(it);
    if (!t) return { error: 'geen ticker (bv. BTC)' };
    const prices = await cryptoPrices();
    const p = prices.get(`${t}-EUR`);
    if (!(p > 0)) return { error: `${t} niet gevonden bij Bitvavo` };
    return { price: p, symbol: `${t}-EUR`, currency: 'EUR', exchange: 'Bitvavo', source: 'Bitvavo', time: new Date().toISOString() };
  }
  // Een zelf ingevuld symbool dat een ISIN is, telt als ISIN
  const isin = it.symbol && ISIN_RE.test(it.symbol) ? it.symbol : it.isin && ISIN_RE.test(it.isin) ? it.isin : undefined;
  const yahooSymbol = it.symbol && !ISIN_RE.test(it.symbol) ? it.symbol : undefined;
  const errors = [];
  if (isin && !yahooSymbol) {
    try {
      return await tradegate(isin);
    } catch {
      errors.push('niet bij Tradegate');
    }
    if (it.type === 'ETF' || it.type === 'Fonds' || /^(IE|LU)/.test(isin)) {
      try {
        return await justetf(isin);
      } catch {
        errors.push('niet bij justETF');
      }
    }
  }
  try {
    const res = await resolveSymbol({ ...it, isin, symbol: yahooSymbol });
    if (!res) throw new Error(isin ? 'niet gevonden' : 'niet gevonden: vul een ISIN in');
    const c = await chart(res.symbol);
    const price = await toEUR(c.price, c.currency);
    return { price, symbol: res.symbol, currency: c.currency, exchange: c.exchange, name: c.name || res.name, found: res.how, source: 'Yahoo Finance', time: c.time };
  } catch (e) {
    errors.push(/429/.test(e.message) ? 'Yahoo blokkeert even' : e.message);
  }
  if (usTicker(it, isin)) {
    for (const source of [nasdaq, stooqUS]) {
      try {
        return await source(it.ticker);
      } catch (e) {
        errors.push(e.message);
      }
    }
  }
  return { error: isin || it.ticker ? errors.join(', ') : 'geen ISIN: vul de ISIN in (of een Yahoo-symbool zoals IWDA.AS)' };
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]).catch((e) => ({ error: e.message || 'mislukt' }));
      }
    }),
  );
  return out;
}

const clean = (x) => ({
  id: String(x?.id ?? ''),
  isin: x?.isin ? String(x.isin).trim().toUpperCase().slice(0, 12) : undefined,
  ticker: x?.ticker ? String(x.ticker).trim().toUpperCase().slice(0, 20) : undefined,
  name: x?.name ? String(x.name).slice(0, 80) : undefined,
  type: String(x?.type || ''),
  symbol: x?.symbol ? String(x.symbol).trim().slice(0, 24) : undefined,
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    let items;
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      items = (Array.isArray(body.items) ? body.items : []).slice(0, MAX_ITEMS).map(clean);
    } else {
      items = [clean({ id: 'test', ...req.query })];
    }
    const results = await pool(items, 6, quoteOne);
    const quotes = {};
    const missing = {};
    items.forEach((it, k) => {
      const r = results[k];
      if (r && r.price > 0) quotes[it.id] = r;
      else missing[it.id] = r?.error || 'mislukt';
    });
    res.status(200).json({ ok: true, at: new Date().toISOString(), quotes, missing });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || 'mislukt' });
  }
}
