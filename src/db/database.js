const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = path.resolve(__dirname, '..', '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'boucherie.db');
const CLOSINGS_DIR = path.join(DATA_DIR, 'closings');

let dbInstance = null;

/**
 * Returns today's date in YYYY-MM-DD local time.
 */
function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns current local ISO-like timestamp YYYY-MM-DD HH:MM:SS.
 */
function getLocalTimestamp(date = new Date()) {
  const datePart = getLocalDateString(date);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${datePart} ${hh}:${mm}:${ss}`;
}

/**
 * Initializes directories, opens SQLite connection, creates tables, and seeds initial data if empty.
 */
function getDb() {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CLOSINGS_DIR)) {
    fs.mkdirSync(CLOSINGS_DIR, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      unit_type TEXT NOT NULL CHECK(unit_type IN ('carton', 'kg', 'half_kg', 'sachet')),
      icon_type TEXT,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      format_label TEXT NOT NULL,
      price_xaf INTEGER NOT NULL,
      effective_from TEXT NOT NULL,
      changed_by_pin TEXT,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stock_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      cartons_in INTEGER NOT NULL DEFAULT 0,
      weight_kg_in REAL NOT NULL DEFAULT 0,
      purchase_price_xaf INTEGER NOT NULL DEFAULT 0,
      cold_room TEXT NOT NULL DEFAULT 'Chambre Froide 1',
      entry_date TEXT NOT NULL,
      note TEXT,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stock_closures_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      cartons_finished INTEGER NOT NULL DEFAULT 0,
      loss_kg REAL NOT NULL DEFAULT 0,
      reason TEXT NOT NULL CHECK(reason IN ('degivrage', 'givre', 'autre')),
      closed_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_date TEXT NOT NULL,
      total_xaf INTEGER NOT NULL,
      amount_received_xaf INTEGER NOT NULL DEFAULT 0,
      change_due_xaf INTEGER NOT NULL DEFAULT 0,
      payment_mode TEXT NOT NULL CHECK(payment_mode IN ('cash', 'momo', 'mixed', 'credit')),
      cash_xaf INTEGER NOT NULL DEFAULT 0,
      momo_xaf INTEGER NOT NULL DEFAULT 0,
      credit_client TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      format_label TEXT NOT NULL,
      qty REAL NOT NULL,
      unit_price_xaf INTEGER NOT NULL,
      line_total_xaf INTEGER NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS daily_closings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      closing_number INTEGER NOT NULL UNIQUE,
      closing_date TEXT NOT NULL,
      opening_cash_xaf INTEGER NOT NULL DEFAULT 0,
      expected_cash_xaf INTEGER NOT NULL DEFAULT 0,
      declared_cash_xaf INTEGER NOT NULL DEFAULT 0,
      variance_xaf INTEGER NOT NULL DEFAULT 0,
      pdf_path TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_sessions (
      session_date TEXT PRIMARY KEY,
      opening_cash_xaf INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cash_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      amount_xaf INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS credit_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      payment_date TEXT NOT NULL,
      amount_xaf INTEGER NOT NULL,
      payment_mode TEXT NOT NULL CHECK(payment_mode IN ('cash', 'momo')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_price_history_prod ON price_history(product_id, format_label, id);
    CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
    CREATE INDEX IF NOT EXISTS idx_stock_entries_prod ON stock_entries(product_id, entry_date);
    CREATE INDEX IF NOT EXISTS idx_stock_closures_prod ON stock_closures_lots(product_id, closed_at);
    CREATE INDEX IF NOT EXISTS idx_cash_expenses_date ON cash_expenses(expense_date);
    CREATE INDEX IF NOT EXISTS idx_credit_payments_date ON credit_payments(payment_date);
  `);

  // Ensure icon_type column exists on existing databases
  const prodCols = db.prepare('PRAGMA table_info(products)').all();
  if (!prodCols.some((c) => c.name === 'icon_type')) {
    db.exec('ALTER TABLE products ADD COLUMN icon_type TEXT');
  }

  seedInitialData(db);
  dbInstance = db;
  return db;
}

/**
 * Seeds default settings, products, prices, and initial stock if database is fresh.
 */
