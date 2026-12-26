const express = require('express');
const fs = require('fs');
const path = require('path');
const { getDb, getLocalDateString, getLocalTimestamp, CLOSINGS_DIR, DB_PATH } = require('../db/database');
const { generateClosingPdf } = require('../services/pdfClosing');
const { getStockSummary } = require('../services/stockService');

const router = express.Router();

/**
 * Helper to gather all daily dashboard & closing report metrics from SQLite for a given date.
 */
function getDailySummaryData(dateStr) {
  const db = getDb();

  const salesAgg = db
    .prepare(`
      SELECT
        COUNT(*) AS total_count,
        COALESCE(SUM(total_xaf), 0) AS total_xaf,
        COALESCE(SUM(cash_xaf), 0) AS cash_xaf,
        COALESCE(SUM(momo_xaf), 0) AS momo_xaf,
        COALESCE(SUM(CASE WHEN payment_mode = 'credit' THEN total_xaf ELSE 0 END), 0) AS credit_xaf
      FROM sales
      WHERE sale_date = ?
    `)
    .get(dateStr);

  // Sales breakdown by product and format for today
  const salesByProductRaw = db
    .prepare(`
      SELECT p.id AS product_id, p.name AS product_name, si.format_label,
             COALESCE(SUM(si.qty), 0) AS total_qty,
             COALESCE(SUM(si.line_total_xaf), 0) AS total_xaf
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN products p ON p.id = si.product_id
      WHERE s.sale_date = ?
      GROUP BY p.id, si.format_label
      ORDER BY p.name ASC, si.format_label ASC
    `)
    .all(dateStr);

  const productGroupMap = new Map();
  for (const row of salesByProductRaw) {
    if (!productGroupMap.has(row.product_id)) {
      productGroupMap.set(row.product_id, {
        product_id: row.product_id,
        product_name: row.product_name,
        formats: [],
        total_xaf: 0
      });
    }
    const g = productGroupMap.get(row.product_id);
    g.formats.push({ format_label: row.format_label, qty: row.total_qty, total_xaf: row.total_xaf });
    g.total_xaf += row.total_xaf;
  }
  const salesByProduct = Array.from(productGroupMap.values()).sort((a, b) => b.total_xaf - a.total_xaf);

  const creditSales = db
    .prepare(`
      SELECT id, total_xaf, credit_client, created_at
      FROM sales
      WHERE sale_date = ? AND payment_mode = 'credit'
      ORDER BY id DESC
    `)
    .all(dateStr);

  // Open (unpaid / partially paid) credits across all dates
  const openCredits = db
    .prepare(`
      SELECT s.id, s.sale_date, s.credit_client, s.total_xaf, s.created_at,
             COALESCE((SELECT SUM(cp.amount_xaf) FROM credit_payments cp WHERE cp.sale_id = s.id), 0) AS paid_xaf
      FROM sales s
      WHERE s.payment_mode = 'credit'
      ORDER BY s.id DESC
    `)
    .all()
    .map((c) => ({ ...c, remaining_xaf: Math.max(0, c.total_xaf - c.paid_xaf) }))
    .filter((c) => c.remaining_xaf > 0);

  // Credit repayments received today
  const creditPaymentsToday = db
    .prepare(`
      SELECT cp.id, cp.sale_id, s.credit_client, cp.amount_xaf, cp.payment_mode, cp.created_at
      FROM credit_payments cp
      JOIN sales s ON s.id = cp.sale_id
      WHERE cp.payment_date = ?
      ORDER BY cp.id DESC
    `)
    .all(dateStr);

  const creditCashCollected = creditPaymentsToday
    .filter((p) => p.payment_mode === 'cash')
    .reduce((sum, p) => sum + p.amount_xaf, 0);
  const creditMomoCollected = creditPaymentsToday
    .filter((p) => p.payment_mode === 'momo')
    .reduce((sum, p) => sum + p.amount_xaf, 0);

  // Cash expenses today
  const expensesToday = db
    .prepare(`
      SELECT id, expense_date, category, description, amount_xaf, created_at
      FROM cash_expenses
      WHERE expense_date = ?
      ORDER BY id DESC
    `)
    .all(dateStr);
  const expensesTotalXaf = expensesToday.reduce((sum, e) => sum + e.amount_xaf, 0);

  const stockEntriesToday = db
    .prepare(`
      SELECT se.id, p.name AS product_name, se.cartons_in, se.weight_kg_in, se.cold_room, se.note, se.entry_date
      FROM stock_entries se
      JOIN products p ON p.id = se.product_id
      WHERE se.entry_date = ?
      ORDER BY se.id DESC
    `)
    .all(dateStr);

  const closuresToday = db
    .prepare(`
      SELECT sc.id, p.name AS product_name, sc.cartons_finished, sc.loss_kg, sc.reason, sc.closed_at
      FROM stock_closures_lots sc
      JOIN products p ON p.id = sc.product_id
      WHERE substr(sc.closed_at, 1, 10) = ?
      ORDER BY sc.id DESC
    `)
    .all(dateStr);

  const priceChangesToday = db
    .prepare(`
      SELECT ph.id, p.name AS product_name, ph.format_label, ph.price_xaf, ph.effective_from
      FROM price_history ph
      JOIN products p ON p.id = ph.product_id
      WHERE substr(ph.effective_from, 1, 10) = ?
        AND (ph.changed_by_pin IS NULL OR ph.changed_by_pin != 'INIT')
      ORDER BY ph.id DESC
    `)
    .all(dateStr);

  const stockSummary = getStockSummary().filter((s) => s.active);
  const lowStock = stockSummary.filter((s) => s.remaining_cartons <= 2 || s.remaining_kg <= 10);

  const sessionRow = db
    .prepare('SELECT opening_cash_xaf, updated_at FROM daily_sessions WHERE session_date = ?')
    .get(dateStr);
  const openingCashXaf = sessionRow ? sessionRow.opening_cash_xaf : 0;
  const expectedCashXaf = openingCashXaf + (salesAgg.cash_xaf || 0) + creditCashCollected - expensesTotalXaf;

  const shopName = db.prepare("SELECT value FROM app_settings WHERE key = 'shop_name'").get()?.value || 'Boucherie Congelée Brazza';
  const shopAddress = db.prepare("SELECT value FROM app_settings WHERE key = 'shop_address'").get()?.value || 'Brazzaville, Congo';
  const shopPhone = db.prepare("SELECT value FROM app_settings WHERE key = 'shop_phone'").get()?.value || '';

  return {
    date: dateStr,
    shop_info: { shop_name: shopName, shop_address: shopAddress, shop_phone: shopPhone },
    opening_cash_xaf: openingCashXaf,
    expected_cash_xaf: expectedCashXaf,
    expenses_total_xaf: expensesTotalXaf,
    credit_cash_collected: creditCashCollected,
    credit_momo_collected: creditMomoCollected,
    sales_summary: salesAgg,
    sales_by_product: salesByProduct,
    credit_sales: creditSales,
    open_credits: openCredits,
    credit_payments_today: creditPaymentsToday,
    expenses_today: expensesToday,
    stock_entries_today: stockEntriesToday,
    closures_today: closuresToday,
    price_changes_today: priceChangesToday,
    stock_summary: stockSummary,
    low_stock: lowStock
  };
}

