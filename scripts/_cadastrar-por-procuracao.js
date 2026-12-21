// Cadastra um cliente para busca VIA PROCURAÇÃO: a empresa aponta para o
// certificado do ESCRITÓRIO (cert_path/cert_pass_enc reusados). A busca
// autentica com o cert do escritório e consulta o CNPJ do cliente (cnpjConsulta).
// ponytail: reusa o cert_path/senha do escritório; se o escritório renovar com
// senha diferente, re-rodar este cadastro (ou criar coluna procuração dedicada).
import '../src/config.js';

const [, , escritorioCnpj, clienteCnpj] = process.argv;
const so14 = (s) => String(s).replace(/\D/g, '');

const { empresasRepo, cursorRepo, db } = await import('../src/db/index.js');
const { cofre } = await import('../src/crypto/cofre.js');
const { pfxParaPem } = await import('../src/crypto/pfx-loader.js');
const { AdnContribuintesCliente } = await import('../src/adn/cliente.js');
const { decodeDocumento } = await import('../src/adn/decode.js');

const esc = empresasRepo.findByCnpj.get(so14(escritorioCnpj));
if (!esc) throw new Error(`escritório ${escritorioCnpj} não cadastrado`);
const cli = so14(clienteCnpj);
if (empresasRepo.findByCnpj.get(cli)) throw new Error(`cliente ${cli} já cadastrado`);

// 1) Busca uma nota na ADN com o cert do escritório p/ extrair razão + endereço + UF do <emit> do cliente.
const { cert, key } = await pfxParaPem(cofre.abrirPfx(esc.cert_path), cofre.abrirSenhaPfx(esc.cert_pass_enc));
const cliente = new AdnContribuintesCliente({ cert, key, ambiente: 'producao', maxRetries: 2 });
let razao = null, endereco = null, uf = null;
try {
  const r = await cliente.getDFe(1, cli, { lote: true });
  const lote = Array.isArray(r.json?.LoteDFe) ? r.json.LoteDFe : [];
  for (const item of lote) {
    const xml = decodeDocumento(item.ArquivoXml);
    const emit = xml.match(/<emit>([\s\S]*?)<\/emit>/)?.[1];
    if (!emit || !emit.includes(`<CNPJ>${cli}</CNPJ>`)) continue;
    const tag = (t) => emit.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] || '';
    razao = tag('xNome') || null;
    uf = tag('UF') || null;
    endereco = { logradouro: tag('xLgr'), numero: tag('nro'), complemento: tag('xCpl'), bairro: tag('xBairro'), codigoIbge: tag('cMun'), uf: tag('UF'), cep: tag('CEP') };
    if (razao) break;
  }
} finally { cliente.destroy(); }

razao = razao || `CLIENTE ${cli}`; // onboarding/busca ajusta depois; usuário pode renomear

// 2) Insere a empresa reusando o certificado do escritório (procuração).
empresasRepo.insert.run(cli, razao, esc.cert_path, esc.cert_pass_enc, 'producao');
const nova = empresasRepo.findByCnpj.get(cli);
if (endereco) db.prepare('UPDATE empresas SET endereco_json = ? WHERE id = ?').run(JSON.stringify(endereco), nova.id);
cursorRepo.ensure.run(cli);
if (uf && /^[A-Z]{2}$/.test(uf)) empresasRepo.setUf.run(uf, nova.id);
if (esc.cert_validade) empresasRepo.setCertInfo.run(esc.cert_validade, esc.cert_emissor || null, nova.id);

console.log(JSON.stringify({ id: nova.id, cnpj: cli, razao, uf, endereco }, null, 2));
