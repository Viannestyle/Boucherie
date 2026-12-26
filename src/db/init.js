const { getDb, DB_PATH } = require('./database');

const db = getDb();
const productCount = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
console.log(`[SQLite] Base initialisée avec succès : ${DB_PATH}`);
console.log(`[SQLite] Produits actifs enregistrés : ${productCount}`);
