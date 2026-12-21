/**
 * Extração de metadados de certificado A1 (.pfx / PKCS12).
 *
 * Usa node-forge — funciona com cifras legadas (3DES, RC2-40, PBE-SHA1)
 * típicas dos certs ICP-Brasil que o OpenSSL 3 não abre por padrão.
 *
 * Lazy import: o node-forge é grande e o OneDrive pode bloquear o load.
 * Carregamento sob demanda com retry agressivo.
 */
// Import estático: pkg não suporta dynamic import. node-forge está external
// no esbuild, então vira require('node-forge') no bundle CJS final.
import forgeRaw from 'node-forge';
const forge = forgeRaw.default || forgeRaw;

async function lazyLoadForge() {
  return forge;
}

/**
 * Lê um Buffer de .pfx + senha e devolve metadados:
 *   { cnpj, razao, validoDe, validoAte, diasParaVencer, ehICPBrasil }
 *
 * Lança erro se a senha estiver errada ou o pfx for inválido.
 */
export async function inspecionarPfx(pfxBuffer, senha) {
  if (!Buffer.isBuffer(pfxBuffer)) throw new Error('pfxBuffer deve ser Buffer');
  const f = await lazyLoadForge();

  // Converte Buffer → ASN.1 → PKCS12 com senha
  const p12Asn1 = f.asn1.fromDer(f.util.createBuffer(pfxBuffer.toString('binary')));
  const p12 = f.pkcs12.pkcs12FromAsn1(p12Asn1, false, senha);

  // Acha o primeiro cert (o do CNPJ/CPF)
  const certBags = p12.getBags({ bagType: f.pki.oids.certBag });
  const keys = [...(p12.getBags({bagType:f.pki.oids.pkcs8ShroudedKeyBag})[f.pki.oids.pkcs8ShroudedKeyBag] || []), ...(p12.getBags({bagType:f.pki.oids.keyBag})[f.pki.oids.keyBag] || [])].map(b=>b.key).filter(Boolean);
  const cert = certBags[f.pki.oids.certBag]?.map(b=>b.cert).find(c=> c && keys.some(k=>k.n && c.publicKey.n && k.n.equals(c.publicKey.n) && k.e.equals(c.publicKey.e)));
  if (!cert) throw new Error('O A1 precisa conter certificado e chave privada correspondente.');
  if (!cert) throw new Error('PFX não contém certificado X.509');

  // Subject — campos comuns: CN, O, OU
  const subject = {};
  for (const attr of cert.subject.attributes) {
    subject[attr.shortName || attr.name] = attr.value;
  }
  // Issuer — pra detectar ICP-Brasil
  const issuer = {};
  for (const attr of cert.issuer.attributes) {
    issuer[attr.shortName || attr.name] = attr.value;
  }

  const validoDe = cert.validity.notBefore;
  const validoAte = cert.validity.notAfter;
  const agora = new Date();
  const diasParaVencer = Math.ceil((validoAte.getTime() - agora.getTime()) / (1000 * 60 * 60 * 24));

  // Extrai CNPJ/CPF do CN (formato "RAZAO SOCIAL:CNPJ" ou "NOME:CPF")
  let cnpjCpf = null;
  const cn = subject.CN || subject.commonName || '';
  const m = cn.match(/:(\d{14}|\d{11})\s*$/);
  if (m) cnpjCpf = m[1];
  const san = cert.getExtension('subjectAltName');
  if (san?.value) {
    try {
      const strings = node => Array.isArray(node.value) ? node.value.flatMap(strings) : (typeof node.value==='string' ? [node.value] : []);
      const walk = node => {
        if (!Array.isArray(node.value)) return;
        const oid=node.value.find(n=>n.type===f.asn1.Type.OID && n.tagClass===f.asn1.Class.UNIVERSAL);
        if (oid && f.asn1.derToOid(oid.value)==='2.16.76.1.3.3') {
          const found=node.value.filter(n=>n!==oid).flatMap(strings).find(v=>/^\d{14}$/.test(v));
          if(found) cnpjCpf=found;
        }
        node.value.forEach(walk);
      };
      walk(f.asn1.fromDer(san.value));
    } catch { /* Preserva o identificador extraído do CN. */ }
  }

  const ehICPBrasil = /ICP[- ]?Brasil|AC SECRETARIA|Serpro|Serasa|Certisign|Soluti|VALID|AC SAFEWEB/i
    .test(issuer.CN || issuer.commonName || '');

  return {
    cnpjCpf,
    razao: cn.replace(/:\d+$/, '').trim(),
    validoDe,
    validoAte,
    diasParaVencer,
    ehICPBrasil,
    emissor: issuer.CN || issuer.commonName || null,
    endereco: { logradouro: subject.street || subject.streetAddress || '', numero:'', complemento:'', bairro:'', municipio:subject.L || '', uf:subject.ST || '', cep:subject.postalCode || '' },
  };
}

/**
 * Classifica nível de alerta baseado em dias para vencer.
 */
export function classificarAlerta(diasParaVencer) {
  if (diasParaVencer == null) return { nivel: 'desconhecido', cor: 'cinza' };
  if (diasParaVencer < 0) return { nivel: 'vencido', cor: 'vermelho' };
  if (diasParaVencer <= 7) return { nivel: 'critico', cor: 'vermelho' };
  if (diasParaVencer <= 30) return { nivel: 'atencao', cor: 'amarelo' };
  if (diasParaVencer <= 90) return { nivel: 'observar', cor: 'azul' };
  return { nivel: 'ok', cor: 'verde' };
}