// GET /api/closing/dashboard?date=YYYY-MM-DD
router.get('/dashboard', (req, res) => {
  const db = getDb();
  const dateStr = req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
    ? req.query.date
    : getLocalDateString();

  const summary = getDailySummaryData(dateStr);
  const closings = db
    .prepare(`
      SELECT id, closing_number, closing_date, opening_cash_xaf, expected_cash_xaf,
             declared_cash_xaf, variance_xaf, pdf_path, sha256_hash, created_at
      FROM daily_closings
      ORDER BY closing_number DESC
      LIMIT 30
    `)
    .all();

  res.json({
    ...summary,
    closings
  });
});

// POST /api/closing/opening-cash
router.post('/opening-cash', (req, res) => {
  const db = getDb();
  const { opening_cash_xaf, date } = req.body;
  const dateStr = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getLocalDateString();
  const amount = Math.max(0, Math.round(Number(opening_cash_xaf) || 0));
  const now = getLocalTimestamp();

  db.prepare(`
    INSERT INTO daily_sessions (session_date, opening_cash_xaf, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(session_date) DO UPDATE SET
      opening_cash_xaf = excluded.opening_cash_xaf,
      updated_at = excluded.updated_at
  `).run(dateStr, amount, now);

  res.json({ date: dateStr, opening_cash_xaf: amount, updated_at: now });
});

