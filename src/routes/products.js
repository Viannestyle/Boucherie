const express = require('express');
const { getDb, getLocalTimestamp } = require('../db/database');
const { DEFAULT_CATALOG } = require('../db/catalog');
const { getStockSummary } = require('../services/stockService');

const router = express.Router();

/**
 * Helper to fetch latest prices for all products from price_history.
 */
function getProductsWithPrices(includeInactive = false) {
  const db = getDb();
  const whereClause = includeInactive ? '' : 'WHERE p.active = 1';
  const products = db
    .prepare(`SELECT id, name, unit_type, icon_type, active FROM products p ${whereClause} ORDER BY p.id ASC`)
    .all();

  const latestPrices = db
    .prepare(`
      SELECT ph.id, ph.product_id, ph.format_label, ph.price_xaf, ph.effective_from, ph.changed_by_pin
      FROM price_history ph
      INNER JOIN (
        SELECT product_id, format_label, MAX(id) AS max_id
        FROM price_history
        GROUP BY product_id, format_label
      ) latest ON ph.id = latest.max_id
      ORDER BY ph.product_id ASC, ph.id ASC
    `)
    .all();

  const stockList = getStockSummary();
  const stockMap = new Map(stockList.map((s) => [s.product_id, s]));

  const pricesByProduct = new Map();
  for (const row of latestPrices) {
    if (!pricesByProduct.has(row.product_id)) {
      pricesByProduct.set(row.product_id, []);
    }
    pricesByProduct.get(row.product_id).push(row);
  }

  return products.map((p) => ({
    ...p,
    active: Boolean(p.active),
    prices: pricesByProduct.get(p.id) || [],
    stock: stockMap.get(p.id) || { remaining_cartons: 0, remaining_kg: 0 }
  }));
}

// GET /api/products?all=1
router.get('/', (req, res) => {
  const includeInactive = req.query.all === '1';
  res.json({ products: getProductsWithPrices(includeInactive) });
});

// POST /api/products - Add new product (custom name + chosen icon_type + multiple prices)
router.post('/', (req, res) => {
  const db = getDb();
  const { name, unit_type, icon_type, format_label, price_xaf, prices, pin } = req.body;

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Le nom du produit est requis.' });
  }
  const validUnits = ['carton', 'kg', 'half_kg', 'sachet'];
  const unit = validUnits.includes(unit_type) ? unit_type : 'kg';

  const pinEnabled = db.prepare("SELECT value FROM app_settings WHERE key = 'pin_enabled'").get()?.value === '1';
  const storedPin = db.prepare("SELECT value FROM app_settings WHERE key = 'manager_pin'").get()?.value || '1234';
  if (pinEnabled && pin !== undefined && String(pin) !== '' && String(pin) !== storedPin) {
    return res.status(403).json({ error: 'Code PIN gérant incorrect.' });
  }

  const now = getLocalTimestamp();
  const tx = db.transaction(() => {
    const info = db
      .prepare('INSERT INTO products (name, unit_type, icon_type, active) VALUES (?, ?, ?, 1)')
      .run(String(name).trim(), unit, icon_type ? String(icon_type).trim() : null);
    const productId = info.lastInsertRowid;

    const insertPrice = db.prepare(
      'INSERT INTO price_history (product_id, format_label, price_xaf, effective_from, changed_by_pin) VALUES (?, ?, ?, ?, ?)'
    );

    if (prices && typeof prices === 'object' && Object.keys(prices).length > 0) {
      for (const [fmt, val] of Object.entries(prices)) {
        const pVal = Math.round(Number(val) || 0);
        if (pVal > 0) {
          insertPrice.run(productId, String(fmt).trim(), pVal, now, pin ? 'PIN_OK' : 'AJOUT_RAPIDE');
        }
      }
    } else {
      const label = format_label && String(format_label).trim() ? String(format_label).trim() : '1 kg';
      const price = Math.max(0, Math.round(Number(price_xaf) || 0));
      if (price > 0) {
        insertPrice.run(productId, label, price, now, pin ? 'PIN_OK' : 'AJOUT_RAPIDE');
      }
    }
    return productId;
  });

  const productId = tx();
  res.status(201).json({ id: productId, message: 'Produit ajouté à la vente.' });
});

