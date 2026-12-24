/* הוסב מ-FinanceAPP v3 (js/modules/portfolioEngine.js, קומיט 1c764fd) ב-29.9.2026.
   שינויים מכוונים מאז: פיצול חתום (19.12.2026) · מס רווח הון נטו בעקומת ההון
   (21.12.2026) · העברת מניות בין תיקים (24.12.2026). כל השאר כמו במקור; tests/fifo.test.mjs שומר טביעה של הקובץ. */
/* ================================================================
   PORTFOLIO ENGINE  —  FIFO position calculator (pure logic)
   ----------------------------------------------------------------
   Input : enriched transactions (rows already run through Classifier).
   Output: open positions, one per (portfolio, symbol) pair.

   DESIGN PRINCIPLES (the lessons that fixed the broken engine):

   1. LEDGER IS KEYED BY (portfolio, symbol) — NOT by symbol alone.
      A symbol held in two portfolios (e.g. QQQ in both איביאי-יועד
      and איביאי-דר) must stay as two independent positions. Keying
      by symbol alone merged them and mislabelled the portfolio with
      whichever transaction happened to be processed last.

   2. SPLITS ARE DRIVEN BY THE BROKER'S "הטבה" ROWS — no hardcoded
      corporate-actions table. The broker (IBI) reports a split as a
      הטבה row carrying the actual share delta (e.g. TSLA +44). We
      derive the ratio from that delta and scale existing lots. The
      old code did BOTH a hardcoded pre-split normalization AND a
      split event → it counted every split twice (TSLA showed 337
      instead of 205; GOOGL ballooned from 0 to a ghost 380).

   3. COST BASIS = pure trade value (qty × ExecutionRate). Commissions
      and fees are tracked separately as cash events, not folded into
      the cost basis — consistent with the rest of the app.
   ================================================================ */

