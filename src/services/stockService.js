const { getDb } = require('../db/database');

/**
 * Converts a sale format_label and quantity into kg and carton equivalents.
 */
function formatToStockDelta(formatLabel, qty, defaultCartonKg = 10) {
  const f = (formatLabel || '').toLowerCase().trim();
  const q = Number(qty) || 0;
  if (f.includes('carton')) {
    return { cartons: q, kg: q * defaultCartonKg };
  }
  if (f.includes('0,5') || f.includes('0.5') || f.includes('demi')) {
    return { cartons: 0, kg: q * 0.5 };
  }
  if (f.includes('sachet')) {
    return { cartons: 0, kg: q * 0.5 };
  }
  // Default '1 kg' or kg
  return { cartons: 0, kg: q * 1 };
}

/**
 * Computes current stock summary for all products directly from SQLite tables.
 */
function getStockSummary() {
  const db = getDb();
  const settingRow = db.prepare("SELECT value FROM app_settings WHERE key = 'default_carton_kg'").get();
  const defaultCartonKg = settingRow ? Number(settingRow.value) || 10 : 10;

  const products = db.prepare('SELECT id, name, unit_type, active FROM products ORDER BY id ASC').all();

  const entriesAgg = db.prepare(`
    SELECT product_id,
           COALESCE(SUM(cartons_in), 0) AS cartons_in,
           COALESCE(SUM(weight_kg_in), 0) AS weight_kg_in
    FROM stock_entries
    GROUP BY product_id
  `).all();

  const closuresAgg = db.prepare(`
    SELECT product_id,
           COALESCE(SUM(cartons_finished), 0) AS cartons_finished,
           COALESCE(SUM(loss_kg), 0) AS loss_kg
    FROM stock_closures_lots
    GROUP BY product_id
  `).all();

  const salesItems = db.prepare(`
    SELECT product_id, format_label, COALESCE(SUM(qty), 0) AS total_qty
    FROM sale_items
    GROUP BY product_id, format_label
  `).all();

  const entriesMap = new Map(entriesAgg.map((r) => [r.product_id, r]));
  const closuresMap = new Map(closuresAgg.map((r) => [r.product_id, r]));
  const soldMap = new Map();

  for (const item of salesItems) {
    const delta = formatToStockDelta(item.format_label, item.total_qty, defaultCartonKg);
    const cur = soldMap.get(item.product_id) || { cartons: 0, kg: 0 };
    cur.cartons += delta.cartons;
    cur.kg += delta.kg;
    soldMap.set(item.product_id, cur);
  }

  return products.map((p) => {
    const ent = entriesMap.get(p.id) || { cartons_in: 0, weight_kg_in: 0 };
    const clo = closuresMap.get(p.id) || { cartons_finished: 0, loss_kg: 0 };
    const sold = soldMap.get(p.id) || { cartons: 0, kg: 0 };

    const remainingCartons = Number((ent.cartons_in - clo.cartons_finished - sold.cartons).toFixed(2));
    const remainingKg = Number((ent.weight_kg_in - clo.loss_kg - sold.kg).toFixed(2));

    return {
      product_id: p.id,
      name: p.name,
      unit_type: p.unit_type,
      active: Boolean(p.active),
      cartons_in: ent.cartons_in,
      weight_kg_in: ent.weight_kg_in,
      cartons_finished: clo.cartons_finished,
      loss_kg: clo.loss_kg,
      cartons_sold: Number(sold.cartons.toFixed(2)),
      kg_sold: Number(sold.kg.toFixed(2)),
      remaining_cartons: remainingCartons,
      remaining_kg: remainingKg
    };
  });
}

module.exports = {
  formatToStockDelta,
  getStockSummary
};
