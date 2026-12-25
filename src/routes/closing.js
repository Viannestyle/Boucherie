const express = require('express');
const fs = require('fs');
const path = require('path');
const { getDb, getLocalDateString, getLocalTimestamp, CLOSINGS_DIR } = require('../db/database');
const { generateClosingPdf } = require('../services/pdfClosing');

const router = express.Router();

/**
 * Helper to gather all daily dashboard metrics from SQLite for a given date.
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

  const creditSales = db
    .prepare(`
      SELECT id, total_xaf, credit_client, created_at
      FROM sales
      WHERE sale_date = ? AND payment_mode = 'credit'
      ORDER BY id DESC
    `)
    .all(dateStr);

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

  const sessionRow = db
    .prepare('SELECT opening_cash_xaf, updated_at FROM daily_sessions WHERE session_date = ?')
    .get(dateStr);
  const openingCashXaf = sessionRow ? sessionRow.opening_cash_xaf : 0;
  const expectedCashXaf = openingCashXaf + (salesAgg.cash_xaf || 0);

  return {
    date: dateStr,
    opening_cash_xaf: openingCashXaf,
    expected_cash_xaf: expectedCashXaf,
    sales_summary: salesAgg,
    credit_sales: creditSales,
    stock_entries_today: stockEntriesToday,
    closures_today: closuresToday,
    price_changes_today: priceChangesToday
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

// POST /api/closing/opening-cash - Save morning opening cash for today (or given date)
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

// POST /api/closing/generate - Generate sequential daily closing PDF + store in daily_closings
router.post('/generate', async (req, res) => {
  try {
    const db = getDb();
    const { declared_cash_xaf, opening_cash_xaf, date } = req.body;
    const dateStr = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getLocalDateString();
    const now = getLocalTimestamp();

    // Update opening cash if provided in the closing form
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
    const shopName = db.prepare("SELECT value FROM app_settings WHERE key = 'shop_name'").get()?.value || 'Boucherie Congelée Brazza';

    const { pdfPath, sha256Hash } = await generateClosingPdf({
      shopName,
      closingNumber,
      closingDate: dateStr,
      createdAt: now,
      openingCashXaf: summary.opening_cash_xaf,
      expectedCashXaf: expectedCash,
      declaredCashXaf: declaredCash,
      varianceXaf: variance,
      salesSummary: summary.sales_summary,
      creditSales: summary.credit_sales,
      stockEntriesToday: summary.stock_entries_today,
      closuresToday: summary.closures_today,
      priceChangesToday: summary.price_changes_today,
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

// GET /api/closing/:id/pdf - Download PDF by closing ID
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

module.exports = router;
