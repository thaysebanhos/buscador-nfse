// Anonimização do texto extraído do PGDAS-D. Valores em R$ e datas ficam; identificação sai.

const soDig = (s) => s.replace(/\D/g, '');

/**
 * @param {string} texto  texto do PDF (pdftotext -layout)
 * @param {number} n      número da empresa (gera CNPJ/nome fictícios distintos)
 * @param {string[]} extras  palavras a esconder informadas pela usuária
 * @returns {{ texto: string, trocas: string[] }}
 */
export function anonimizar(texto, n, extras = []) {
  const trocas = [];
  let t = texto;

  // 1. CNPJs (formatados) → fictícios; depois as raízes (8 dígitos) e versões sem pontuação.
  const cnpjs = [...new Set(t.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g) || [])];
  const raizes = new Map();
  cnpjs.forEach((c, i) => {
    const raiz = soDig(c).slice(0, 8);
    if (!raizes.has(raiz)) raizes.set(raiz, String(10000000 + n * 1000 + raizes.size).slice(0, 8));
    const novaRaiz = raizes.get(raiz);
    const filial = soDig(c).slice(8, 12);
    const novo = `${novaRaiz.slice(0, 2)}.${novaRaiz.slice(2, 5)}.${novaRaiz.slice(5)}/${filial}-00`;
    t = t.split(c).join(novo).split(soDig(c)).join(soDig(novo));
    trocas.push(`CNPJ ${i + 1} trocado`);
  });
  for (const [raiz, nova] of raizes) {
    const fmt = (r) => `${r.slice(0, 2)}.${r.slice(2, 5)}.${r.slice(5)}`;
    t = t.split(fmt(raiz)).join(fmt(nova)).split(raiz).join(nova);
  }

  // 2. CPFs, se houver.
  t = t.replace(/\d{3}\.\d{3}\.\d{3}-\d{2}/g, () => { trocas.push('CPF escondido'); return '000.000.000-00'; });

  // 3. Nome empresarial / fantasia: pega o valor após o rótulo e troca em TODO o texto.
  const nomes = new Set(extras.map((s) => s.trim()).filter((s) => s.length >= 3));
  for (const m of t.matchAll(/(Nome empresarial|Nome Empresarial|Raz[aã]o Social|Nome Fantasia)\s*:?\s*([^\n]+)/gi)) {
    const v = m[2].replace(/\s{2,}.*$/, '').trim(); // corta colunas vizinhas do layout
    if (v.length >= 3) nomes.add(v);
    // variante sem sufixo societário (o nome às vezes aparece sem "LTDA", "- ME" etc.)
    const curto = v.replace(/[\s\-–]*(LTDA|EIRELI|EPP|ME|S\/?A|SLU|SOCIEDADE UNIPESSOAL)\.?\s*$/i, '').trim();
    if (curto.length >= 5 && curto !== v) nomes.add(curto);
  }
  [...nomes].sort((a, b) => b.length - a.length).forEach((nome) => {
    const re = new RegExp(nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    if (re.test(t)) { t = t.replace(re, `EMPRESA ${n}`); trocas.push(`Nome "${nome.slice(0, 3)}…" escondido`); }
  });

  // 4. Números longos (nº de declaração, recibo, autenticação) — podem embutir o CNPJ.
  t = t.replace(/\b\d{15,}\b/g, (s) => { trocas.push('Número de declaração/recibo escondido'); return 'X'.repeat(s.length); });

  return { texto: t, trocas: [...new Set(trocas)] };
}
