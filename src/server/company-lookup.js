export const ADDRESS_FIELDS = ['logradouro','numero','complemento','bairro','municipio','uf','cep'];
export function normalizeAddress(input={}) {
  if (!input || typeof input!=='object' || Array.isArray(input)) throw new Error('Endereço inválido.');
  return Object.fromEntries(ADDRESS_FIELDS.map(key=> {
    const value=String(input[key] ?? '').trim();
    if(value.length>200 || /[<>\x00-\x1f]/.test(value)) throw new Error('Campo de endereço inválido: '+key);
    return [key,value];
  }));
}
export async function lookupCompany(cnpj, fetcher=fetch) {
  if (!/^\d{14}$/.test(cnpj)) throw new Error('Informe um CNPJ de 14 dígitos.');
  const response=await fetcher('https://minhareceita.org/'+cnpj,{signal:AbortSignal.timeout(10000),redirect:'error',headers:{Accept:'application/json'}});
  if (!response.ok) throw new Error(response.status===404 ? 'CNPJ não encontrado na Minha Receita. Complete os campos manualmente.' : 'Consulta indisponível na Minha Receita. Tente novamente ou complete os campos manualmente.');
  const data=await response.json();
  if (String(data.cnpj||'').replace(/\D/g,'')!==cnpj) throw new Error('A consulta retornou outro CNPJ. Preencha os dados manualmente.');
  return {cnpj, razao:String(data.razao_social||'').slice(0,200), endereco:normalizeAddress({...data,logradouro:[data.descricao_tipo_de_logradouro,data.logradouro].filter(Boolean).join(' ')}), fonte:'Minha Receita'};
}
