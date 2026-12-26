const express = require('express');
const { getDb, getLocalDateString, getLocalTimestamp } = require('../db/database');

const router = express.Router();

// GET /api/sales?date=YYYY-MM-DD
router.get('/', (req, res) => {
  const db = getDb();
  const dateStr = req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
    ? req.query.date
    : getLocalDateString();

  const sales = db
    .prepare(`
      SELECT id, sale_date, total_xaf, amount_received_xaf, change_due_xaf,
             payment_mode, cash_xaf, momo_xaf, credit_client, created_at
      FROM sales
      WHERE sale_date = ?
      ORDER BY id DESC
    `)
    .all(dateStr);

  const itemsStmt = db.prepare(`
    SELECT si.id, si.sale_id, si.product_id, p.name AS product_name,
           si.format_label, si.qty, si.unit_price_xaf, si.line_total_xaf
    FROM sale_items si
    JOIN products p ON p.id = si.product_id
    WHERE si.sale_id = ?
  `);

  const enriched = sales.map((s) => ({
    ...s,
    items: itemsStmt.all(s.id)
  }));

  res.json({ date: dateStr, sales: enriched });
});

// POST /api/sales - Record a sale + sale_items in a single SQLite transaction
router.post('/', (req, res) => {
  const db = getDb();
  const { items, payment_mode, amount_received_xaf, cash_xaf, momo_xaf, credit_client } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Le ticket est vide.' });
  }

  const validModes = ['cash', 'momo', 'mixed', 'credit'];
  if (!validModes.includes(payment_mode)) {
    return res.status(400).json({ error: 'Mode de paiement invalide.' });
  }

  // Validate and compute line totals server-side from submitted qty & unit_price_xaf (or latest price)
  const prodCheck = db.prepare('SELECT id, name FROM products WHERE id = ?');
  const normalizedItems = [];
  let totalXaf = 0;

  for (const item of items) {
    const productId = Number(item.product_id);
    const prod = prodCheck.get(productId);
    if (!prod) {
      return res.status(400).json({ error: `Produit #${productId} introuvable.` });
    }
    const qty = Number(item.qty);
    const unitPrice = Math.round(Number(item.unit_price_xaf));
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      return res.status(400).json({ error: 'Quantité ou prix invalide dans le ticket.' });
    }
    const lineTotal = Math.round(qty * unitPrice);
    totalXaf += lineTotal;
    normalizedItems.push({
      product_id: productId,
      format_label: String(item.format_label || '1 kg'),
      qty,
      unit_price_xaf: unitPrice,
      line_total_xaf: lineTotal
    });
  }

  let cashPart = 0;
  let momoPart = 0;
  let amountReceived = 0;
  let changeDue = 0;
  let clientName = null;

  if (payment_mode === 'cash') {
    amountReceived = Math.round(Number(amount_received_xaf) || totalXaf);
    if (amountReceived < totalXaf) {
      return res.status(400).json({ error: 'Montant reçu insuffisant pour un paiement en espèces.' });
    }
    cashPart = totalXaf;
    changeDue = amountReceived - totalXaf;
  } else if (payment_mode === 'momo') {
    momoPart = totalXaf;
    amountReceived = totalXaf;
    changeDue = 0;
  } else if (payment_mode === 'mixed') {
    cashPart = Math.max(0, Math.round(Number(cash_xaf) || 0));
    momoPart = Math.max(0, Math.round(Number(momo_xaf) || 0));
    if (cashPart + momoPart < totalXaf) {
      return res.status(400).json({ error: 'Le total Cash + MoMo est inférieur au montant du ticket.' });
    }
    amountReceived = cashPart + momoPart;
    changeDue = amountReceived - totalXaf;
    // Net cash retained in drawer after giving change
    cashPart = Math.max(0, totalXaf - momoPart);
  } else if (payment_mode === 'credit') {
    clientName = credit_client ? String(credit_client).trim() : '';
    if (!clientName) {
      return res.status(400).json({ error: 'Le nom du client est obligatoire pour une vente à crédit.' });
    }
    amountReceived = 0;
    changeDue = 0;
  }

  const saleDate = getLocalDateString();
  const createdAt = getLocalTimestamp();

  const insertSale = db.prepare(`
    INSERT INTO sales (sale_date, total_xaf, amount_received_xaf, change_due_xaf, payment_mode, cash_xaf, momo_xaf, credit_client, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO sale_items (sale_id, product_id, format_label, qty, unit_price_xaf, line_total_xaf)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const saleId = db.transaction(() => {
    const info = insertSale.run(
      saleDate,
      totalXaf,
      amountReceived,
      changeDue,
      payment_mode,
      cashPart,
      momoPart,
      clientName,
      createdAt
    );
    const id = info.lastInsertRowid;
    for (const it of normalizedItems) {
      insertItem.run(id, it.product_id, it.format_label, it.qty, it.unit_price_xaf, it.line_total_xaf);
    }
    return id;
  })();

  res.status(201).json({
    id: saleId,
    sale_date: saleDate,
    total_xaf: totalXaf,
    amount_received_xaf: amountReceived,
    change_due_xaf: changeDue,
    payment_mode,
    cash_xaf: cashPart,
    momo_xaf: momoPart,
    credit_client: clientName,
    created_at: createdAt
  });
});

module.exports = router;
