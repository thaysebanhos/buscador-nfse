#!/usr/bin/env node
/**
 * Tela local: arrasta PDFs do PGDAS-D → gera .txt anonimizado em "buscador nfse\PGDAS-anonimizados".
 * Tudo roda no computador; nada é enviado para a internet. Só escuta em 127.0.0.1.
 * Extração: pdftotext (vem junto com o Git for Windows).
 */
import http from 'node:http';
import { exec, execFile } from 'node:child_process';
import { mkdirSync, writeFileSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { anonimizar } from './anonimizar.js';

const PORTA = 3011;
const URL_TELA = `http://127.0.0.1:${PORTA}`;
const SAIDA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'PGDAS-anonimizados');
const PDFTOTEXT = ['pdftotext', 'C:\\Program Files\\Git\\mingw64\\bin\\pdftotext.exe'];

function extrairTexto(pdf, modo, i = 0) {
  return new Promise((ok, falha) => {
    execFile(PDFTOTEXT[i], [modo, '-enc', 'UTF-8', pdf, '-'], { maxBuffer: 20e6 }, (e, out) => {
      if (e?.code === 'ENOENT' && i + 1 < PDFTOTEXT.length) return ok(extrairTexto(pdf, modo, i + 1));
      if (e) return falha(new Error(e.code === 'ENOENT' ? 'Leitor de PDF (pdftotext) não encontrado neste computador.' : 'Não consegui ler este PDF.'));
      ok(out);
    });
  });
}

const HTML = /* html */ `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Anonimizar PGDAS-D</title>
<style>
  body{font-family:system-ui,Segoe UI,sans-serif;background:#f4f6f8;color:#1f2933;margin:0}
  main{max-width:900px;margin:32px auto;padding:0 20px}
  h1{font-size:22px;margin:0 0 4px}.sub{color:#52606d;margin:0 0 20px}
  .card{background:#fff;border-radius:12px;padding:20px 24px;box-shadow:0 1px 3px #0001;margin-bottom:16px}
  #zona{border:2px dashed #9aa5b1;border-radius:12px;padding:40px;text-align:center;color:#52606d;cursor:pointer;background:#fff}
  #zona.over{border-color:#2563eb;background:#eff6ff}
  label{display:block;font-weight:600;margin:0 0 6px}.dica{font-weight:400;color:#7b8794;font-size:13px}
  input[type=text]{width:100%;box-sizing:border-box;font:inherit;padding:10px;border:1px solid #cbd2d9;border-radius:8px}
  .ok{color:#065f46;font-weight:600}.err{color:#b91c1c;font-weight:600}
  ul{margin:6px 0 10px;padding-left:20px;color:#52606d;font-size:14px}
  pre{background:#f8fafc;border:1px solid #e4e7eb;border-radius:8px;padding:12px;max-height:260px;overflow:auto;font-size:12px}
</style></head><body><main>
<h1>Anonimizar declarações do PGDAS-D</h1>
<p class="sub">Troca CNPJ, razão social, CPF e números de declaração por dados fictícios. Mantém valores e datas. Tudo acontece no seu computador.</p>

<div class="card">
  <label for="extras">Palavras extras para esconder <span class="dica">— opcional, separadas por vírgula (ex.: nome fantasia, sobrenome do sócio)</span></label>
  <input type="text" id="extras" placeholder="ex.: Padaria Pão Quente, Silva">
</div>

<div id="zona">Arraste os PDFs aqui<br><small>ou clique para escolher</small></div>
<input type="file" id="arq" accept=".pdf" multiple hidden>
<div id="res"></div>

<script>
const zona = document.getElementById('zona'), arq = document.getElementById('arq'), res = document.getElementById('res');
const esc = s => String(s).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
zona.onclick = () => arq.click();
zona.ondragover = e => { e.preventDefault(); zona.classList.add('over'); };
zona.ondragleave = () => zona.classList.remove('over');
zona.ondrop = e => { e.preventDefault(); zona.classList.remove('over'); enviar([...e.dataTransfer.files]); };
arq.onchange = () => enviar([...arq.files]);

async function enviar(files) {
  for (const f of files.filter(f => f.name.toLowerCase().endsWith('.pdf'))) {
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = '<b>' + esc(f.name) + '</b> — processando…'; res.prepend(card);
    try {
      const r = await fetch('/anonimizar', { method: 'POST', body: f,
        headers: { 'X-Extras': encodeURIComponent(document.getElementById('extras').value) } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro);
      card.innerHTML = '<span class="ok">✓ ' + esc(f.name) + ' → salvo como ' + esc(d.arquivo) + '</span>'
        + '<ul>' + d.trocas.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>'
        + '<div class="dica">Confira abaixo se sobrou algum nome ou CNPJ. Se sobrou, escreva no campo "Palavras extras" e arraste de novo.</div>'
        + '<pre>' + esc(d.texto) + '</pre>';
    } catch (e) {
      card.innerHTML = '<span class="err">✗ ' + esc(f.name) + ': ' + esc(e.message) + '</span>';
    }
  }
  arq.value = '';
}
</script></main></body></html>`;

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(HTML);
    }
    if (req.method === 'POST' && req.url === '/anonimizar') {
      const partes = []; let tam = 0;
      for await (const c of req) { tam += c.length; if (tam > 20e6) throw new Error('PDF grande demais.'); partes.push(c); }
      const pdf = Buffer.concat(partes);
      if (pdf.subarray(0, 4).toString() !== '%PDF') throw new Error('O arquivo não é um PDF.');
      const tmp = join(tmpdir(), `pgdas-${Date.now()}.pdf`);
      writeFileSync(tmp, pdf);
      // ponytail: -raw (ordem do conteúdo, rótulo junto do valor) é o que o leitor vai usar; -layout fica só para conferência visual
      let raw, layout;
      try { raw = await extrairTexto(tmp, '-raw'); layout = await extrairTexto(tmp, '-layout'); } finally { unlinkSync(tmp); }
      if (raw.trim().length < 50) throw new Error('O PDF não tem texto (parece imagem/escaneado).');
      mkdirSync(SAIDA, { recursive: true });
      const n = readdirSync(SAIDA).filter((f) => f.endsWith('-raw.txt')).length + 1;
      const extras = decodeURIComponent(req.headers['x-extras'] || '').split(',');
      const r = anonimizar(raw, n, extras);
      const arquivo = `EMPRESA-${n}-raw.txt`;
      writeFileSync(join(SAIDA, arquivo), r.texto, 'utf8');
      writeFileSync(join(SAIDA, `EMPRESA-${n}-layout.txt`), anonimizar(layout, n, extras).texto, 'utf8');
      return json(res, 200, { arquivo, ...r });
    }
    res.writeHead(404); res.end();
  } catch (e) {
    json(res, 400, { erro: e.message });
  }
}).listen(PORTA, '127.0.0.1', () => {
  console.log(`Tela de anonimização em ${URL_TELA} — arquivos salvos em: ${SAIDA}`);
  console.log('Para encerrar, feche esta janela.');
  if (process.platform === 'win32') exec(`start "" "${URL_TELA}"`);
}).on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `A tela já está aberta: ${URL_TELA}` : e.message);
  if (process.platform === 'win32' && e.code === 'EADDRINUSE') exec(`start "" "${URL_TELA}"`);
});
