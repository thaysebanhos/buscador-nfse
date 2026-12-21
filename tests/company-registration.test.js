import { test } from 'node:test';
import assert from 'node:assert/strict';
import forge from 'node-forge';
import { inspecionarPfx } from '../src/crypto/cert-info.js';
import { lookupCompany, normalizeAddress } from '../src/server/company-lookup.js';

function fixture() {
  const keys=forge.pki.rsa.generateKeyPair(1024);
  const cert=forge.pki.createCertificate();cert.publicKey=keys.publicKey;cert.serialNumber='01';
  cert.validity.notBefore=new Date('2026-01-01');cert.validity.notAfter=new Date('2030-01-01');
  cert.setSubject([{name:'commonName',value:'EMPRESA TESTE:19131243000197'},{name:'localityName',value:'Sao Paulo'},{name:'stateOrProvinceName',value:'SP'}]);
  cert.setIssuer([{name:'commonName',value:'AC TESTE'}]);cert.sign(keys.privateKey);
  const p12=forge.pkcs12.toPkcs12Asn1(keys.privateKey,[cert],'senha-teste',{algorithm:'3des'});
  return Buffer.from(forge.asn1.toDer(p12).getBytes(),'binary');
}
test('A1 extrai CNPJ, razão e localidade; rejeita senha incorreta',async()=>{
  const pfx=fixture();const info=await inspecionarPfx(pfx,'senha-teste');
  assert.equal(info.cnpjCpf,'19131243000197');assert.equal(info.razao,'EMPRESA TESTE');assert.equal(info.endereco.uf,'SP');
  await assert.rejects(()=>inspecionarPfx(pfx,'incorreta'));
});
test('Minha Receita recebe apenas CNPJ e normaliza endereço completo',async()=>{
  const company=await lookupCompany('19131243000197',async(url,options)=>{
    assert.equal(url,'https://minhareceita.org/19131243000197');assert.equal(options.body,undefined);
    return {ok:true,json:async()=>({cnpj:'19131243000197',razao_social:'EXEMPLO',descricao_tipo_de_logradouro:'RUA',logradouro:'TESTE',numero:'10',complemento:'SALA 2',bairro:'CENTRO',municipio:'SAO PAULO',uf:'SP',cep:'01001000'})};
  });
  assert.equal(company.endereco.logradouro,'RUA TESTE');assert.equal(company.endereco.complemento,'SALA 2');assert.equal(company.endereco.cep,'01001000');
});
test('falhas externas e dados inválidos não são aceitos como cadastro',async()=>{
  await assert.rejects(()=>lookupCompany('123'));
  await assert.rejects(()=>lookupCompany('19131243000197',async()=>({ok:false,status:404})),/não encontrado/);
  await assert.rejects(()=>lookupCompany('19131243000197',async()=>({ok:true,json:async()=>({cnpj:'00000000000000'})})),/outro CNPJ/);
  assert.throws(()=>normalizeAddress({logradouro:'<script>'}));
});
