const express = require('express');
const { getDb, getLocalDateString, getLocalTimestamp } = require('../db/database');
const { getStockSummary } = require('../services/stockService');

const router = express.Router();

// GET /api/stock - Current stock summary + recent entries & closures
router.get('/', (req, res) => {
  const db = getDb();
  const summary = getStockSummary();

  const recentEntries = db
    .prepare(`
      SELECT se.id, se.product_id, p.name AS product_name, se.cartons_in, se.weight_kg_in,
             se.purchase_price_xaf, se.cold_room, se.entry_date, se.note
      FROM stock_entries se
      JOIN products p ON p.id = se.product_id
      ORDER BY se.id DESC
      LIMIT 30
    `)
    .all();

  const recentClosures = db
    .prepare(`
      SELECT sc.id, sc.product_id, p.name AS product_name, sc.cartons_finished,
             sc.loss_kg, sc.reason, sc.closed_at
      FROM stock_closures_lots sc
      JOIN products p ON p.id = sc.product_id
      ORDER BY sc.id DESC
      LIMIT 30
    `)
    .all();

  res.json({
    summary,
    recent_entries: recentEntries,
    recent_closures: recentClosures
  });
});

// POST /api/stock/entries - Add received cartons / kg
router.post('/entries', (req, res) => {
  const db = getDb();
  const { product_id, cartons_in, weight_kg_in, purchase_price_xaf, cold_room, entry_date, note } = req.body;

  const prodId = Number(product_id);
  const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(prodId);
  if (!product) return res.status(404).json({ error: 'Produit introuvable.' });

  const cartons = Math.max(0, Math.round(Number(cartons_in) || 0));
  const defaultCartonKg = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'default_carton_kg'").get()?.value || 10);
  const weightKg = weight_kg_in !== undefined && weight_kg_in !== '' && Number(weight_kg_in) > 0
    ? Number(weight_kg_in)
    : cartons * defaultCartonKg;

  if (cartons <= 0 && weightKg <= 0) {
    return res.status(400).json({ error: 'Indiquez au moins 1 carton ou un poids en kg.' });
  }

  const purchasePrice = Math.max(0, Math.round(Number(purchase_price_xaf) || 0));
  const room = cold_room && String(cold_room).trim() ? String(cold_room).trim() : 'Chambre Froide 1';
  const dateStr = entry_date && /^\d{4}-\d{2}-\d{2}$/.test(entry_date) ? entry_date : getLocalDateString();
  const noteStr = note ? String(note).trim() : null;

  const info = db
    .prepare(`
      INSERT INTO stock_entries (product_id, cartons_in, weight_kg_in, purchase_price_xaf, cold_room, entry_date, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(prodId, cartons, weightKg, purchasePrice, room, dateStr, noteStr);

  res.status(201).json({
    id: info.lastInsertRowid,
    product_id: prodId,
    cartons_in: cartons,
    weight_kg_in: weightKg,
    cold_room: room,
    entry_date: dateStr
  });
});

// POST /api/stock/closures - Declare finished cartons or defrosting/frost losses
router.post('/closures', (req, res) => {
  const db = getDb();
  const { product_id, cartons_finished, loss_kg, reason } = req.body;

  const prodId = Number(product_id);
  const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(prodId);
  if (!product) return res.status(404).json({ error: 'Produit introuvable.' });

  const cartonsFinished = Math.max(0, Math.round(Number(cartons_finished) || 0));
  const lossKg = Math.max(0, Number(loss_kg) || 0);

  if (cartonsFinished <= 0 && lossKg <= 0) {
    return res.status(400).json({ error: 'Indiquez un nombre de cartons finis ou une perte en kg.' });
  }

  const validReasons = ['degivrage', 'givre', 'autre'];
  const cleanReason = validReasons.includes(reason) ? reason : 'autre';
  const closedAt = getLocalTimestamp();

  const info = db
    .prepare(`
      INSERT INTO stock_closures_lots (product_id, cartons_finished, loss_kg, reason, closed_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .run(prodId, cartonsFinished, lossKg, cleanReason, closedAt);

  res.status(201).json({
    id: info.lastInsertRowid,
    product_id: prodId,
    cartons_finished: cartonsFinished,
    loss_kg: lossKg,
    reason: cleanReason,
    closed_at: closedAt
  });
});

module.exports = router;
