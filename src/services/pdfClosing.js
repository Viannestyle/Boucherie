const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');

/**
 * Formats integer XAF amounts with space thousands separator (e.g. 12 500 FCFA).
 */
function formatXaf(amount) {
  const num = Math.round(Number(amount) || 0);
  return `${num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
}

/**
 * Computes deterministic SHA-256 hash of the closing summary payload.
 */
function computeClosingHash(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

function ensureSpace(doc, needed = 70) {
  if (doc.y + needed > 760) {
    doc.addPage();
  }
}

function drawSectionHeader(doc, title) {
  ensureSpace(doc, 55);
  const y = doc.y;
  doc.rect(40, y, 515, 22).fill('#eef2ff');
  doc.fillColor('#1e3a8a').fontSize(10.5).font('Helvetica-Bold').text(title, 48, y + 6);
  doc.y = y + 28;
  doc.fillColor('#0f172a').font('Helvetica');
}

function drawKeyValueRow(doc, label, value, boldVal = false, valColor = '#0f172a') {
  ensureSpace(doc, 22);
  const y = doc.y;
  doc.fontSize(9.5).font('Helvetica').fillColor('#334155').text(label, 48, y, { width: 320 });
  doc.font(boldVal ? 'Helvetica-Bold' : 'Helvetica').fillColor(valColor).text(value, 370, y, { width: 178, align: 'right' });
  doc.y = y + 16;
  doc.moveTo(48, doc.y - 2).lineTo(548, doc.y - 2).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
}

/**
 * Generates an executive daily closing PDF report using PDFKit.
 */
async function generateClosingPdf(data) {
  const {
    shop_info = {},
    closingNumber,
    closingDate,
    createdAt,
    opening_cash_xaf = 0,
    expected_cash_xaf = 0,
    declaredCashXaf = 0,
    varianceXaf = 0,
    expenses_total_xaf = 0,
    credit_cash_collected = 0,
    credit_momo_collected = 0,
    sales_summary = {},
    sales_by_product = [],
    credit_sales = [],
    credit_payments_today = [],
    expenses_today = [],
    stock_entries_today = [],
    closures_today = [],
    price_changes_today = [],
    stock_summary = [],
    low_stock = [],
    outputDir
  } = data;

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const hashPayload = {
    closingNumber,
    closingDate,
    createdAt,
    opening_cash_xaf,
    expected_cash_xaf,
    declaredCashXaf,
    varianceXaf,
    expenses_total_xaf,
    sales_summary,
    productsSold: sales_by_product.length,
    creditCount: credit_sales.length,
    stockEntriesCount: stock_entries_today.length,
    closuresCount: closures_today.length,
    priceChangesCount: price_changes_today.length
  };
  const sha256Hash = computeClosingHash(hashPayload);

  const fileName = `cloture-${closingNumber}-${closingDate}.pdf`;
  const pdfPath = path.join(outputDir, fileName);

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const stream = fs.createWriteStream(pdfPath);
    doc.pipe(stream);

    // Top Banner
    doc.rect(40, 35, 515, 64).fill('#3b4d9b');
    doc.fillColor('#ffffff').fontSize(17).font('Helvetica-Bold')
      .text(shop_info.shop_name || 'Boucherie Congelée Brazza', 54, 46);
    const subShop = [shop_info.shop_address, shop_info.shop_phone ? `Tél: ${shop_info.shop_phone}` : ''].filter(Boolean).join('  •  ');
    doc.fontSize(9.5).font('Helvetica').fillColor('#dbeafe')
      .text(subShop || 'Congo-Brazzaville', 54, 68);

    doc.fontSize(12).font('Helvetica-Bold').fillColor('#ffffff')
      .text(`CLÔTURE #${closingNumber}`, 370, 48, { width: 172, align: 'right' });
    doc.fontSize(9).font('Helvetica').fillColor('#dbeafe')
      .text(`Date : ${closingDate}\nGénéré : ${createdAt}`, 370, 65, { width: 172, align: 'right' });

    doc.y = 112;

    // 1. BILAN FINANCIER & CAISSE
    drawSectionHeader(doc, '1. BILAN FINANCIER & CONTRÔLE DE CAISSE (XAF)');
    drawKeyValueRow(doc, 'Nombre total de tickets émis', `${sales_summary.total_count || 0} tickets`, true);
    drawKeyValueRow(doc, 'Chiffre d\'affaires total du jour', formatXaf(sales_summary.total_xaf), true, '#059669');
    drawKeyValueRow(doc, 'Encaissements Ventes Cash (Espèces)', formatXaf(sales_summary.cash_xaf));
    drawKeyValueRow(doc, 'Encaissements Mobile Money (MoMo)', formatXaf(sales_summary.momo_xaf));
    drawKeyValueRow(doc, 'Ventes à Crédit accordées ce jour', formatXaf(sales_summary.credit_xaf), false, '#be123c');
    drawKeyValueRow(doc, 'Crédits clients encaissés aujourd\'hui (Cash / MoMo)', `${formatXaf(credit_cash_collected)} / ${formatXaf(credit_momo_collected)}`);
    drawKeyValueRow(doc, 'Monnaie mise le matin (Fond de caisse)', formatXaf(opening_cash_xaf));
    drawKeyValueRow(doc, 'Dépenses / Sorties prises dans le tiroir', `- ${formatXaf(expenses_total_xaf)}`, false, '#b45309');
    drawKeyValueRow(doc, 'CASH ATTENDU DANS LE TIROIR', formatXaf(expected_cash_xaf), true, '#1e3a8a');
    drawKeyValueRow(doc, 'Cash compté / déclaré en caisse', formatXaf(declaredCashXaf), true);
    const varColor = varianceXaf === 0 ? '#059669' : varianceXaf > 0 ? '#0284c7' : '#e11d48';
    const varLabel = varianceXaf === 0 ? 'ÉQUILIBRÉ (0 FCFA)' : `${varianceXaf > 0 ? '+' : ''}${formatXaf(varianceXaf)}`;
    drawKeyValueRow(doc, 'ÉCART DE CAISSE (Déclaré - Attendu)', varLabel, true, varColor);
    doc.moveDown(0.7);

    // 2. DÉTAIL DES VENTES PAR ALIMENT ET FORMAT
    drawSectionHeader(doc, `2. DÉTAIL DES VENTES PAR ALIMENT (${sales_by_product.length} produits vendus)`);
    if (sales_by_product.length === 0) {
      doc.fontSize(9.5).fillColor('#64748b').text('Aucune vente enregistrée pour cette journée.', 48);
      doc.moveDown(0.6);
    } else {
      for (const p of sales_by_product) {
        ensureSpace(doc, 24);
        const fmtSummary = p.formats.map((f) => `${f.qty} × ${f.format_label}`).join('  |  ');
        const y = doc.y;
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#0f172a').text(p.product_name, 48, y, { width: 175 });
        doc.font('Helvetica').fillColor('#475569').text(fmtSummary, 226, y, { width: 220 });
        doc.font('Helvetica-Bold').fillColor('#0f172a').text(formatXaf(p.total_xaf), 450, y, { width: 98, align: 'right' });
        doc.y = Math.max(doc.y, y + 15) + 4;
        doc.moveTo(48, doc.y - 2).lineTo(548, doc.y - 2).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
      }
      doc.moveDown(0.6);
    }

    // 3. DÉPENSES DE CAISSE & ENCAISSEMENTS CRÉDITS
    if (expenses_today.length > 0 || credit_payments_today.length > 0 || credit_sales.length > 0) {
      drawSectionHeader(doc, '3. DÉPENSES DE CAISSE & SUIVI DES CRÉDITS');
      if (expenses_today.length > 0) {
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#b45309').text('Sorties de caisse :', 48);
        doc.font('Helvetica').fillColor('#0f172a');
        for (const ex of expenses_today) {
          ensureSpace(doc, 18);
          doc.text(`• ${ex.category}${ex.description ? ` (${ex.description})` : ''} : -${formatXaf(ex.amount_xaf)} [${ex.created_at}]`, 54);
        }
        doc.moveDown(0.3);
      }
      if (credit_payments_today.length > 0) {
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#059669').text('Crédits encaissés ce jour :', 48);
        doc.font('Helvetica').fillColor('#0f172a');
        for (const cp of credit_payments_today) {
          ensureSpace(doc, 18);
          doc.text(`• ${cp.credit_client} (Ticket #${cp.sale_id}) : +${formatXaf(cp.amount_xaf)} en ${cp.payment_mode.toUpperCase()}`, 54);
        }
        doc.moveDown(0.3);
      }
      if (credit_sales.length > 0) {
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#be123c').text('Nouveaux crédits accordés ce jour :', 48);
        doc.font('Helvetica').fillColor('#0f172a');
        for (const cr of credit_sales) {
          ensureSpace(doc, 18);
          doc.text(`• ${cr.credit_client || 'Client'} (Ticket #${cr.id}) : ${formatXaf(cr.total_xaf)} (${cr.created_at})`, 54);
        }
      }
      doc.moveDown(0.6);
    }

    // 4. ÉTAT COMPLET DU STOCK EN CHAMBRE FROIDE
    drawSectionHeader(doc, `4. STOCK RESTANT EN CHAMBRE FROIDE (${low_stock.length} alerte(s) stock bas)`);
    if (stock_summary.length === 0) {
      doc.fontSize(9.5).fillColor('#64748b').text('Aucun produit actif en stock.', 48);
    } else {
      for (const st of stock_summary) {
        ensureSpace(doc, 20);
        const isLow = st.remaining_cartons <= 2 || st.remaining_kg <= 10;
        const y = doc.y;
        doc.fontSize(9).font(isLow ? 'Helvetica-Bold' : 'Helvetica').fillColor(isLow ? '#e11d48' : '#0f172a')
          .text(`${st.name}${isLow ? '  [STOCK BAS]' : ''}`, 48, y, { width: 230 });
        doc.fillColor('#475569').text(`Vendus : ${st.cartons_sold} cart. / ${st.kg_sold} kg`, 282, y, { width: 145 });
        doc.font('Helvetica-Bold').fillColor(isLow ? '#e11d48' : '#0f172a')
          .text(`Reste : ${st.remaining_cartons} cart. (${st.remaining_kg} kg)`, 428, y, { width: 120, align: 'right' });
        doc.y = y + 15;
        doc.moveTo(48, doc.y - 2).lineTo(548, doc.y - 2).strokeColor('#e2e8f0').lineWidth(0.4).stroke();
      }
    }
    doc.moveDown(0.7);

    // 5. MOUVEMENTS DE CARTONS, PERTES & PRIX DU JOUR
    drawSectionHeader(doc, '5. ENTRÉES DE CARTONS, PERTES / DÉGIVRAGE & PRIX');
    doc.fontSize(9).font('Helvetica').fillColor('#0f172a');
    if (stock_entries_today.length === 0 && closures_today.length === 0 && price_changes_today.length === 0) {
      doc.fillColor('#64748b').text('Aucun mouvement de carton, perte ou changement de prix enregistré ce jour.', 48);
    } else {
      for (const e of stock_entries_today) {
        ensureSpace(doc, 18);
        doc.text(`• [ENTRÉE] ${e.product_name} : +${e.cartons_in} cart. (${e.weight_kg_in} kg) — ${e.cold_room}${e.note ? ` [${e.note}]` : ''}`, 48);
      }
      for (const l of closures_today) {
        ensureSpace(doc, 18);
        doc.text(`• [PERTE/FIN] ${l.product_name} : ${l.cartons_finished} cart. finis, perte ${l.loss_kg} kg (${l.reason}) — ${l.closed_at}`, 48);
      }
      for (const p of price_changes_today) {
        ensureSpace(doc, 18);
        doc.text(`• [TARIF] ${p.product_name} (${p.format_label}) -> ${formatXaf(p.price_xaf)} (${p.effective_from})`, 48);
      }
    }

    // SIGNATURES & SHA-256
    ensureSpace(doc, 95);
    doc.moveDown(1.2);
    const sigY = doc.y;
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#0f172a')
      .text('Signature Vendeur / Caissier :', 48, sigY)
      .text('Signature Gérant / Patron :', 330, sigY);
    doc.rect(48, sigY + 16, 200, 38).strokeColor('#cbd5e1').stroke();
    doc.rect(330, sigY + 16, 218, 38).strokeColor('#cbd5e1').stroke();

    doc.y = sigY + 64;
    doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#cbd5e1').stroke();
    doc.moveDown(0.4);
    doc.fontSize(8).font('Helvetica-Bold').fillColor('#334155').text(`EMPREINTE SHA-256 : ${sha256Hash}`, 40);
    doc.font('Helvetica').fillColor('#64748b').text(`Clôture #${closingNumber} — Document généré 100% hors-ligne depuis SQLite.`, 40);

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return { pdfPath, sha256Hash, fileName };
}

module.exports = {
  generateClosingPdf
};
