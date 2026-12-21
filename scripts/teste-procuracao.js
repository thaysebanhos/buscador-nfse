#!/usr/bin/env node
/**
 * Teste: o certificado do ESCRITÓRIO consegue consultar o ADN de outra empresa?
 * Se sim → há procuração. De quebra, tenta achar a IM da empresa nas notas emitidas.
 *
 * SÓ LEITURA: não grava no banco, não salva XML, não avança cursor.
 * Usa o certificado do escritório já cadastrado (cifrado) no buscador — não pede senha.
 *
 * Tela: scripts/tela-teste-procuracao.js (ou TESTE-PROCURACAO.cmd)
 * Linha de comando (dentro de buscador-nfse-main):
 *   node scripts/teste-procuracao.js --escritorio 11267688000197 CNPJ1 CNPJ2 ...
 */

import { existsSync } from 'node:fs';
import { join, basename } from 'node:path';

export const so14 = (s) => String(s).replace(/\D/g, '');

// IM só vale quando a empresa é a EMITENTE da nota (nas notas tomadas, o <emit> é o fornecedor).
export function extrairIM(xml, cnpj) {
  const emit = xml.match(/<emit>([\s\S]*?)<\/emit>/);
  if (!emit || !emit[1].includes(`<CNPJ>${cnpj}</CNPJ>`)) return null;
  return emit[1].match(/<IM>([^<]*)<\/IM>/)?.[1] || null;
}

// Endereço que a própria empresa usa nas notas que emite (<emit><enderNac>).
export function extrairEndereco(xml, cnpj) {
  const emit = xml.match(/<emit>([\s\S]*?)<\/emit>/)?.[1];
  if (!emit || !emit.includes(`<CNPJ>${cnpj}</CNPJ>`)) return null;
  const tag = (t) => emit.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] || '';
  return { logradouro: tag('xLgr'), numero: tag('nro'), complemento: tag('xCpl'), bairro: tag('xBairro'), codigoIbge: tag('cMun'), uf: tag('UF'), cep: tag('CEP') };
}

export function classificar(status, json) {
  const env = json?.StatusProcessamento;
  if (status === 401 || status === 403) return 'NEGADO';
  if (env === 'DOCUMENTOS_LOCALIZADOS') return 'AUTORIZADO';
  if (env === 'NENHUM_DOCUMENTO_LOCALIZADO') return 'SEM_DOCUMENTOS';
  if (env === 'REJEICAO') return 'REJEITADO';
  return 'INDEFINIDO';
}

async function carregar() {
  await import('../src/config.js');
  const { CERTS_DIR } = await import('../src/paths.js'); // carrega a chave do cofre (data/config.json)
  const { empresasRepo } = await import('../src/db/index.js');
  const { cofre } = await import('../src/crypto/cofre.js');
  const { pfxParaPem } = await import('../src/crypto/pfx-loader.js');
  const { AdnContribuintesCliente } = await import('../src/adn/cliente.js');
  const { decodeDocumento } = await import('../src/adn/decode.js');
  return { CERTS_DIR, empresasRepo, cofre, pfxParaPem, AdnContribuintesCliente, decodeDocumento };
}

export async function listarEscritorios() {
  const { empresasRepo } = await carregar();
  return empresasRepo.findAll.all().map((e) => ({ cnpj: e.cnpj, nome: e.razao_social }));
}

export async function testar(escritorio, alvos, ambiente = 'producao', { maxLotes = 1 } = {}) {
  const m = await carregar();
  const emp = m.empresasRepo.findByCnpj.get(so14(escritorio));
  if (!emp) throw new Error(`Escritório ${escritorio} não está cadastrado no buscador.`);
  // ponytail: o banco guarda caminho absoluto antigo (pasta mudou de lugar); usa o arquivo em data/certs se o caminho não existir
  const certPath = existsSync(emp.cert_path) ? emp.cert_path : join(m.CERTS_DIR, basename(emp.cert_path.replace(/\\/g, '/')));
  const { cert, key } = await m.pfxParaPem(m.cofre.abrirPfx(certPath), m.cofre.abrirSenhaPfx(emp.cert_pass_enc));
  const cliente = new m.AdnContribuintesCliente({ cert, key, ambiente, maxRetries: 2 });
  const linhas = [];
  try {
    for (const cnpj of alvos.map(so14).filter((c) => c.length === 14)) {
      try {
        // Percorre os lotes do ADN até achar uma nota EMITIDA pela empresa com IM (ou acabar / bater o limite).
        let nsu = 1, im = null, endereco = null, docs = 0, emitidas = 0, primeiro = null;
        for (let l = 0; l < maxLotes && !im; l++) {
          const r = await cliente.getDFe(nsu, cnpj, { lote: true });
          primeiro = primeiro || r; // o 1º lote define se há procuração
          const lote = Array.isArray(r.json?.LoteDFe) ? r.json.LoteDFe : [];
          if (!lote.length) break;
          docs += lote.length;
          for (const item of lote) {
            try {
              const xml = m.decodeDocumento(item.ArquivoXml);
              if (/<emit>[\s\S]*?<\/emit>/.test(xml) && xml.match(/<emit>([\s\S]*?)<\/emit>/)[1].includes(`<CNPJ>${cnpj}</CNPJ>`)) emitidas++;
              im = im || extrairIM(xml, cnpj);
              endereco = endereco || extrairEndereco(xml, cnpj);
            } catch { /* evento ou XML ilegível */ }
          }
          nsu = Math.max(...lote.map((x) => Number(x.NSU) || 0)) + 1;
          if (lote.length < 50) break;
        }
        const { status, json, raw } = primeiro;
        linhas.push({
          cnpj,
          resultado: classificar(status, json),
          http: status,
          docs,
          emitidas,
          IM: im,
          endereco,
          mensagem: (json?.Erros || json?.Alertas || []).map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join(' | ').slice(0, 300)
            || (json ? '' : String(raw).slice(0, 300)),
        });
      } catch (e) {
        linhas.push({ cnpj, resultado: 'ERRO_CONEXAO', mensagem: e.message.slice(0, 300) });
      }
    }
  } finally {
    cliente.destroy();
  }
  return { escritorio: emp.razao_social, ambiente, linhas };
}

async function main() {
  const args = process.argv.slice(2);
  const pega = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const escritorio = pega('--escritorio');
  const ambiente = pega('--ambiente') || 'producao';
  if (!escritorio || args.length === 0) {
    console.log('Uso: node scripts/teste-procuracao.js --escritorio <CNPJ> [--ambiente homologacao] <CNPJ> [<CNPJ>...]');
    process.exit(1);
  }
  console.log(JSON.stringify(await testar(escritorio, args, ambiente), null, 2));
}

if (/[\\/]teste-procuracao\.js$/.test(process.argv[1] || '')) main().catch((e) => { console.error(e.message); process.exit(1); });