export const PortfolioEngine = (() => {

  /* ── Helpers ── */
  const n = v => parseFloat((v || '0').toString().replace(/[^\d.-]/g, '')) || 0;

  /* Stock ticker = 1–5 capital letters (TSLA, QQQ, NOW…).
     Numeric instrument codes are broker/tax instruments, never positions. */
  const isTicker = sym => /^[A-Z]{1,5}$/.test(sym);

  /* Resolve BUY / SELL from classification, with a raw-Type fallback for
     anything the classifier didn't catch by exact type. */
  function _action(row) {
    const sub = row.subCategory;
    if (sub === 'BUY_STOCK')  return 'BUY';
    if (sub === 'SELL_STOCK') return 'SELL';
    const t = (row.Type || '').trim();
    if (t.includes('קני'))  return 'BUY';
    if (t.includes('מכיר')) return 'SELL';
    return null;
  }

  function _isBuyLike(row) {
    return row.subCategory === 'BUY_STOCK' ||
           row.subCategory === 'TRANSFER_IN' ||
           row.subCategory === 'SPLIT'     ||   // splits add shares → treat as buy-side in tiebreak
           (row.Type || '').includes('קני');
  }

  const _isTransfer = row => row.subCategory === 'TRANSFER_IN' || row.subCategory === 'TRANSFER_OUT';

  /* ── Shares moved between portfolios (engines/transfers.js builds the rows,
     one per original lot) ──
     OUT peels the oldest lots with NO realization. IN inserts the lot with its
     ORIGINAL date and cost, in date order, so later FIFO sells see it exactly
     as if it had always been here. `cost` is the lot's cost field name. */
  function _moveLots(row, lots, cost) {
    const q = Math.abs(n(row.Qty));
    if (!q) return;
    if (row.subCategory === 'TRANSFER_IN') {
      const lot = { qty: q, [cost]: Math.abs(n(row.ExecutionRate)), date: row.LotDate, origin: row.OriginPortfolio };
      const i = lots.findIndex(l => String(l.date) > String(lot.date));
      lots.splice(i < 0 ? lots.length : i, 0, lot);
      return;
    }
    let rem = q;
    while (rem > 1e-9 && lots.length) {
      const take = Math.min(lots[0].qty, rem);
      lots[0].qty -= take; rem -= take;
      if (lots[0].qty < 1e-9) lots.shift();
    }
  }

  /* ── Which rows participate in the FIFO ledger ──
     Include: STOCKS (BUY_STOCK / SELL_STOCK) + SPLIT events.
     Exclude: BONUS, cash, fees, taxes, FX. BONUS (reverse-split style
     negative-qty הטבה) is intentionally NOT included — adding it back
     would re-open closed positions.
     Fallback: UNCLASSIFIED rows that look like trades by raw Type. */
  function _isRelevant(row) {
    if (row.category === 'STOCKS') return true;
    if (row.subCategory === 'SPLIT' || _isTransfer(row)) return true;
    if (row.category === 'UNCLASSIFIED' || !row.subCategory) {
      const t = (row.Type || '').trim();
      return t.includes('קני') || t.includes('מכיר');
    }
    return false;
  }

  /* ── Deterministic ordering ──
     The data has dates but no intraday time (every row on a day shares the
     same timestamp), so we apply explicit tiebreakers:
       1. chronological by date
       2. same date → BUY/SPLIT before SELL (a long-only book can't sell
          before it buys; keeps positions from going transiently negative)
       3. shares transferred OUT leave last, after that day's sells
       4. same date & side → original sheet row order                       */
  function _sorted(rows) {
    return rows
      .map((r, _sheetIdx) => ({ ...r, _sheetIdx }))
      .sort((a, b) => {
        const dateDiff = new Date(a.Date) - new Date(b.Date);
        if (dateDiff !== 0) return dateDiff;
        const aBuy = _isBuyLike(a), bBuy = _isBuyLike(b);
        if (aBuy && !bBuy) return -1;
        if (!aBuy && bBuy) return  1;
        const aOut = a.subCategory === 'TRANSFER_OUT', bOut = b.subCategory === 'TRANSFER_OUT';
        if (aOut !== bOut) return aOut ? 1 : -1;
        return a._sheetIdx - b._sheetIdx;
      });
  }

  /* ═══════════════════════════════════════════════════
     computePositions — the FIFO ledger
     ══════════════════════════════════════════════════ */
  function computePositions(transactions) {
    const ledger = {};                    // key: `${portfolio}|${symbol}`

    const relevant = _sorted(transactions.filter(_isRelevant));

    relevant.forEach(row => {
      const sym = (row.Symbol || '').toString().trim().toUpperCase();
      if (!sym || !isTicker(sym)) return;

      const port = (row.Portfolio || '').trim();
      const key  = `${port}|${sym}`;
      if (!ledger[key]) ledger[key] = { symbol: sym, portfolio: port, qty: 0, lots: [], realizedPnl: 0 };
      const item = ledger[key];

      /* ── SPLIT: scale existing lots by the broker-reported share delta ──
         ratio = (held + delta) / held. qty grows, cost-per-share shrinks
         proportionally → total cost basis is preserved and lot dates are
         kept intact for FIFO. No hardcoded ratios. */
      if (row.subCategory === 'SPLIT') {
        const delta = n(row.Qty);   // signed: negative = reverse split (הפחתת הון)
        if (item.qty > 0.001 && delta !== 0 && item.qty + delta > 0.001) {
          const ratio = (item.qty + delta) / item.qty;
          item.qty += delta;
          item.lots.forEach(l => { l.qty *= ratio; l.costPerShare /= ratio; });
        }
        return;
      }

      if (_isTransfer(row)) {
        _moveLots(row, item.lots, 'costPerShare');
        item.qty = item.lots.reduce((s, l) => s + l.qty, 0);
        return;
      }

      const action = _action(row);
      if (!action) return;

      // *** Math.abs is critical — sell rows arrive with negative Qty ***
      const qty   = Math.abs(n(row.Qty));
      const price = Math.abs(n(row.ExecutionRate));
      if (!qty) return;

      // Cost per share: prefer ExecutionRate; fall back to TotalFX / qty.
      const costPerShare = price > 0 ? price : Math.abs(n(row.TotalFX)) / qty;

      if (action === 'BUY') {
        item.qty += qty;
        item.lots.push({ qty, costPerShare, date: row.Date });

      } else { // SELL — peel oldest lots first (FIFO), accumulate realized P&L
        let remaining = qty;
        let costOfSold = 0;
        while (remaining > 0.0001 && item.lots.length > 0) {
          const lot = item.lots[0];
          if (lot.qty > remaining) {
            costOfSold += remaining * lot.costPerShare;
            lot.qty    -= remaining;
            remaining   = 0;
          } else {
            costOfSold += lot.qty * lot.costPerShare;
            remaining  -= lot.qty;
            item.lots.shift();
          }
        }
        item.realizedPnl += qty * price - costOfSold;
        item.qty -= qty;

        // Guard against data errors within a single portfolio (a SELL with
        // no matching BUY). Without this the position would carry a phantom
        // negative qty. Reset and surface it rather than silently corrupt.
        if (item.qty < -0.0001) {
          console.warn(`[PortfolioEngine] ${key}: sell exceeded holdings — clamping qty ${item.qty.toFixed(4)} → 0`);
          item.qty = 0;
          item.lots = [];
        }
      }
    });

    return Object.values(ledger)
      .filter(p => p.qty > 0.01)
      .map(p => {
        const totalCost = p.lots.reduce((s, l) => s + l.qty * l.costPerShare, 0);
        return {
          symbol:      p.symbol,
          portfolio:   p.portfolio,
          qty:         p.qty,
          totalCost,
          avgCost:     p.qty > 0 ? totalCost / p.qty : 0,
          lots:        p.lots,
          realizedPnl: p.realizedPnl,
        };
      });
  }

  /* ═══════════════════════════════════════════════════
     computeClosedTrades — realized round-trips (FIFO)
     ─────────────────────────────────────────────────
     Every SELL is matched against the oldest open lots; each produces a
     closed-trade record with cost basis, proceeds, P&L, %, and the
     quantity-weighted average holding period. Keyed per (portfolio, symbol),
     same split handling as computePositions. Used by the performance page.
     ══════════════════════════════════════════════════ */
  function computeClosedTrades(transactions) {
    const books = {};   // key `${portfolio}|${symbol}` → { lots: [{qty,cps,date}] }
    const trades = [];
    const relevant = _sorted(transactions.filter(_isRelevant));

    relevant.forEach(row => {
      const sym = (row.Symbol || '').toString().trim().toUpperCase();
      if (!sym || !isTicker(sym)) return;
      const port = (row.Portfolio || '').trim();
      const key  = `${port}|${sym}`;
      if (!books[key]) books[key] = { lots: [] };
      const b = books[key];

      if (row.subCategory === 'SPLIT') {
        const delta = n(row.Qty);   // signed: negative = reverse split
        const held  = b.lots.reduce((s, l) => s + l.qty, 0);
        if (held > 0.001 && delta !== 0 && held + delta > 0.001) {
          const ratio = (held + delta) / held;
          b.lots.forEach(l => { l.qty *= ratio; l.cps /= ratio; });
        }
        return;
      }

      if (_isTransfer(row)) { _moveLots(row, b.lots, 'cps'); return; }

      const action = _action(row);
      if (!action) return;
      const qty   = Math.abs(n(row.Qty));
      const price = Math.abs(n(row.ExecutionRate));
      if (!qty) return;
      const cps = price > 0 ? price : Math.abs(n(row.TotalFX)) / qty;

      if (action === 'BUY') {
        b.lots.push({ qty, cps, date: row.Date });
      } else {
        let remaining = qty, cost = 0, weightedDays = 0;
        const sellMs = new Date(row.Date).getTime();
        while (remaining > 0.0001 && b.lots.length > 0) {
          const lot  = b.lots[0];
          const take = Math.min(lot.qty, remaining);
          cost         += take * lot.cps;
          weightedDays += take * ((sellMs - new Date(lot.date).getTime()) / 86400000);
          lot.qty      -= take;
          remaining    -= take;
          if (lot.qty < 0.0001) b.lots.shift();
        }
        const filled   = qty - remaining;
        if (filled <= 0.0001) return;     // sell with no matching buy — skip
        const proceeds = filled * price;
        trades.push({
          symbol: sym, portfolio: port,
          sellDate: row.Date,
          qty: filled,
          buyAvg:  cost / filled,
          sellPrice: price,
          cost, proceeds,
          pnl: proceeds - cost,
          pnlPct: cost > 0 ? ((proceeds - cost) / cost) * 100 : 0,
          holdDays: filled > 0 ? weightedDays / filled : 0,
        });
      }
    });

    return trades.sort((a, b) => new Date(b.sellDate) - new Date(a.sellDate));
  }

  /* ═══════════════════════════════════════════════════
     computeEquityCurve — time series of cash / realized / unrealized
     ─────────────────────────────────────────────────
     Reconstructs, at a monthly grid from the first trade to today:
       • cash       — running cash (USD) from all flows (buys/sells, deposits,
                      dividends, interest, fees, taxes).
       • realized   — cumulative realized P&L from closed round-trips.
       • unrealized — holdings market value − cost basis, valued with each
                      symbol's split-adjusted historical close on that date.
     historyMap: { SYMBOL: [{date, close}, ...] }. fxSeries (אופציונלי) ממיר
     כל תזרים שקלי לפי השער של אותו יום; בלעדיו — fxRate הקבוע.
     ══════════════════════════════════════════════════ */
  /* ── שער לפי תאריך ──
     כל המרת שקל→דולר בגרף חייבת להיעשות **בשער של אותו יום**. הפקדה של
     ₪50,000 באוגוסט 2025 (שער 3.35) היא $14,925 — לא $16,600 לפי שער
     היום. בטווח שהנתונים מכסים השער נע 2.8005–4.07615, ולכן זה לא ניואנס:
     זה הקו שכל תשואה בגרף נמדדת מולו.
     בלי סדרה — חוזרים לשער הקבוע, בדיוק כמו קודם.                        */
  function _mkFxAt(series, fallback) {
    const d = series && series.d, r = series && series.r;
    if (!d || !d.length) return function () { return fallback; };
    return function (t) {
      const day = Math.floor(t / 86400000);
      if (day <= d[0]) return r[0];
      let lo = 0, hi = d.length - 1, best = r[0];
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (d[mid] <= day) { best = r[mid]; lo = mid + 1; } else hi = mid - 1;
      }
      return best;
    };
  }

  function _usdAmt(r, fx) {
    const f = n(r.TotalFX);
    if (Math.abs(f) > 0.001) return Math.abs(f);
    const ils = n(r.TotalILS);
    if (Math.abs(ils) > 0.001) return fx ? Math.abs(ils) / fx : Math.abs(ils);
    return 0;
  }

  function computeEquityCurve(txns, historyMap, fxRate, step = 'month', fxSeries = null) {
    const fxAt = _mkFxAt(fxSeries, fxRate);
    if (!txns || !txns.length) return [];
    const relevant = _sorted(txns.filter(_isRelevant)).filter(r => {
      const s = (r.Symbol || '').toString().trim().toUpperCase();
      return s && isTicker(s);
    });
    if (!relevant.length) return [];

    // Split events per symbol (date,ratio), derived from broker rows.
    const runQ = {}, splitEv = {}, seen = new Set();
    relevant.forEach(r => {
      const sym = r.Symbol.toString().trim().toUpperCase();
      const key = `${(r.Portfolio || '').trim()}|${sym}`;
      const q = Math.abs(n(r.Qty));
      if (r.subCategory === 'SPLIT') {
        const held = runQ[key] || 0, d = n(r.Qty);   // signed: negative = reverse split
        if (held > 0.001 && d !== 0 && held + d > 0.001) {
          const dk = `${sym}|${(r.Date || '').toString().slice(0, 10)}`;
          if (!seen.has(dk)) { (splitEv[sym] = splitEv[sym] || []).push({ t: new Date(r.Date).getTime(), ratio: (held + d) / held }); seen.add(dk); }
          runQ[key] = held + d;
        }
        return;
      }
      if (_isTransfer(r)) { runQ[key] = (runQ[key] || 0) + (r.subCategory === 'TRANSFER_IN' ? q : -q); return; }
      const act = _action(r); if (!act || !q) return;
      runQ[key] = (runQ[key] || 0) + (act === 'BUY' ? q : -q);
    });
    /* Events of ALL portfolios, stamped on the rows (engines/splits.js). A filtered,
       single-portfolio view may have no SPLIT row of its own when it had already
       sold or moved every share, while the price history is adjusted anyway. */
    relevant.forEach(r => { if (r.SplitEvents) splitEv[r.Symbol.toString().trim().toUpperCase()] = r.SplitEvents.map(e => ({ t: new Date(e.date).getTime(), ratio: e.ratio })); });
    const factorAfter = (sym, t) => { let f = 1; (splitEv[sym] || []).forEach(e => { if (e.t > t) f *= e.ratio; }); return f; };

    // Realized (cumulative) from closed trades — keep symbol for per-symbol breakdown.
    const closedAsc = computeClosedTrades(txns)
      .map(c => ({ t: new Date(c.sellDate).getTime(), pnl: c.pnl, symbol: c.symbol }))
      .sort((a, b) => a.t - b.t);

    // Cash = sum of each portfolio's running CashBalanceILS (→USD). It's a
    // per-portfolio balance, so we track the latest per portfolio and sum.
    const cashBal = txns
      .map(r => ({ t: new Date(r.Date).getTime(), port: (r.Portfolio || '').trim(), ils: n(r.CashBalanceILS) }))
      .filter(x => isFinite(x.t) && Math.abs(x.ils) > 0.0001)
      .sort((a, b) => a.t - b.t);

    // Invested capital (net deposits) and cash adjustments (income − costs),
    // both cumulative in USD — used for the "invested vs value" view.
    const invDeltas = [], adjDeltas = [], taxRows = [];
    txns.forEach(r => {
      const t = new Date(r.Date).getTime(); if (!isFinite(t)) return;
      const sub = r.subCategory, fxT = fxAt(t), usd = _usdAmt(r, fxT);
      if (sub === 'DEPOSIT') { const ils = n(r.TotalILS); const v = fxT ? ils / fxT : ils; if (Math.abs(v) > 0.0001) invDeltas.push({ t, d: v }); }
      else if (sub === 'CASH_DIVIDEND' || sub === 'CREDIT_INTEREST' || sub === 'TAX_REFUND') adjDeltas.push({ t, d: usd });
      else if (sub === 'TRADE_COMMISSION' || sub === 'MGMT_FEE' || sub === 'DEBIT_INTEREST' || sub === 'CAPITAL_GAIN_TAX' || sub === 'DIVIDEND_TAX') adjDeltas.push({ t, d: -usd });
      /* "מס לשלם" / "מגן מס": the amount is in Qty (ILS); TotalILS is 0. */
      else if (sub === 'TAX_PAYMENT' || sub === 'TAX_PROVISION') taxRows.push({ t, fx: fxT, key: `${(r.Portfolio || '').trim()}|${(r.Date || '').toString().slice(0, 4)}`, ils: Math.abs(n(r.Qty)) * (sub === 'TAX_PAYMENT' ? 1 : -1) });
    });
    /* Capital-gains tax is NET, per portfolio and calendar year, never below 0:
       "מגן מס" is a credit against "מס לשלם", an unused credit is not income,
       and it neither crosses portfolios nor carries into the next year. Same
       rule as engines/friction.js. Each row contributes the change it makes to
       the clamped net, at its own day's rate. (21.12.2026) */
    const taxNet = {};
    taxRows.sort((a, b) => a.t - b.t).forEach(x => {
      const before = taxNet[x.key] || 0, after = before + x.ils;
      taxNet[x.key] = after;
      const d = Math.max(0, after) - Math.max(0, before);
      if (Math.abs(d) > 0.0001) adjDeltas.push({ t: x.t, d: -(x.fx ? d / x.fx : d) });
    });
    invDeltas.sort((a, b) => a.t - b.t);
    adjDeltas.sort((a, b) => a.t - b.t);

    // Price history → sorted arrays + advancing pointers.
    const hist = {}, ptr = {};
    Object.entries(historyMap || {}).forEach(([s, rows]) => {
      hist[s.toUpperCase()] = (rows || [])
        .map(r => ({ t: new Date(r.date).getTime(), c: parseFloat(r.close) }))
        .filter(x => isFinite(x.t) && isFinite(x.c))
        .sort((a, b) => a.t - b.t);
    });
    const priceAt = (sym, t) => {
      const arr = hist[sym]; if (!arr || !arr.length) return null;
      let i = ptr[sym] || 0;
      while (i + 1 < arr.length && arr[i + 1].t <= t) i++;
      ptr[sym] = i;
      return arr[i].t > t ? null : arr[i].c;
    };

    // Holdings replay (per portfolio|symbol) advanced lazily to each grid date.
    const books = {}; let evi = 0;
    const applyUpTo = tLimit => {
      while (evi < relevant.length) {
        const r = relevant[evi];
        if (new Date(r.Date).getTime() > tLimit) break;
        evi++;
        const sym = r.Symbol.toString().trim().toUpperCase();
        const key = `${(r.Portfolio || '').trim()}|${sym}`;
        if (!books[key]) books[key] = { lots: [] };
        const b = books[key];
        const q = Math.abs(n(r.Qty));
        if (r.subCategory === 'SPLIT') {
          const held = b.lots.reduce((s, l) => s + l.qty, 0);
          const d = n(r.Qty);   // signed: negative = reverse split
          if (held > 0.001 && d !== 0 && held + d > 0.001) { const ratio = (held + d) / held; b.lots.forEach(l => { l.qty *= ratio; l.cps /= ratio; }); }
          continue;
        }
        if (_isTransfer(r)) { _moveLots(r, b.lots, 'cps'); continue; }
        const act = _action(r); if (!act || !q) continue;
        const price = Math.abs(n(r.ExecutionRate));
        const cps = price > 0 ? price : Math.abs(n(r.TotalFX)) / q;
        if (act === 'BUY') b.lots.push({ qty: q, cps, date: r.Date });
        else { let rem = q; while (rem > 0.0001 && b.lots.length) { const lot = b.lots[0]; const take = Math.min(lot.qty, rem); lot.qty -= take; rem -= take; if (lot.qty < 0.0001) b.lots.shift(); } }
      }
    };

    // Grid from first trade to today — monthly (default) or daily (step='day').
    const firstT = new Date(relevant[0].Date).getTime();
    const grid = []; const now = Date.now();
    let d = new Date(firstT);
    if (step === 'day') {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      while (d.getTime() <= now) { grid.push(d.getTime()); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); }
    } else {
      d = new Date(d.getFullYear(), d.getMonth(), 1);
      while (d.getTime() <= now) { grid.push(d.getTime()); d = new Date(d.getFullYear(), d.getMonth() + 1, 1); }
    }
    if (!grid.length || grid[grid.length - 1] !== now) grid.push(now);

    const points = [];
    const realBySym = {};
    const cashByPort = {};
    let realized = 0, cbi = 0, ri = 0, invested = 0, cashAdj = 0, ii = 0, ai = 0;
    grid.forEach(gt => {
      while (cbi < cashBal.length && cashBal[cbi].t <= gt) { cashByPort[cashBal[cbi].port] = cashBal[cbi].ils; cbi++; }
      while (ii < invDeltas.length && invDeltas[ii].t <= gt) invested += invDeltas[ii++].d;
      while (ai < adjDeltas.length && adjDeltas[ai].t <= gt) cashAdj += adjDeltas[ai++].d;
      const cashIls = Object.values(cashByPort).reduce((s, v) => s + v, 0);
      const cash = fxAt(gt) ? cashIls / fxAt(gt) : cashIls;
      while (ri < closedAsc.length && closedAsc[ri].t <= gt) {
        realized += closedAsc[ri].pnl;
        realBySym[closedAsc[ri].symbol] = (realBySym[closedAsc[ri].symbol] || 0) + closedAsc[ri].pnl;
        ri++;
      }
      applyUpTo(gt);

      const bySymHold = {};
      Object.entries(books).forEach(([key, b]) => {
        const sym = key.split('|')[1];
        const q = b.lots.reduce((s, l) => s + l.qty, 0);
        const cost = b.lots.reduce((s, l) => s + l.qty * l.cps, 0);
        if (!bySymHold[sym]) bySymHold[sym] = { q: 0, cost: 0 };
        bySymHold[sym].q += q; bySymHold[sym].cost += cost;
      });
      let mv = 0, costBasis = 0;
      // Per-symbol total P&L (unrealized + realized) — for the returns breakdown.
      const bySym = {};
      const allSyms = new Set([...Object.keys(bySymHold), ...Object.keys(realBySym)]);
      allSyms.forEach(sym => {
        const o = bySymHold[sym] || { q: 0, cost: 0 };
        costBasis += o.cost;
        let unrSym = 0;
        if (o.q > 0.001) {
          const px = priceAt(sym, gt);
          const valSym = px != null ? o.q * factorAfter(sym, gt) * px : o.cost;
          mv += valSym;
          unrSym = valSym - o.cost;
        }
        bySym[sym] = unrSym + (realBySym[sym] || 0);
      });
      points.push({ t: gt, cash, realized, unrealized: mv - costBasis, marketValue: mv, invested, cashAdj, bySym });
    });
    return points;
  }


  /* ═══════════════════════════════════════════════════
     computeLotSlices — every FIFO match, as its own record
     ─────────────────────────────────────────────────
     computeClosedTrades answers "what did this SELL earn" and collapses the
     lots behind it into a quantity-weighted average holding period. That is
     the right shape for a trades table and the wrong shape for measuring
     performance against a benchmark, which needs the exact window each
     slice of capital was actually exposed for.

     So this emits one record per (lot, sell) match — plus one per lot that
     is still open — and deliberately shares this module's private helpers
     (_sorted, _isRelevant, _action, split scaling) rather than restating
     them somewhere else. Two FIFO implementations that must be kept in
     step is a bug waiting for the next corporate action.

     Nothing here changes computePositions or computeClosedTrades.
     ══════════════════════════════════════════════════ */
  function computeLotSlices(transactions) {
    const books  = {};   // key → { portfolio, symbol, lots: [{qty, cps, date}] }
    const slices = [];
    const relevant = _sorted((transactions || []).filter(_isRelevant));

    relevant.forEach(row => {
      const sym = (row.Symbol || '').toString().trim().toUpperCase();
      if (!sym || !isTicker(sym)) return;
      const port = (row.Portfolio || '').trim();
      const key  = `${port}|${sym}`;
      if (!books[key]) books[key] = { portfolio: port, symbol: sym, lots: [] };
      const b = books[key];

      if (row.subCategory === 'SPLIT') {
        const delta = n(row.Qty);   // signed: negative = reverse split
        const held  = b.lots.reduce((s, l) => s + l.qty, 0);
        if (held > 0.001 && delta !== 0 && held + delta > 0.001) {
          const ratio = (held + delta) / held;
          b.lots.forEach(l => { l.qty *= ratio; l.cps /= ratio; });
        }
        return;
      }

      if (_isTransfer(row)) { _moveLots(row, b.lots, 'cps'); return; }

      const action = _action(row);
      if (!action) return;
      const qty   = Math.abs(n(row.Qty));
      const price = Math.abs(n(row.ExecutionRate));
      if (!qty) return;
      const cps = price > 0 ? price : Math.abs(n(row.TotalFX)) / qty;

      if (action === 'BUY') { b.lots.push({ qty, cps, date: row.Date }); return; }

      let rem = qty;
      while (rem > 0.0001 && b.lots.length > 0) {
        const lot  = b.lots[0];
        const take = Math.min(lot.qty, rem);
        slices.push({
          symbol: sym, portfolio: port, qty: take,
          buyPrice: lot.cps, buyDate: lot.date,
          sellPrice: price,  sellDate: row.Date,
          open: false,
          ...(lot.origin ? { origin: lot.origin } : {}),   // bought in another portfolio
        });
        lot.qty -= take; rem -= take;
        if (lot.qty < 0.0001) b.lots.shift();
      }
      // rem > 0 here means a SELL with no matching BUY — same data error
      // computePositions clamps. Emitting nothing is the honest response.
    });

    Object.values(books).forEach(b => {
      b.lots.forEach(l => {
        if (l.qty > 0.0001) slices.push({
          symbol: b.symbol, portfolio: b.portfolio, qty: l.qty,
          buyPrice: l.cps, buyDate: l.date,
          sellPrice: null, sellDate: null,
          open: true,
          ...(l.origin ? { origin: l.origin } : {}),
        });
      });
    });

    return slices;
  }

  return { computePositions, computeClosedTrades, computeEquityCurve, computeLotSlices };
})();