// POST /api/closing/expenses - Record a cash drawer expense
router.post('/expenses', (req, res) => {
  const db = getDb();
  const { category, description, amount_xaf, date } = req.body;
  const amount = Math.round(Number(amount_xaf) || 0);
  if (amount <= 0) return res.status(400).json({ error: 'Le montant de la dépense doit être supérieur à 0 FCFA.' });

  const dateStr = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getLocalDateString();
  const cat = category && String(category).trim() ? String(category).trim() : 'Autre dépense';
  const desc = description ? String(description).trim() : '';
  const now = getLocalTimestamp();

  const info = db
    .prepare('INSERT INTO cash_expenses (expense_date, category, description, amount_xaf, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(dateStr, cat, desc, amount, now);

  res.status(201).json({ id: info.lastInsertRowid, expense_date: dateStr, category: cat, description: desc, amount_xaf: amount, created_at: now });
});

// DELETE /api/closing/expenses/:id
router.delete('/expenses/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM cash_expenses WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// POST /api/closing/credits/:saleId/pay - Collect a credit repayment
router.post('/credits/:saleId/pay', (req, res) => {
  const db = getDb();
  const saleId = Number(req.params.saleId);
  const { amount_xaf, payment_mode } = req.body;

  const sale = db.prepare("SELECT id, total_xaf, payment_mode FROM sales WHERE id = ? AND payment_mode = 'credit'").get(saleId);
  if (!sale) return res.status(404).json({ error: 'Vente à crédit introuvable.' });

  const paidRow = db.prepare('SELECT COALESCE(SUM(amount_xaf), 0) AS paid FROM credit_payments WHERE sale_id = ?').get(saleId);
  const remaining = Math.max(0, sale.total_xaf - (paidRow?.paid || 0));
  if (remaining <= 0) return res.status(400).json({ error: 'Ce crédit est déjà soldé.' });

  const amount = Math.min(remaining, Math.max(0, Math.round(Number(amount_xaf) || remaining)));
  if (amount <= 0) return res.status(400).json({ error: 'Montant invalide.' });

  const mode = payment_mode === 'momo' ? 'momo' : 'cash';
  const dateStr = getLocalDateString();
  const now = getLocalTimestamp();

  const info = db
    .prepare('INSERT INTO credit_payments (sale_id, payment_date, amount_xaf, payment_mode, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(saleId, dateStr, amount, mode, now);

  res.status(201).json({ id: info.lastInsertRowid, sale_id: saleId, amount_xaf: amount, payment_mode: mode, remaining_xaf: remaining - amount });
});

// POST /api/closing/generate
router.post('/generate', async (req, res) => {
  try {
    const db = getDb();
    const { declared_cash_xaf, opening_cash_xaf, date } = req.body;
    const dateStr = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getLocalDateString();
    const now = getLocalTimestamp();

    if (opening_cash_xaf !== undefined && opening_cash_xaf !== null && opening_cash_xaf !== '') {
      const openVal = Math.max(0, Math.round(Number(opening_cash_xaf) || 0));
      db.prepare(`
        INSERT INTO daily_sessions (session_date, opening_cash_xaf, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(session_date) DO UPDATE SET
          opening_cash_xaf = excluded.opening_cash_xaf,
          updated_at = excluded.updated_at
      `).run(dateStr, openVal, now);
    }

    const summary = getDailySummaryData(dateStr);
    const declaredCash = Math.max(0, Math.round(Number(declared_cash_xaf) || 0));
    const expectedCash = summary.expected_cash_xaf;
    const variance = declaredCash - expectedCash;

    const maxRow = db.prepare('SELECT COALESCE(MAX(closing_number), 0) AS max_num FROM daily_closings').get();
    const closingNumber = (maxRow?.max_num || 0) + 1;

    const { pdfPath, sha256Hash } = await generateClosingPdf({
      ...summary,
      closingNumber,
      closingDate: dateStr,
      createdAt: now,
      declaredCashXaf: declaredCash,
      varianceXaf: variance,
      outputDir: CLOSINGS_DIR
    });

    const relativePdfPath = path.relative(path.resolve(__dirname, '..', '..'), pdfPath).replace(/\\/g, '/');

    const info = db
      .prepare(`
        INSERT INTO daily_closings (
          closing_number, closing_date, opening_cash_xaf, expected_cash_xaf,
          declared_cash_xaf, variance_xaf, pdf_path, sha256_hash, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        closingNumber,
        dateStr,
        summary.opening_cash_xaf,
        expectedCash,
        declaredCash,
        variance,
        relativePdfPath,
        sha256Hash,
        now
      );

    res.status(201).json({
      id: info.lastInsertRowid,
      closing_number: closingNumber,
      closing_date: dateStr,
      opening_cash_xaf: summary.opening_cash_xaf,
      expected_cash_xaf: expectedCash,
      declared_cash_xaf: declaredCash,
      variance_xaf: variance,
      pdf_path: relativePdfPath,
      sha256_hash: sha256Hash,
      download_url: `/api/closing/${info.lastInsertRowid}/pdf`,
      created_at: now
    });
  } catch (err) {
    console.error('Erreur génération PDF clôture:', err);
    res.status(500).json({ error: 'Erreur lors de la génération du PDF de clôture.' });
  }
});

// GET /api/closing/:id/pdf
router.get('/:id/pdf', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id, closing_number, closing_date, pdf_path FROM daily_closings WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Clôture introuvable.' });

  const absPath = path.resolve(__dirname, '..', '..', row.pdf_path);
  if (!fs.existsSync(absPath)) {
    return res.status(404).json({ error: 'Fichier PDF introuvable sur le disque.' });
  }

  res.download(absPath, `cloture-#${row.closing_number}-${row.closing_date}.pdf`);
});

// GET /api/closing/backup - Download raw SQLite database file for USB/phone backup
router.get('/backup', (req, res) => {
  if (!fs.existsSync(DB_PATH)) {
    return res.status(404).json({ error: 'Base SQLite introuvable.' });
  }
  const dateStr = getLocalDateString();
  res.download(DB_PATH, `sauvegarde-boucherie-${dateStr}.db`);
});

module.exports = router;
