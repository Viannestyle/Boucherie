const express = require('express');
const path = require('path');
const { getDb } = require('./db/database');

const productsRouter = require('./routes/products');
const stockRouter = require('./routes/stock');
const salesRouter = require('./routes/sales');
const closingRouter = require('./routes/closing');

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize SQLite database on startup
getDb();

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api/products', productsRouter);
app.use('/api/stock', stockRouter);
app.use('/api/sales', salesRouter);
app.use('/api/closing', closingRouter);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', offline: true });
});

app.use((err, req, res, next) => {
  console.error('Erreur Express:', err);
  res.status(500).json({ error: err?.message || 'Erreur interne du serveur.' });
});

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`  Boucherie Congelée POS (100% Offline / SQLite)`);
  console.log(`  Accès local : http://localhost:${PORT}`);
  console.log(`==================================================`);
});
