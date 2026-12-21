// Relatório PDF das NOTAS EMITIDAS (serviços prestados), obedecendo o filtro da tela.
// Recebe a lista já filtrada (coletarDocumentos com papel='prestador') → total, lista e canceladas.
import PDFDocumentRaw from 'pdfkit';
const PDFDocument = PDFDocumentRaw.default || PDFDocumentRaw;

const AZUL = '#1e3a8a', CINZA = '#64748b', ESCURO = '#1e293b';
const BORDA = '#e2e8f0', BG = '#f8fafc', VERDE = '#059669', VERDEBG = '#ecfdf5', VERMELHO = '#b91c1c';

export async function gerarRelatorioEmitidasPdf({ empresa, periodoLabel, notas }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4', margin: 36,
      info: { Title: `Notas emitidas ${empresa.razao_social || ''}`, Author: 'Buscador NFS-e' },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try { desenhar(doc, empresa, periodoLabel, notas); } catch (e) { reject(e); return; }
    doc.end();
  });
}

function desenhar(doc, empresa, periodoLabel, notas) {
  const M = 36, PAD = 7;
  const W = doc.page.width - M * 2;
  const vigentes = notas.filter((n) => !n.cancelada);
  const canceladas = notas.filter((n) => n.cancelada);
  const totalServ = vigentes.reduce((s, n) => s + (n.valorServico || 0), 0);
  let y = M;

  // ---- Cabeçalho limpo (sem bloco colorido pesado) ----
  doc.rect(M, y, W, 3).fill(AZUL);               // filete superior de marca
  y += 3 + 18;
  doc.fillColor(ESCURO).font('Helvetica-Bold').fontSize(18).text('Notas de serviço emitidas', M, y, { lineBreak: false });
  doc.fillColor(CINZA).font('Helvetica').fontSize(9).text('Serviços prestados · saídas', M, y + 24);
  const rx = M + W * 0.42, rw = W * 0.58;        // bloco direito: identificação da empresa
  doc.fillColor(ESCURO).font('Helvetica-Bold').fontSize(12).text(cut(empresa.razao_social, 44), rx, y + 1, { width: rw, align: 'right' });
  doc.fillColor(CINZA).font('Helvetica').fontSize(9).text('CNPJ ' + fmtCnpj(empresa.cnpj), rx, y + 18, { width: rw, align: 'right' });
  doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(9.5).text(periodoLabel, rx, y + 31, { width: rw, align: 'right' });
  y += 48;
  doc.moveTo(M, y).lineTo(M + W, y).lineWidth(1).strokeColor(BORDA).stroke();
  y += 20;

  // ---- KPIs (quantidade + faturamento) ----
  const gap = 12;
  const w1 = 185, w2 = W - w1 - gap;
  kpi(doc, M, y, w1, 'NOTAS VIGENTES', String(vigentes.length), AZUL, AZUL, BG);
  kpi(doc, M + w1 + gap, y, w2, 'FATURAMENTO (SERVIÇOS)', fmtMoeda(totalServ), VERDE, VERDE, VERDEBG);
  y += 58 + 16;
  if (canceladas.length) {
    doc.fillColor(VERMELHO).font('Helvetica').fontSize(9)
      .text(`${canceladas.length} nota(s) cancelada(s) abaixo (em vermelho) — fora dos totais.`, M, y);
    y += 18;
  }

  // ---- Tabela (padding uniforme; sem coluna "situação": a tag vai no tomador) ----
  const cols = [
    { k: 'data', t: 'DATA', w: 64, a: 'left' },
    { k: 'num', t: 'Nº', w: 46, a: 'left' },
    { k: 'tom', t: 'TOMADOR', w: W - 64 - 46 - 62 - 96, a: 'left' },
    { k: 'lc', t: 'LC 116', w: 62, a: 'left' },
    { k: 'val', t: 'VALOR DO SERVIÇO', w: 96, a: 'right' },
  ];
  const cellX = (i) => M + cols.slice(0, i).reduce((s, c) => s + c.w, 0);
  const drawRow = (vals, { head = false, bg = null, cor = ESCURO } = {}) => {
    const h = head ? 20 : 20;
    if (bg) doc.rect(M, y, W, h).fill(bg);
    cols.forEach((c, i) => {
      const bold = head || c.k === 'val' || c.k === 'num';
      const fonte = bold ? 'Helvetica-Bold' : 'Helvetica';
      const size = head ? 8 : 8.5;
      const cw = c.w - PAD * 2;
      doc.fillColor(head ? CINZA : cor).font(fonte).fontSize(size)
        .text(truncW(doc, String(vals[c.k]), fonte, size, cw), cellX(i) + PAD, y + (head ? 7 : 6.5), { width: cw, align: c.a, lineBreak: false });
    });
    y += h;
    doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.4).strokeColor(BORDA).stroke();
  };
  const headVals = Object.fromEntries(cols.map((c) => [c.k, c.t]));
  drawRow(headVals, { head: true, bg: BG });

  let zebra = false;
  for (const n of notas) {
    if (y > doc.page.height - M - 46) { doc.addPage(); y = M; drawRow(headVals, { head: true, bg: BG }); zebra = false; }
    const canc = n.cancelada;
    drawRow({
      data: fmtData(n.dataEmissao),
      num: String(n.numero || '—'),
      tom: canc ? ('Cancelada — ' + (n.motivoCancelamento || '')) : (n.tomadorNome || '—'),
      lc: n.codigoLC116 || '—',
      val: canc ? '—' : fmtMoeda(n.valorServico),
    }, { bg: canc ? '#fef2f2' : (zebra ? '#fbfcfe' : null), cor: canc ? VERMELHO : ESCURO });
    zebra = !zebra;
  }

  // ---- Faixa de totais ----
  if (y > doc.page.height - M - 52) { doc.addPage(); y = M; }
  y += 10;
  doc.rect(M, y, W, 30).fill(AZUL);
  doc.fillColor('white').font('Helvetica-Bold').fontSize(10)
    .text(`${vigentes.length} nota(s) vigente(s)`, M + PAD + 4, y + 10, { lineBreak: false });
  doc.fillColor('white').font('Helvetica-Bold').fontSize(10)
    .text('Faturamento ' + fmtMoeda(totalServ), M, y + 10, { width: W - PAD - 4, align: 'right' });
  y += 30;

  // ---- Rodapé ----
  const yF = doc.page.height - M;
  doc.fillColor(CINZA).font('Helvetica').fontSize(8).text(
    `${periodoLabel} · gerado pelo Buscador NFS-e · valores extraídos dos XMLs (conferência/apuração)`,
    M, yF - 12, { width: W, align: 'center' },
  );
}

