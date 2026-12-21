import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import { once } from 'node:events';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

test('painel local inicia, persiste chave e bloqueia origens externas', { timeout: 20000 }, async () => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const dir = mkdtempSync(join(tmpdir(), 'nfse-local-'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server/index.js', import.meta.url))], {
    env: { ...process.env, NFSE_DATA_DIR: dir, NFSE_DB_PATH: join(dir, 'test.db'), NFSE_MASTER_KEY: '',
      NFSE_SERVER_HOST: '127.0.0.1', NFSE_SERVER_PORT: String(port), PACSERVICE_NO_BROWSER: '1', PACSERVICE_NO_AUTOSYNC: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  const request = (path, headers = {}, method = 'GET', body) => new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, headers, method }, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  try {
    for (let i = 0; i < 100 && !output.includes('dashboard em'); i++) {
      if (child.exitCode !== null) throw new Error(output);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.match(output, /dashboard em/, output);
    const page = await request('/');
    assert.equal(page.status, 200);
    assert.match(page.body, /Buscador NFS-e/);
    const requestToken = page.body.match(/<meta name="request-token" content="([a-f0-9]+)">/)?.[1];
    assert.ok(requestToken, 'página deve fornecer o token das requisições locais');
    const mutationHeaders = { 'Content-Type': 'application/json', 'X-Request-Token': requestToken };
    assert.deepEqual(JSON.parse((await request('/api/empresas')).body), []);
    assert.equal((await request('/api/dashboard')).status, 200);
    assert.equal((await request('/api/empresas', { Origin: 'https://externo.example' })).status, 403);
    assert.equal((await request('/', { Host: `externo.example:${port}` })).status, 403);
    assert.equal((await request('/', { Host: `localhost:${port}` })).status, 200);
    assert.equal((await request('/assets/personalization.js')).status, 200);
    assert.equal((await request('/assets/personalization.css')).status, 200);
    const updated = await request('/api/configuracoes', mutationHeaders, 'PUT', { name: 'Cliente teste', primary:'#112233' });
    assert.equal(updated.status, 200);
    assert.equal(JSON.parse((await request('/api/configuracoes')).body).settings.name, 'Cliente teste');
    assert.equal((await request('/api/configuracoes', mutationHeaders, 'PUT', {name:'<script>'})).status, 400);
    assert.equal((await request('/api/configuracoes', {...mutationHeaders, Origin:'https://externo.example'}, 'PUT', {name:'Invasor'})).status, 403);
    assert.equal(JSON.parse((await request('/api/configuracoes')).body).settings.name, 'Cliente teste');
    const config = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
    assert.equal(Buffer.from(config.NFSE_MASTER_KEY, 'base64').length, 32);
  } finally {
    if (child.exitCode === null) {
      const stopped = once(child, 'exit');
      child.kill();
      await stopped;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
