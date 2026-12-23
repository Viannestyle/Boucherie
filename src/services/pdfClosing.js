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
  const canonical = JSON.stringify(payload);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Generates a daily closing PDF report using PDFKit and returns { pdfPath, sha256Hash }.
 */
async function generateClosingPdf(data) {
  const {
    shopName,
    closingNumber,
    closingDate,
    createdAt,
    openingCashXaf,
    expectedCashXaf,
    declaredCashXaf,
    varianceXaf,
    salesSummary,
    creditSales,
    stockEntriesToday,
    closuresToday,
    priceChangesToday,
    outputDir
  } = data;

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const hashPayload = {
    closingNumber,
    closingDate,
    createdAt,
    openingCashXaf,
    expectedCashXaf,
    declaredCashXaf,
    varianceXaf,
    salesSummary,
    creditCount: creditSales.length,
    stockEntriesCount: stockEntriesToday.length,
    closuresCount: closuresToday.length,
    priceChangesCount: priceChangesToday.length
  };
  const sha256Hash = computeClosingHash(hashPayload);

  const fileName = `cloture-${closingNumber}-${closingDate}.pdf`;
  const pdfPath = path.join(outputDir, fileName);

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const stream = fs.createWriteStream(pdfPath);
    doc.pipe(stream);

    // Header
    doc.fontSize(18).font('Helvetica-Bold').text(shopName || 'Boucherie Congelée', { align: 'left' });
    doc.fontSize(12).font('Helvetica-Bold').fillColor('#1e293b')
      .text(`RAPPORT DE CLÔTURE JOURNALIÈRE #${closingNumber}`, { align: 'left' });
    doc.fontSize(10).font('Helvetica').fillColor('#475569')
      .text(`Date de clôture : ${closingDate}   |   Généré le : ${createdAt}`);
    doc.moveDown(0.6);
    doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#cbd5e1').stroke();
    doc.moveDown(0.8);

    // Section 1: Résumé des ventes & paiements
    doc.fillColor('#0f172a').fontSize(12).font('Helvetica-Bold').text('1. RÉSUMÉ DES VENTES DU JOUR');
    doc.moveDown(0.3);
    doc.fontSize(10).font('Helvetica');
    const linesSales = [
      ['Nombre de tickets', `${salesSummary.total_count}`],
      ['Chiffre d\'affaires total', formatXaf(salesSummary.total_xaf)],
      ['Encaissements Cash (Espèces)', formatXaf(salesSummary.cash_xaf)],
      ['Encaissements Mobile Money (MoMo)', formatXaf(salesSummary.momo_xaf)],
      ['Ventes à Crédit', formatXaf(salesSummary.credit_xaf)]
    ];
    for (const [label, val] of linesSales) {
      doc.text(`• ${label} : `, { continued: true }).font('Helvetica-Bold').text(val).font('Helvetica');
    }
    doc.moveDown(0.7);

    // Section 2: Caisse & Écart
    doc.fontSize(12).font('Helvetica-Bold').text('2. CONTRÔLE DE CAISSE (ESPÈCES XAF)');
    doc.moveDown(0.3);
    doc.fontSize(10).font('Helvetica');
    const linesCash = [
      ['Fond de caisse du matin', formatXaf(openingCashXaf)],
      ['Cash attendu en caisse (Fond + Ventes Cash)', formatXaf(expectedCashXaf)],
      ['Cash déclaré en caisse', formatXaf(declaredCashXaf)],
      ['Écart de caisse (Déclaré - Attendu)', `${varianceXaf >= 0 ? '+' : ''}${formatXaf(varianceXaf)}`]
    ];
    for (const [label, val] of linesCash) {
      doc.text(`• ${label} : `, { continued: true }).font('Helvetica-Bold').text(val).font('Helvetica');
    }
    doc.moveDown(0.7);

    // Section 3: Crédits clients du jour
    doc.fontSize(12).font('Helvetica-Bold').text(`3. CRÉDITS CLIENTS DU JOUR (${creditSales.length})`);
    doc.moveDown(0.3);
    doc.fontSize(9.5).font('Helvetica');
    if (creditSales.length === 0) {
      doc.fillColor('#64748b').text('Aucune vente à crédit enregistrée ce jour.').fillColor('#0f172a');
    } else {
      for (const c of creditSales) {
        doc.text(`• Ticket #${c.id} — ${c.credit_client || 'Client'} : ${formatXaf(c.total_xaf)} (${c.created_at})`);
      }
    }
    doc.moveDown(0.7);

    // Section 4: Entrées de stock
    doc.fontSize(12).font('Helvetica-Bold').text(`4. ENTRÉES DE CARTONS / STOCK (${stockEntriesToday.length})`);
    doc.moveDown(0.3);
    doc.fontSize(9.5).font('Helvetica');
    if (stockEntriesToday.length === 0) {
      doc.fillColor('#64748b').text('Aucune entrée de stock enregistrée ce jour.').fillColor('#0f172a');
    } else {
      for (const e of stockEntriesToday) {
        doc.text(
          `• ${e.product_name} : +${e.cartons_in} cartons (${e.weight_kg_in} kg) — ${e.cold_room}${e.note ? ` [${e.note}]` : ''}`
        );
      }
    }
    doc.moveDown(0.7);

    // Section 5: Fins de cartons & Pertes / Dégivrage
    doc.fontSize(12).font('Helvetica-Bold').text(`5. FINS DE CARTONS & PERTES / DÉGIVRAGE (${closuresToday.length})`);
    doc.moveDown(0.3);
    doc.fontSize(9.5).font('Helvetica');
    if (closuresToday.length === 0) {
      doc.fillColor('#64748b').text('Aucune fin de carton ou perte déclarée ce jour.').fillColor('#0f172a');
    } else {
      for (const l of closuresToday) {
        doc.text(
          `• ${l.product_name} : ${l.cartons_finished} cartons finis, perte ${l.loss_kg} kg (Motif : ${l.reason}) — ${l.closed_at}`
        );
      }
    }
    doc.moveDown(0.7);

    // Section 6: Changements de prix du jour
    doc.fontSize(12).font('Helvetica-Bold').text(`6. CHANGEMENTS DE PRIX DU JOUR (${priceChangesToday.length})`);
    doc.moveDown(0.3);
    doc.fontSize(9.5).font('Helvetica');
    if (priceChangesToday.length === 0) {
      doc.fillColor('#64748b').text('Aucun changement de tarif effectué ce jour.').fillColor('#0f172a');
    } else {
      for (const p of priceChangesToday) {
        doc.text(
          `• ${p.product_name} (${p.format_label}) -> ${formatXaf(p.price_xaf)} à ${p.effective_from}`
        );
      }
    }
    doc.moveDown(1);

    // Footer with SHA-256 verification hash
    doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#cbd5e1').stroke();
    doc.moveDown(0.5);
    doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#334155').text('EMPREINTE DE CONTRÔLE SHA-256 :');
    doc.fontSize(8).font('Courier').fillColor('#475569').text(sha256Hash);
    doc.fontSize(8).font('Helvetica').text(`Clôture #${closingNumber} — Document généré 100% hors-ligne depuis SQLite.`);

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return { pdfPath, sha256Hash, fileName };
}

module.exports = {
  generateClosingPdf
};
