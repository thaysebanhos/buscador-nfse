#!/usr/bin/env node
/**
 * Tela local para o teste de procuração (abre no navegador).
 * Só escuta em 127.0.0.1 — ninguém de fora acessa. Só leitura no ADN.
 */
import http from 'node:http';
import { exec } from 'node:child_process';
import { testar, listarEscritorios } from './teste-procuracao.js';

const PORTA = 3010;
const URL_TELA = `http://127.0.0.1:${PORTA}`;

const HTML = /* html */ `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Teste de procuração · NFS-e</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body{font-family:system-ui,Segoe UI,sans-serif;background:#f4f6f8;color:#1f2933;margin:0}
  main{max-width:860px;margin:32px auto;padding:0 20px}
  h1{font-size:22px;margin:0 0 4px} .sub{color:#52606d;margin:0 0 24px}
  .card{background:#fff;border-radius:12px;padding:20px 24px;box-shadow:0 1px 3px #0001;margin-bottom:16px}
  label{display:block;font-weight:600;margin:14px 0 6px} .dica{font-weight:400;color:#7b8794;font-size:13px}
  select,textarea{width:100%;box-sizing:border-box;font:inherit;padding:10px;border:1px solid #cbd2d9;border-radius:8px}
  textarea{min-height:120px;font-family:Consolas,monospace}
  .amb label{display:inline;font-weight:400;margin-right:18px}
  button{font:inherit;font-weight:600;border:0;border-radius:8px;padding:12px 22px;cursor:pointer;background:#2563eb;color:#fff;margin-top:18px}
  button:disabled{background:#9aa5b1;cursor:wait} button.sec{background:#e4e7eb;color:#1f2933;margin-left:8px}
  table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:10px 8px;border-bottom:1px solid #e4e7eb;vertical-align:top}
  .tag{display:inline-block;padding:3px 10px;border-radius:99px;font-size:13px;font-weight:600}
  .ok{background:#d1fae5;color:#065f46}.nao{background:#fee2e2;color:#991b1b}.talvez{background:#fef3c7;color:#92400e}
  .exp{font-size:13px;color:#52606d;margin-top:4px} .tec{font-size:12px;color:#9aa5b1;margin-top:4px;word-break:break-all}
  #erro{color:#b91c1c;font-weight:600}
</style></head><body><main>
<h1>Teste de procuração</h1>
<p class="sub">Verifica se o certificado do escritório consegue consultar as notas de cada empresa no ADN. Só consulta: nada é gravado nem enviado.</p>

<div class="card">
  <label for="esc">Certificado do escritório</label>
  <select id="esc"><option>Carregando…</option></select>

  <label for="cnpjs">CNPJs das empresas <span class="dica">— um por linha, com ou sem pontuação</span></label>
  <textarea id="cnpjs" placeholder="11.267.688/0001-97&#10;00.000.000/0001-00"></textarea>
  <div class="dica">Sugestão: coloque também o CNPJ do próprio escritório. Ele tem que dar "Autorizado" — se não der, o problema é o certificado.</div>

  <div class="amb"><label style="display:block;font-weight:600;margin:14px 0 6px">Ambiente</label>
    <label><input type="radio" name="amb" value="producao" checked> Produção (recomendado — só consulta)</label>
    <label><input type="radio" name="amb" value="homologacao"> Homologação</label>
  </div>

  <button id="btn">Testar</button>
  <p id="erro"></p>
</div>

<div class="card" id="res" hidden>
  <table><thead><tr><th>CNPJ</th><th>Resultado</th><th>Inscrição Municipal</th></tr></thead><tbody id="tb"></tbody></table>
  <button class="sec" id="copiar">Copiar resultado para colar no chat</button>
</div>

<script>
const EXP = {
  AUTORIZADO:     ['ok','Autorizado','O escritório consegue acessar esta empresa. Tem procuração.'],
  SEM_DOCUMENTOS: ['talvez','Sem notas','O acesso respondeu, mas não há notas. Ainda não dá para afirmar se há procuração.'],
  NEGADO:         ['nao','Negado','Acesso recusado. Sem procuração (ou procuração sem o serviço da NFS-e).'],
  REJEITADO:      ['nao','Rejeitado','A Receita recusou a consulta. Veja a mensagem abaixo.'],
  ERRO_CONEXAO:   ['talvez','Erro de conexão','Não foi possível falar com o ADN. Verifique a internet e tente de novo.'],
  INDEFINIDO:     ['talvez','Resposta inesperada','Resposta fora do padrão. Copie o resultado e mande no chat.'],
};
const fmt = c => c.replace(/^(\\d{2})(\\d{3})(\\d{3})(\\d{4})(\\d{2})$/, '$1.$2.$3/$4-$5');
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
let ultimo = null;

fetch('/escritorios').then(r => r.json()).then(l => {
  document.getElementById('esc').innerHTML = l.length
    ? l.map(e => '<option value="'+e.cnpj+'">'+esc(e.nome)+' — '+fmt(e.cnpj)+'</option>').join('')
    : '<option value="">Nenhum certificado cadastrado no buscador</option>';
});

document.getElementById('btn').onclick = async () => {
  const btn = document.getElementById('btn'), erro = document.getElementById('erro');
  erro.textContent = '';
  const cnpjs = document.getElementById('cnpjs').value.split(/\\n/).map(s => s.replace(/\\D/g,'')).filter(Boolean);
  const invalidos = cnpjs.filter(c => c.length !== 14);
  if (!cnpjs.length) return erro.textContent = 'Informe pelo menos um CNPJ.';
  if (invalidos.length) return erro.textContent = 'CNPJ com número de dígitos errado: ' + invalidos.join(', ');
  btn.disabled = true; btn.textContent = 'Consultando… (pode levar alguns segundos por empresa)';
  try {
    const r = await fetch('/testar', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ escritorio: document.getElementById('esc').value, cnpjs,
        ambiente: document.querySelector('input[name=amb]:checked').value }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro);
    ultimo = d;
    document.getElementById('tb').innerHTML = d.linhas.map(l => {
      const [cls, rot, txt] = EXP[l.resultado] || EXP.INDEFINIDO;
      return '<tr><td>'+fmt(l.cnpj)+'</td><td><span class="tag '+cls+'">'+rot+'</span><div class="exp">'+txt+'</div>'
        + (l.mensagem ? '<div class="tec">'+esc(l.mensagem)+'</div>' : '') + '</td><td>'+(esc(l.IM) || '—')+'</td></tr>';
    }).join('');
    document.getElementById('res').hidden = false;
  } catch (e) { erro.textContent = e.message; }
  btn.disabled = false; btn.textContent = 'Testar';
};

document.getElementById('copiar').onclick = async () => {
  await navigator.clipboard.writeText(JSON.stringify(ultimo, null, 2));
  document.getElementById('copiar').textContent = 'Copiado! Agora é só colar no chat';
};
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
    if (req.method === 'GET' && req.url === '/escritorios') return json(res, 200, await listarEscritorios());
    if (req.method === 'POST' && req.url === '/testar') {
      let body = '';
      for await (const c of req) { body += c; if (body.length > 20_000) throw new Error('Lista grande demais.'); }
      const { escritorio, cnpjs, ambiente } = JSON.parse(body);
      if (!Array.isArray(cnpjs) || cnpjs.length > 50) throw new Error('Informe até 50 CNPJs por vez.');
      return json(res, 200, await testar(escritorio, cnpjs, ambiente === 'homologacao' ? 'homologacao' : 'producao'));
    }
    res.writeHead(404); res.end();
  } catch (e) {
    json(res, 400, { erro: e.message });
  }
}).listen(PORTA, '127.0.0.1', () => {
  console.log(`Tela de teste aberta em ${URL_TELA} — para encerrar, feche esta janela.`);
  if (process.platform === 'win32') exec(`start "" "${URL_TELA}"`);
}).on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `A tela já está aberta: ${URL_TELA}` : e.message);
});
