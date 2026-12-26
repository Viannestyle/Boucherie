/**
 * Adaptateur automatique pour hébergement statique (ex. GitHub Pages).
 * Utilisé UNIQUEMENT lorsqu'aucun serveur Node.js/SQLite n'est présent.
 * En exécution locale (`npm start`), toutes les requêtes passent par Express + SQLite.
 */
(function (root) {
  const STORAGE_KEY = 'boucherie_static_db_v1';

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nowStr() {
    const d = new Date();
    return `${todayStr()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  function seedDb() {
    const now = nowStr();
    const today = todayStr();
    const starters = [
      { id: 1, name: 'Cuisses de poulet', unit_type: 'kg', icon_type: 'cuisse_poulet', cartons: 15, kg: 150, room: 'Chambre Froide 1', prices: [['Carton entier', 13500], ['1 kg', 1500], ['0,5 kg', 800], ['Sachet', 500]] },
      { id: 2, name: 'Ailes de poulet', unit_type: 'kg', icon_type: 'aile_poulet', cartons: 12, kg: 120, room: 'Chambre Froide 1', prices: [['Carton entier', 14500], ['1 kg', 1600], ['0,5 kg', 850], ['Sachet', 500]] },
      { id: 3, name: 'Poisson chinchard', unit_type: 'carton', icon_type: 'poisson_chinchard', cartons: 20, kg: 400, room: 'Chambre Froide 2', prices: [['Carton entier', 22000], ['1 kg', 1300], ['0,5 kg', 700]] },
      { id: 4, name: 'Poisson Ceinture large', unit_type: 'carton', icon_type: 'poisson_ceinture', cartons: 15, kg: 150, room: 'Chambre Froide 2', prices: [['Carton entier', 16500], ['1 kg', 1000], ['0,5 kg', 550]] },
      { id: 5, name: 'Bœuf congelé', unit_type: 'kg', icon_type: 'boeuf_steak', cartons: 8, kg: 120, room: 'Chambre Froide 1', prices: [['Carton entier', 42000], ['1 kg', 3200], ['0,5 kg', 1700]] },
      { id: 6, name: 'Makoso (Pieds de porc)', unit_type: 'kg', icon_type: 'makoso', cartons: 10, kg: 100, room: 'Chambre Froide 1', prices: [['Carton entier', 16000], ['1 kg', 1700], ['0,5 kg', 900]] },
      { id: 7, name: 'Peaux de porc (Couenne)', unit_type: 'kg', icon_type: 'peau_porc', cartons: 10, kg: 100, room: 'Chambre Froide 1', prices: [['Carton entier', 14000], ['1 kg', 1500], ['0,5 kg', 800]] },
      { id: 8, name: 'Carpe rouge', unit_type: 'kg', icon_type: 'carpe_rouge', cartons: 8, kg: 80, room: 'Chambre Froide 2', prices: [['Carton entier', 30000], ['1 kg', 3200], ['0,5 kg', 1650]] }
    ];

    const products = [];
    const price_history = [];
    const stock_entries = [];
    let phId = 1;
    let seId = 1;

    for (const s of starters) {
      products.push({ id: s.id, name: s.name, unit_type: s.unit_type, icon_type: s.icon_type, active: 1 });
      for (const [fmt, price] of s.prices) {
        price_history.push({ id: phId++, product_id: s.id, format_label: fmt, price_xaf: price, effective_from: now, changed_by_pin: 'INIT' });
      }
      stock_entries.push({ id: seId++, product_id: s.id, cartons_in: s.cartons, weight_kg_in: s.kg, purchase_price_xaf: 0, cold_room: s.room, entry_date: today, note: 'Stock initial' });
    }

    return {
      settings: {
        shop_name: 'Boucherie Congelée Brazza',
        shop_address: 'Brazzaville, Congo',
        shop_phone: '',
        manager_pin: '1234',
        pin_enabled: true,
        default_carton_kg: 10
      },
      products,
      price_history,
      stock_entries,
      stock_closures_lots: [],
      sales: [],
      sale_items: [],
      cash_expenses: [],
      credit_payments: [],
      daily_sessions: {},
      daily_closings: []
    };
  }

  function loadDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    const fresh = seedDb();
    saveDb(fresh);
    return fresh;
  }

  function saveDb(db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  function nextId(arr) {
    return arr.reduce((m, r) => Math.max(m, r.id || 0), 0) + 1;
  }

  function formatToDelta(fmt, qty, cartonKg) {
    const f = (fmt || '').toLowerCase();
    const q = Number(qty) || 0;
    if (f.includes('carton')) return { cartons: q, kg: q * cartonKg };
    if (f.includes('0,5') || f.includes('0.5') || f.includes('sachet')) return { cartons: 0, kg: q * 0.5 };
    return { cartons: 0, kg: q };
  }

  function computeStockSummary(db) {
    const cartonKg = db.settings.default_carton_kg || 10;
    return db.products.map((p) => {
      const entries = db.stock_entries.filter((e) => e.product_id === p.id);
      const closures = db.stock_closures_lots.filter((c) => c.product_id === p.id);
      const items = db.sale_items.filter((i) => i.product_id === p.id);

      const cartons_in = entries.reduce((s, e) => s + e.cartons_in, 0);
      const weight_kg_in = entries.reduce((s, e) => s + e.weight_kg_in, 0);
      const cartons_finished = closures.reduce((s, c) => s + c.cartons_finished, 0);
      const loss_kg = closures.reduce((s, c) => s + c.loss_kg, 0);

      let cartons_sold = 0;
      let kg_sold = 0;
      for (const it of items) {
        const d = formatToDelta(it.format_label, it.qty, cartonKg);
        cartons_sold += d.cartons;
        kg_sold += d.kg;
      }

      return {
        product_id: p.id,
        name: p.name,
        unit_type: p.unit_type,
        active: Boolean(p.active),
        cartons_in,
        weight_kg_in,
        cartons_finished,
        loss_kg,
        cartons_sold: Number(cartons_sold.toFixed(2)),
        kg_sold: Number(kg_sold.toFixed(2)),
        remaining_cartons: Number((cartons_in - cartons_finished - cartons_sold).toFixed(2)),
        remaining_kg: Number((weight_kg_in - loss_kg - kg_sold).toFixed(2))
      };
    });
  }

  function getProductsWithPrices(db, includeInactive) {
    const summaryMap = new Map(computeStockSummary(db).map((s) => [s.product_id, s]));
    const latestMap = new Map();
    for (const ph of db.price_history) {
      latestMap.set(`${ph.product_id}::${ph.format_label}`, ph);
    }

    return db.products
      .filter((p) => includeInactive || p.active)
      .map((p) => {
        const prices = Array.from(latestMap.values()).filter((ph) => ph.product_id === p.id);
        return {
          ...p,
          active: Boolean(p.active),
          prices,
          stock: summaryMap.get(p.id) || { remaining_cartons: 0, remaining_kg: 0 }
        };
      });
  }

  async function sha256Hex(str) {
    if (window.crypto?.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return 'offline-hash-' + Date.now().toString(16);
  }

  async function handleStaticApi(url, options = {}) {
    const db = loadDb();
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const [pathname, queryStr] = url.split('?');
    const params = new URLSearchParams(queryStr || '');

    // PRODUCTS
    if (pathname === '/api/products' && method === 'GET') {
      return { products: getProductsWithPrices(db, params.get('all') === '1') };
    }
    if (pathname === '/api/products/catalog' && method === 'GET') {
      const cat = root.DEFAULT_CATALOG_DATA?.DEFAULT_CATALOG || [];
      const existing = new Set(db.products.map((p) => p.name.toLowerCase()));
      return {
        catalog: cat.map((item, index) => ({ index, ...item, already_added: existing.has(item.name.toLowerCase()) })),
        total: cat.length
      };
    }
    if (pathname === '/api/products/price-history' && method === 'GET') {
      const prodMap = new Map(db.products.map((p) => [p.id, p.name]));
      const history = [...db.price_history].reverse().slice(0, 50).map((h) => ({
        ...h,
        product_name: prodMap.get(h.product_id) || 'Produit'
      }));
      return { history };
    }
    if (pathname === '/api/products/settings' && method === 'GET') {
      return {
        pin_enabled: db.settings.pin_enabled,
        shop_name: db.settings.shop_name,
        shop_address: db.settings.shop_address || 'Brazzaville, Congo',
        shop_phone: db.settings.shop_phone || ''
      };
    }
    if (pathname === '/api/products/settings/shop' && method === 'POST') {
      if (body.shop_name && String(body.shop_name).trim()) db.settings.shop_name = String(body.shop_name).trim();
      if (body.shop_address !== undefined) db.settings.shop_address = String(body.shop_address).trim();
      if (body.shop_phone !== undefined) db.settings.shop_phone = String(body.shop_phone).trim();
      saveDb(db);
      return { ok: true, shop_name: db.settings.shop_name, shop_address: db.settings.shop_address, shop_phone: db.settings.shop_phone };
    }
    if (pathname === '/api/products/settings/pin' && method === 'POST') {
      if (db.settings.pin_enabled && String(body.current_pin || '') !== db.settings.manager_pin) {
        throw new Error('Code PIN actuel incorrect.');
      }
      if (typeof body.pin_enabled === 'boolean') db.settings.pin_enabled = body.pin_enabled;
      saveDb(db);
      return { ok: true, pin_enabled: db.settings.pin_enabled };
    }
    if (pathname === '/api/products' && method === 'POST') {
      if (!body.name || !String(body.name).trim()) throw new Error('Le nom du produit est requis.');
      const id = nextId(db.products);
      const prod = { id, name: String(body.name).trim(), unit_type: body.unit_type || 'kg', icon_type: body.icon_type || null, active: 1 };
      db.products.push(prod);
      const now = nowStr();
      if (body.prices && typeof body.prices === 'object') {
        for (const [fmt, val] of Object.entries(body.prices)) {
          const pv = Math.round(Number(val) || 0);
          if (pv > 0) db.price_history.push({ id: nextId(db.price_history), product_id: id, format_label: fmt, price_xaf: pv, effective_from: now, changed_by_pin: 'AJOUT_RAPIDE' });
        }
      }
      saveDb(db);
      return { id, message: 'Produit ajouté à la vente.' };
    }
    const toggleMatch = pathname.match(/^\/api\/products\/(\d+)\/toggle$/);
    if (toggleMatch && method === 'PATCH') {
      const p = db.products.find((x) => x.id === Number(toggleMatch[1]));
      if (!p) throw new Error('Produit introuvable.');
      p.active = p.active ? 0 : 1;
      saveDb(db);
      return { id: p.id, active: Boolean(p.active) };
    }
    const priceMatch = pathname.match(/^\/api\/products\/(\d+)\/price$/);
    if (priceMatch && method === 'POST') {
      const pid = Number(priceMatch[1]);
      if (db.settings.pin_enabled && String(body.pin || '') !== db.settings.manager_pin) {
        throw new Error('Code PIN gérant incorrect.');
      }
      const row = {
        id: nextId(db.price_history),
        product_id: pid,
        format_label: String(body.format_label || '1 kg'),
        price_xaf: Math.round(Number(body.price_xaf) || 0),
        effective_from: nowStr(),
        changed_by_pin: db.settings.pin_enabled ? 'PIN_VERIFIE' : 'SANS_PIN'
      };
      db.price_history.push(row);
      saveDb(db);
      return row;
    }

    // STOCK
    if (pathname === '/api/stock' && method === 'GET') {
      const prodMap = new Map(db.products.map((p) => [p.id, p.name]));
      return {
        summary: computeStockSummary(db),
        recent_entries: [...db.stock_entries].reverse().slice(0, 30).map((e) => ({ ...e, product_name: prodMap.get(e.product_id) || '' })),
        recent_closures: [...db.stock_closures_lots].reverse().slice(0, 30).map((c) => ({ ...c, product_name: prodMap.get(c.product_id) || '' }))
      };
    }
    if (pathname === '/api/stock/entries' && method === 'POST') {
      const cartons = Math.max(0, Math.round(Number(body.cartons_in) || 0));
      const weight = body.weight_kg_in && Number(body.weight_kg_in) > 0 ? Number(body.weight_kg_in) : cartons * (db.settings.default_carton_kg || 10);
      const entry = {
        id: nextId(db.stock_entries),
        product_id: Number(body.product_id),
        cartons_in: cartons,
        weight_kg_in: weight,
        purchase_price_xaf: Math.round(Number(body.purchase_price_xaf) || 0),
        cold_room: body.cold_room || 'Chambre Froide 1',
        entry_date: todayStr(),
        note: body.note || null
      };
      db.stock_entries.push(entry);
      saveDb(db);
      return entry;
    }
    if (pathname === '/api/stock/closures' && method === 'POST') {
      const row = {
        id: nextId(db.stock_closures_lots),
        product_id: Number(body.product_id),
        cartons_finished: Math.max(0, Math.round(Number(body.cartons_finished) || 0)),
        loss_kg: Math.max(0, Number(body.loss_kg) || 0),
        reason: body.reason || 'autre',
        closed_at: nowStr()
      };
      db.stock_closures_lots.push(row);
      saveDb(db);
      return row;
    }

    // SALES
    if (pathname === '/api/sales' && method === 'GET') {
      const dateStr = params.get('date') || todayStr();
      const prodMap = new Map(db.products.map((p) => [p.id, p.name]));
      const sales = db.sales.filter((s) => s.sale_date === dateStr).reverse().map((s) => ({
        ...s,
        items: db.sale_items.filter((it) => it.sale_id === s.id).map((it) => ({ ...it, product_name: prodMap.get(it.product_id) || '' }))
      }));
      return { date: dateStr, sales };
    }
    if (pathname === '/api/sales' && method === 'POST') {
      const items = body.items || [];
      if (!items.length) throw new Error('Le ticket est vide.');
      const total_xaf = items.reduce((s, it) => s + Math.round(Number(it.qty) * Number(it.unit_price_xaf)), 0);
      let cash_xaf = 0;
      let momo_xaf = 0;
      let amount_received_xaf = 0;
      let change_due_xaf = 0;
      let credit_client = null;

      if (body.payment_mode === 'cash') {
        amount_received_xaf = Math.round(Number(body.amount_received_xaf) || total_xaf);
        if (amount_received_xaf < total_xaf) throw new Error('Montant reçu insuffisant.');
        cash_xaf = total_xaf;
        change_due_xaf = amount_received_xaf - total_xaf;
      } else if (body.payment_mode === 'momo') {
        momo_xaf = total_xaf;
        amount_received_xaf = total_xaf;
      } else if (body.payment_mode === 'mixed') {
        const cIn = Math.max(0, Math.round(Number(body.cash_xaf) || 0));
        momo_xaf = Math.max(0, Math.round(Number(body.momo_xaf) || 0));
        if (cIn + momo_xaf < total_xaf) throw new Error('Total Cash + MoMo insuffisant.');
        amount_received_xaf = cIn + momo_xaf;
        change_due_xaf = amount_received_xaf - total_xaf;
        cash_xaf = Math.max(0, total_xaf - momo_xaf);
      } else if (body.payment_mode === 'credit') {
        credit_client = (body.credit_client || '').trim();
        if (!credit_client) throw new Error('Le nom du client est obligatoire pour un crédit.');
      }

      const saleId = nextId(db.sales);
      const sale = {
        id: saleId,
        sale_date: todayStr(),
        total_xaf,
        amount_received_xaf,
        change_due_xaf,
        payment_mode: body.payment_mode,
        cash_xaf,
        momo_xaf,
        credit_client,
        created_at: nowStr()
      };
      db.sales.push(sale);
      for (const it of items) {
        db.sale_items.push({
          id: nextId(db.sale_items),
          sale_id: saleId,
          product_id: Number(it.product_id),
          format_label: it.format_label || '1 kg',
          qty: Number(it.qty),
          unit_price_xaf: Math.round(Number(it.unit_price_xaf)),
          line_total_xaf: Math.round(Number(it.qty) * Number(it.unit_price_xaf))
        });
      }
      saveDb(db);
      return sale;
    }

    // CLOSING
    if (pathname === '/api/closing/dashboard' && method === 'GET') {
      const dateStr = params.get('date') || todayStr();
      db.cash_expenses = db.cash_expenses || [];
      db.credit_payments = db.credit_payments || [];
      const daySales = db.sales.filter((s) => s.sale_date === dateStr);
      const daySaleIds = new Set(daySales.map((s) => s.id));
      const prodMap = new Map(db.products.map((p) => [p.id, p.name]));

      const sales_summary = {
        total_count: daySales.length,
        total_xaf: daySales.reduce((s, x) => s + x.total_xaf, 0),
        cash_xaf: daySales.reduce((s, x) => s + x.cash_xaf, 0),
        momo_xaf: daySales.reduce((s, x) => s + x.momo_xaf, 0),
        credit_xaf: daySales.filter((x) => x.payment_mode === 'credit').reduce((s, x) => s + x.total_xaf, 0)
      };

      const groupMap = new Map();
      for (const it of db.sale_items) {
        if (!daySaleIds.has(it.sale_id)) continue;
        if (!groupMap.has(it.product_id)) {
          groupMap.set(it.product_id, { product_id: it.product_id, product_name: prodMap.get(it.product_id) || 'Produit', formatsMap: new Map(), total_xaf: 0 });
        }
        const g = groupMap.get(it.product_id);
        const cur = g.formatsMap.get(it.format_label) || { format_label: it.format_label, qty: 0, total_xaf: 0 };
        cur.qty += it.qty;
        cur.total_xaf += it.line_total_xaf;
        g.formatsMap.set(it.format_label, cur);
        g.total_xaf += it.line_total_xaf;
      }
      const sales_by_product = Array.from(groupMap.values())
        .map((g) => ({ product_id: g.product_id, product_name: g.product_name, formats: Array.from(g.formatsMap.values()), total_xaf: g.total_xaf }))
        .sort((a, b) => b.total_xaf - a.total_xaf);

      const open_credits = db.sales
        .filter((s) => s.payment_mode === 'credit')
        .map((s) => {
          const paid_xaf = db.credit_payments.filter((cp) => cp.sale_id === s.id).reduce((sum, cp) => sum + cp.amount_xaf, 0);
          return { ...s, paid_xaf, remaining_xaf: Math.max(0, s.total_xaf - paid_xaf) };
        })
        .filter((c) => c.remaining_xaf > 0)
        .reverse();

      const credit_payments_today = db.credit_payments
        .filter((cp) => cp.payment_date === dateStr)
        .map((cp) => {
          const sale = db.sales.find((s) => s.id === cp.sale_id);
          return { ...cp, credit_client: sale ? sale.credit_client : 'Client' };
        })
        .reverse();

      const credit_cash_collected = credit_payments_today.filter((p) => p.payment_mode === 'cash').reduce((s, p) => s + p.amount_xaf, 0);
      const credit_momo_collected = credit_payments_today.filter((p) => p.payment_mode === 'momo').reduce((s, p) => s + p.amount_xaf, 0);

      const expenses_today = db.cash_expenses.filter((e) => e.expense_date === dateStr).reverse();
      const expenses_total_xaf = expenses_today.reduce((s, e) => s + e.amount_xaf, 0);

      const stock_summary = computeStockSummary(db).filter((s) => s.active);
      const low_stock = stock_summary.filter((s) => s.remaining_cartons <= 2 || s.remaining_kg <= 10);

      const opening_cash_xaf = db.daily_sessions[dateStr] || 0;
      return {
        date: dateStr,
        shop_info: {
          shop_name: db.settings.shop_name,
          shop_address: db.settings.shop_address || 'Brazzaville, Congo',
          shop_phone: db.settings.shop_phone || ''
        },
        opening_cash_xaf,
        expected_cash_xaf: opening_cash_xaf + sales_summary.cash_xaf + credit_cash_collected - expenses_total_xaf,
        expenses_total_xaf,
        credit_cash_collected,
        credit_momo_collected,
        sales_summary,
        sales_by_product,
        credit_sales: daySales.filter((x) => x.payment_mode === 'credit').reverse(),
        open_credits,
        credit_payments_today,
        expenses_today,
        stock_entries_today: db.stock_entries.filter((e) => e.entry_date === dateStr).map((e) => ({ ...e, product_name: prodMap.get(e.product_id) || '' })),
        closures_today: db.stock_closures_lots.filter((c) => (c.closed_at || '').startsWith(dateStr)).map((c) => ({ ...c, product_name: prodMap.get(c.product_id) || '' })),
        stock_summary,
        low_stock,
        closings: [...db.daily_closings].reverse().slice(0, 30)
      };
    }
    if (pathname === '/api/closing/opening-cash' && method === 'POST') {
      const dateStr = todayStr();
      db.daily_sessions[dateStr] = Math.max(0, Math.round(Number(body.opening_cash_xaf) || 0));
      saveDb(db);
      return { date: dateStr, opening_cash_xaf: db.daily_sessions[dateStr] };
    }
    if (pathname === '/api/closing/expenses' && method === 'POST') {
      db.cash_expenses = db.cash_expenses || [];
      const amount = Math.round(Number(body.amount_xaf) || 0);
      if (amount <= 0) throw new Error('Montant de dépense invalide.');
      const row = { id: nextId(db.cash_expenses), expense_date: todayStr(), category: body.category || 'Autre dépense', description: body.description || '', amount_xaf: amount, created_at: nowStr() };
      db.cash_expenses.push(row);
      saveDb(db);
      return row;
    }
    const delExpMatch = pathname.match(/^\/api\/closing\/expenses\/(\d+)$/);
    if (delExpMatch && method === 'DELETE') {
      db.cash_expenses = (db.cash_expenses || []).filter((e) => e.id !== Number(delExpMatch[1]));
      saveDb(db);
      return { ok: true };
    }
    const payCredMatch = pathname.match(/^\/api\/closing\/credits\/(\d+)\/pay$/);
    if (payCredMatch && method === 'POST') {
      db.credit_payments = db.credit_payments || [];
      const saleId = Number(payCredMatch[1]);
      const sale = db.sales.find((s) => s.id === saleId && s.payment_mode === 'credit');
      if (!sale) throw new Error('Crédit introuvable.');
      const paid = db.credit_payments.filter((cp) => cp.sale_id === saleId).reduce((s, cp) => s + cp.amount_xaf, 0);
      const rem = Math.max(0, sale.total_xaf - paid);
      const amt = Math.min(rem, Math.round(Number(body.amount_xaf) || rem));
      if (amt <= 0) throw new Error('Montant invalide.');
      const row = { id: nextId(db.credit_payments), sale_id: saleId, payment_date: todayStr(), amount_xaf: amt, payment_mode: body.payment_mode === 'momo' ? 'momo' : 'cash', created_at: nowStr() };
      db.credit_payments.push(row);
      saveDb(db);
      return row;
    }
    if (pathname === '/api/closing/generate' && method === 'POST') {
      const dateStr = todayStr();
      if (body.opening_cash_xaf !== undefined && body.opening_cash_xaf !== '') {
        db.daily_sessions[dateStr] = Math.max(0, Math.round(Number(body.opening_cash_xaf) || 0));
      }
      const dash = await handleStaticApi('/api/closing/dashboard', { method: 'GET' });
      const declared = Math.max(0, Math.round(Number(body.declared_cash_xaf) || 0));
      const num = db.daily_closings.reduce((m, c) => Math.max(m, c.closing_number), 0) + 1;
      const hash = await sha256Hex(JSON.stringify({ num, dateStr, declared, expected: dash.expected_cash_xaf }));
      const row = {
        id: nextId(db.daily_closings),
        closing_number: num,
        closing_date: dateStr,
        opening_cash_xaf: dash.opening_cash_xaf,
        expected_cash_xaf: dash.expected_cash_xaf,
        declared_cash_xaf: declared,
        variance_xaf: declared - dash.expected_cash_xaf,
        sha256_hash: hash,
        created_at: nowStr()
      };
      db.daily_closings.push(row);
      saveDb(db);
      const prodRows = dash.sales_by_product.map((p) => `<tr><td><strong>${p.product_name}</strong></td><td>${p.formats.map((f) => `${f.qty} × ${f.format_label}`).join(', ')}</td><td style="text-align:right">${p.total_xaf} FCFA</td></tr>`).join('') || '<tr><td colspan="3">Aucune vente</td></tr>';
      const stockRows = dash.stock_summary.map((s) => `<tr><td>${s.name}${s.remaining_cartons <= 2 ? ' <strong>[BAS]</strong>' : ''}</td><td>${s.cartons_sold} cart. / ${s.kg_sold} kg</td><td style="text-align:right">${s.remaining_cartons} cart. (${s.remaining_kg} kg)</td></tr>`).join('');
      const expRows = dash.expenses_today.map((e) => `<li>${e.category}${e.description ? ` (${e.description})` : ''} : -${e.amount_xaf} FCFA</li>`).join('') || '<li>Aucune dépense</li>';
      const htmlReport = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Rapport Clôture #${num}</title><style>body{font-family:sans-serif;padding:24px;max-width:780px;margin:auto;color:#0f172a}h1{margin:0;color:#1e3a8a}h2{font-size:14px;background:#eef2ff;padding:6px 10px;color:#1e3a8a;margin:16px 0 8px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}.sigs{display:flex;justify-content:space-between;margin-top:28px}.sig-box{width:44%;border-top:1px solid #334155;padding-top:6px;font-size:12px}code{word-break:break-all;font-size:11px}</style></head><body><h1>${dash.shop_info.shop_name} — CLÔTURE #${num}</h1><p>${dash.shop_info.shop_address} | Date : ${dateStr} | Généré : ${row.created_at}</p><h2>1. BILAN CAISSE (XAF)</h2><table><tr><th>Chiffre d'affaires (${dash.sales_summary.total_count} tickets)</th><td><strong>${dash.sales_summary.total_xaf} FCFA</strong></td></tr><tr><th>Ventes Cash / MoMo / Crédit</th><td>${dash.sales_summary.cash_xaf} / ${dash.sales_summary.momo_xaf} / ${dash.sales_summary.credit_xaf} FCFA</td></tr><tr><th>Monnaie mise le matin</th><td>${row.opening_cash_xaf} FCFA</td></tr><tr><th>Crédits encaissés (Cash) / Dépenses</th><td>+${dash.credit_cash_collected} / -${dash.expenses_total_xaf} FCFA</td></tr><tr><th>Cash attendu / compté / Écart</th><td><strong>${row.expected_cash_xaf}</strong> / ${row.declared_cash_xaf} / <strong>${row.variance_xaf} FCFA</strong></td></tr></table><h2>2. DÉTAIL DES VENTES PAR ALIMENT</h2><table><thead><tr><th>Produit</th><th>Détail formats</th><th style="text-align:right">Total</th></tr></thead><tbody>${prodRows}</tbody></table><h2>3. DÉPENSES DE CAISSE</h2><ul>${expRows}</ul><h2>4. STOCK RESTANT EN CHAMBRE FROIDE</h2><table><thead><tr><th>Produit</th><th>Vendu</th><th style="text-align:right">Stock restant</th></tr></thead><tbody>${stockRows}</tbody></table><div class="sigs"><div class="sig-box">Signature Vendeur / Caissier</div><div class="sig-box">Signature Gérant / Patron</div></div><p><strong>SHA-256 :</strong> <code>${hash}</code></p><script>window.print();</script></body></html>`;
      const blobUrl = URL.createObjectURL(new Blob([htmlReport], { type: 'text/html' }));
      return { ...row, closing_number: num, download_url: blobUrl };
    }

    throw new Error('Route non supportée en mode navigateur.');
  }

  root.StaticApiAdapter = { handleStaticApi };
})(typeof window !== 'undefined' ? window : this);