// PATCH /api/products/:id/toggle - Activate/deactivate product
router.patch('/:id/toggle', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const product = db.prepare('SELECT id, active FROM products WHERE id = ?').get(id);
  if (!product) return res.status(404).json({ error: 'Produit introuvable.' });

  const nextActive = product.active ? 0 : 1;
  db.prepare('UPDATE products SET active = ? WHERE id = ?').run(nextActive, id);
  res.json({ id, active: Boolean(nextActive) });
});

// POST /api/products/:id/price - Update or add format price with optional PIN
router.post('/:id/price', (req, res) => {
  const db = getDb();
  const productId = Number(req.params.id);
  const { format_label, price_xaf, pin } = req.body;

  const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Produit introuvable.' });

  if (!format_label || !String(format_label).trim()) {
    return res.status(400).json({ error: 'Le format est requis.' });
  }
  const price = Math.round(Number(price_xaf));
  if (!Number.isFinite(price) || price <= 0) {
    return res.status(400).json({ error: 'Le prix en FCFA doit être supérieur à 0.' });
  }

  const pinEnabled = db.prepare("SELECT value FROM app_settings WHERE key = 'pin_enabled'").get()?.value === '1';
  const storedPin = db.prepare("SELECT value FROM app_settings WHERE key = 'manager_pin'").get()?.value || '1234';

  if (pinEnabled && String(pin || '') !== storedPin) {
    return res.status(403).json({ error: 'Code PIN gérant incorrect.' });
  }

  const now = getLocalTimestamp();
  const label = String(format_label).trim();
  const changedBy = pinEnabled ? 'PIN_VERIFIE' : (pin ? String(pin) : 'SANS_PIN');

  const info = db
    .prepare(
      'INSERT INTO price_history (product_id, format_label, price_xaf, effective_from, changed_by_pin) VALUES (?, ?, ?, ?, ?)'
    )
    .run(productId, label, price, now, changedBy);

  res.status(201).json({
    id: info.lastInsertRowid,
    product_id: productId,
    format_label: label,
    price_xaf: price,
    effective_from: now
  });
});

// GET /api/products/price-history - Full price change log
router.get('/price-history', (req, res) => {
  const db = getDb();
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 50));
  const rows = db
    .prepare(`
      SELECT ph.id, ph.product_id, p.name AS product_name, ph.format_label, ph.price_xaf, ph.effective_from, ph.changed_by_pin
      FROM price_history ph
      JOIN products p ON p.id = ph.product_id
      ORDER BY ph.id DESC
      LIMIT ?
    `)
    .all(limit);
  res.json({ history: rows });
});

// GET /api/products/settings - Shop & PIN settings
router.get('/settings', (req, res) => {
  const db = getDb();
  const pinEnabled = db.prepare("SELECT value FROM app_settings WHERE key = 'pin_enabled'").get()?.value === '1';
  const shopName = db.prepare("SELECT value FROM app_settings WHERE key = 'shop_name'").get()?.value || 'Boucherie Congelée Brazza';
  const shopAddress = db.prepare("SELECT value FROM app_settings WHERE key = 'shop_address'").get()?.value || 'Brazzaville, Congo';
  const shopPhone = db.prepare("SELECT value FROM app_settings WHERE key = 'shop_phone'").get()?.value || '';
  res.json({
    pin_enabled: pinEnabled,
    shop_name: shopName,
    shop_address: shopAddress,
    shop_phone: shopPhone
  });
});

// POST /api/products/settings/shop - Update shop branding (name, address, phone)
router.post('/settings/shop', (req, res) => {
  const db = getDb();
  const { shop_name, shop_address, shop_phone, pin } = req.body;
  const pinEnabled = db.prepare("SELECT value FROM app_settings WHERE key = 'pin_enabled'").get()?.value === '1';
  const storedPin = db.prepare("SELECT value FROM app_settings WHERE key = 'manager_pin'").get()?.value || '1234';

  if (pinEnabled && pin !== undefined && String(pin) !== '' && String(pin) !== storedPin) {
    return res.status(403).json({ error: 'Code PIN gérant incorrect.' });
  }

  const upsert = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  if (shop_name && String(shop_name).trim()) upsert.run('shop_name', String(shop_name).trim());
  if (shop_address !== undefined) upsert.run('shop_address', String(shop_address).trim());
  if (shop_phone !== undefined) upsert.run('shop_phone', String(shop_phone).trim());

  res.json({
    ok: true,
    shop_name: db.prepare("SELECT value FROM app_settings WHERE key = 'shop_name'").get()?.value || '',
    shop_address: db.prepare("SELECT value FROM app_settings WHERE key = 'shop_address'").get()?.value || '',
    shop_phone: db.prepare("SELECT value FROM app_settings WHERE key = 'shop_phone'").get()?.value || ''
  });
});