// ---- componentes / helpers (iguais aos do relatório de faturamento) ----
function kpi(doc, x, y, w, label, valor, accent, valorCor, bg) {
  const h = 54;
  doc.roundedRect(x, y, w, h, 6).fill(bg || BG);
  doc.roundedRect(x, y, w, h, 6).lineWidth(0.5).strokeColor(BORDA).stroke();
  if (accent) doc.rect(x, y, 4, h).fill(accent);
  doc.fillColor(CINZA).font('Helvetica').fontSize(8).text(label, x + 12, y + 10, { width: w - 18 });
  doc.fillColor(valorCor || ESCURO).font('Helvetica-Bold').fontSize(19).text(valor, x + 12, y + 24, { width: w - 18, ellipsis: true, lineBreak: false });
}
function cut(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function truncW(doc, s, fonte, size, w) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  doc.font(fonte).fontSize(size);
  if (doc.widthOfString(s) <= w) return s;
  while (s.length > 1 && doc.widthOfString(s + '…') > w) s = s.slice(0, -1);
  return s.trim() + '…';
}
function fmtMoeda(v) { return (v == null || !Number.isFinite(v)) ? 'R$ 0,00' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function fmtCnpj(s) { const d = String(s || '').replace(/\D/g, ''); return d.length !== 14 ? (s || '—') : `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}`; }
function fmtData(s) { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'; }