function seedInitialData(db) {
  const settingsCount = db.prepare('SELECT COUNT(*) AS cnt FROM app_settings').get().cnt;
  if (settingsCount === 0) {
    const insertSetting = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
    insertSetting.run('shop_name', 'Boucherie Congelée Brazza');
    insertSetting.run('shop_address', 'Brazzaville, Congo');
    insertSetting.run('shop_phone', '');
    insertSetting.run('manager_pin', '1234');
    insertSetting.run('pin_enabled', '1');
    insertSetting.run('default_carton_kg', '10');
  } else {
    const insertSetting = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
    insertSetting.run('shop_address', 'Brazzaville, Congo');
    insertSetting.run('shop_phone', '');
  }

  const productCount = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
  if (productCount > 0) return;

  const now = getLocalTimestamp();
  const today = getLocalDateString();

  const initialProducts = [
    {
      name: 'Cuisses de poulet',
      unit_type: 'kg',
      cartons: 15,
      kg: 150,
      cold_room: 'Chambre Froide 1',
      prices: [
        { format_label: 'Carton entier', price_xaf: 13500 },
        { format_label: '1 kg', price_xaf: 1500 },
        { format_label: '0,5 kg', price_xaf: 800 },
        { format_label: 'Sachet', price_xaf: 500 }
      ]
    },
    {
      name: 'Ailes de poulet',
      unit_type: 'kg',
      cartons: 12,
      kg: 120,
      cold_room: 'Chambre Froide 1',
      prices: [
        { format_label: 'Carton entier', price_xaf: 14500 },
        { format_label: '1 kg', price_xaf: 1600 },
        { format_label: '0,5 kg', price_xaf: 850 },
        { format_label: 'Sachet', price_xaf: 500 }
      ]
    },
    {
      name: 'Poisson chinchard',
      unit_type: 'carton',
      cartons: 20,
      kg: 400,
      cold_room: 'Chambre Froide 2',
      prices: [
        { format_label: 'Carton entier', price_xaf: 22000 },
        { format_label: '1 kg', price_xaf: 1300 },
        { format_label: '0,5 kg', price_xaf: 700 }
      ]
    },
    {
      name: 'Maquereau',
      unit_type: 'kg',
      cartons: 10,
      kg: 200,
      cold_room: 'Chambre Froide 2',
      prices: [
        { format_label: 'Carton entier', price_xaf: 24000 },
        { format_label: '1 kg', price_xaf: 1500 },
        { format_label: '0,5 kg', price_xaf: 800 }
      ]
    },
    {
      name: 'Bœuf congelé',
      unit_type: 'kg',
      cartons: 8,
      kg: 120,
      cold_room: 'Chambre Froide 1',
      prices: [
        { format_label: 'Carton entier', price_xaf: 42000 },
        { format_label: '1 kg', price_xaf: 3200 },
        { format_label: '0,5 kg', price_xaf: 1700 }
      ]
    },
    {
      name: 'Gésiers de poulet',
      unit_type: 'half_kg',
      cartons: 10,
      kg: 100,
      cold_room: 'Congélateur Comptoir',
      prices: [
        { format_label: 'Carton entier', price_xaf: 16000 },
        { format_label: '1 kg', price_xaf: 1800 },
        { format_label: '0,5 kg', price_xaf: 950 },
        { format_label: 'Sachet', price_xaf: 500 }
      ]
    },
    {
      name: 'Croupions de dinde',
      unit_type: 'kg',
      cartons: 10,
      kg: 100,
      cold_room: 'Chambre Froide 1',
      prices: [
        { format_label: 'Carton entier', price_xaf: 15000 },
        { format_label: '1 kg', price_xaf: 1700 },
        { format_label: '0,5 kg', price_xaf: 900 }
      ]
    },
    {
      name: 'Saucisses congelées',
      unit_type: 'sachet',
      cartons: 6,
      kg: 60,
      cold_room: 'Congélateur Comptoir',
      prices: [
        { format_label: 'Sachet', price_xaf: 1000 },
        { format_label: '1 kg', price_xaf: 2500 },
        { format_label: 'Carton entier', price_xaf: 22000 }
      ]
    }
  ];

  const insertProd = db.prepare('INSERT INTO products (name, unit_type, active) VALUES (?, ?, 1)');
  const insertPrice = db.prepare(
    'INSERT INTO price_history (product_id, format_label, price_xaf, effective_from, changed_by_pin) VALUES (?, ?, ?, ?, ?)'
  );
  const insertStock = db.prepare(
    'INSERT INTO stock_entries (product_id, cartons_in, weight_kg_in, purchase_price_xaf, cold_room, entry_date, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );

  const tx = db.transaction(() => {
    for (const p of initialProducts) {
      const res = insertProd.run(p.name, p.unit_type);
      const productId = res.lastInsertRowid;
      for (const pr of p.prices) {
        insertPrice.run(productId, pr.format_label, pr.price_xaf, now, 'INIT');
      }
      insertStock.run(productId, p.cartons, p.kg, 0, p.cold_room, today, 'Stock initial');
    }
  });
  tx();
}

module.exports = {
  getDb,
  getLocalDateString,
  getLocalTimestamp,
  DATA_DIR,
  DB_PATH,
  CLOSINGS_DIR
};