// POST /api/products/settings/pin - Update PIN or toggle PIN protection
router.post('/settings/pin', (req, res) => {
  const db = getDb();
  const { current_pin, new_pin, pin_enabled } = req.body;
  const currentEnabled = db.prepare("SELECT value FROM app_settings WHERE key = 'pin_enabled'").get()?.value === '1';
  const storedPin = db.prepare("SELECT value FROM app_settings WHERE key = 'manager_pin'").get()?.value || '1234';

  if (currentEnabled && String(current_pin || '') !== storedPin) {
    return res.status(403).json({ error: 'Code PIN actuel incorrect.' });
  }

  const upsert = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  if (typeof pin_enabled === 'boolean') {
    upsert.run('pin_enabled', pin_enabled ? '1' : '0');
  }
  if (new_pin && String(new_pin).trim().length >= 4) {
    upsert.run('manager_pin', String(new_pin).trim());
  }

  res.json({ ok: true, pin_enabled: db.prepare("SELECT value FROM app_settings WHERE key = 'pin_enabled'").get()?.value === '1' });
});

// GET /api/products/catalog - 112 default foods catalog with added status
router.get('/catalog', (req, res) => {
  const db = getDb();
  const existingNames = new Set(
    db.prepare('SELECT LOWER(name) AS lname FROM products').all().map((r) => r.lname)
  );
  const catalog = DEFAULT_CATALOG.map((item, index) => ({
    index,
    ...item,
    already_added: existingNames.has(item.name.toLowerCase())
  }));
  res.json({ catalog, total: catalog.length });
});

// POST /api/products/catalog/add - Auto-add 1 or many items from the default catalog
router.post('/catalog/add', (req, res) => {
  const db = getDb();
  const { names, pin } = req.body;

  if (!Array.isArray(names) || names.length === 0) {
    return res.status(400).json({ error: 'Sélectionnez au moins un aliment du catalogue.' });
  }

  const pinEnabled = db.prepare("SELECT value FROM app_settings WHERE key = 'pin_enabled'").get()?.value === '1';
  const storedPin = db.prepare("SELECT value FROM app_settings WHERE key = 'manager_pin'").get()?.value || '1234';
  if (pinEnabled && String(pin || '') !== storedPin) {
    return res.status(403).json({ error: 'Code PIN gérant incorrect.' });
  }

  const catalogByName = new Map(DEFAULT_CATALOG.map((c) => [c.name.toLowerCase(), c]));
  const existingNames = new Set(
    db.prepare('SELECT LOWER(name) AS lname FROM products').all().map((r) => r.lname)
  );

  const now = getLocalTimestamp();
  const insertProd = db.prepare('INSERT INTO products (name, unit_type, icon_type, active) VALUES (?, ?, ?, 1)');
  const insertPrice = db.prepare(
    'INSERT INTO price_history (product_id, format_label, price_xaf, effective_from, changed_by_pin) VALUES (?, ?, ?, ?, ?)'
  );
  const changedBy = pinEnabled ? 'PIN_VERIFIE' : 'CATALOGUE';

  let addedCount = 0;
  db.transaction(() => {
    for (const rawName of names) {
      const key = String(rawName || '').toLowerCase();
      if (existingNames.has(key)) continue;
      const item = catalogByName.get(key);
      if (!item) continue;

      const info = insertProd.run(item.name, item.unit_type, item.icon_type || null);
      const productId = info.lastInsertRowid;
      for (const [formatLabel, priceXaf] of Object.entries(item.prices)) {
        insertPrice.run(productId, formatLabel, priceXaf, now, changedBy);
      }
      existingNames.add(key);
      addedCount += 1;
    }
  })();

  res.status(201).json({ added: addedCount });
});

module.exports = router;
