(() => {
  const $=id=>document.getElementById(id);
  const form=$('frmCadastrar'), body=form.querySelector('.dlg-body'), file=$('inpPfx'), password=$('inpSenha');
  let revision=0, pending=false, inspected=false, lookupRevision=0;
  const fields={logradouro:'regStreet',numero:'regNumber',complemento:'regExtra',bairro:'regDistrict',cep:'regZip',municipio:'inpMunicipio',uf:'inpUF'};
  const intro=document.createElement('section');
  intro.className='certificate-import';
  intro.innerHTML='<h4>1. Importe o certificado A1</h4><div id="certificateDrop" class="certificate-drop"><strong>Arraste o certificado aqui</strong><span>ou selecione um arquivo .pfx ou .p12 · até 1 MB</span></div><p id="certificateStatus" role="status" aria-live="polite">Selecione o arquivo e informe a senha para preencher os dados.</p><button type="button" class="btn outline" id="inspectCertificate">Ler certificado e preencher</button><p class="settings-hint">O certificado e a senha são lidos apenas neste computador. Quando faltarem dados, somente o CNPJ será consultado na Minha Receita.</p>';
  body.prepend(intro);
  $('certificateDrop').append(file.closest('.field'));
  intro.insertBefore(password.closest('.field'),$('certificateStatus'));
  const addressSection=document.createElement('section');
  addressSection.innerHTML='<h4>Endereço da empresa</h4><div class="settings-fields">'+[['regStreet','Logradouro'],['regNumber','Número'],['regExtra','Complemento'],['regDistrict','Bairro'],['regZip','CEP']].map(([id,label])=>'<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" maxlength="200"></div>').join('')+'</div>';
  body.append(addressSection);
  const lookup=document.createElement('button'); lookup.type='button';lookup.className='btn outline sm';lookup.textContent='Consultar dados pelo CNPJ';lookup.id='lookupRegistration';
  $('inpCnpj').closest('.field').append(lookup);
  const message=(text,error=false)=>{ $('certificateStatus').textContent=text; $('certificateStatus').style.color=error?'#b91c1c':'#334155'; };
  const fillAddress=(address={})=>{for(const [key,id] of Object.entries(fields)) if(address[key]) $(id).value=address[key]; $('inpMunicipio').dispatchEvent(new Event('input',{bubbles:true}));};
  const clearCompany=()=>{ $('inpCnpj').value=''; $('inpRazao').value=''; Object.values(fields).forEach(id=>$(id).value=''); };
  async function request(url,options={}) { const res=await fetch(url,options);const data=await res.json();if(!res.ok)throw new Error(data.error||'Consulta indisponível.');return data; }
  async function lookupCompany(token=revision) {
    const cnpj=$('inpCnpj').value.replace(/\D/g,'');
    if(!/^\d{14}$/.test(cnpj)) {message('Informe o CNPJ com 14 dígitos para consultar.',true);return;}
    const lookupToken=++lookupRevision;
    lookup.disabled=true; message('Consultando razão social e endereço na Minha Receita…');
    try {
      const data=await request('/api/cnpj/'+cnpj);
      if(token!==revision || lookupToken!==lookupRevision || $('inpCnpj').value.replace(/\D/g,'')!==cnpj) return;
      if(data.razao) $('inpRazao').value=data.razao;
      fillAddress(data.endereco);
      message('Dados preenchidos pela Minha Receita. Confira o endereço e clique em Cadastrar.');
    } catch(error) {if(token===revision && lookupToken===lookupRevision) message(error.message+' Os dados do certificado foram mantidos; você pode completar os campos.',true);}
    finally {if(lookupToken===lookupRevision) lookup.disabled=false;}
  }
  async function inspect() {
    if(!file.files[0] || !password.value || pending) return;
    const selected=file.files[0];
    if(!/\.(pfx|p12)$/i.test(selected.name)||selected.size>1024*1024) {message('Selecione um certificado .pfx ou .p12 de até 1 MB.',true);return;}
    const token=++revision; inspected=false;pending=true;$('inspectCertificate').disabled=true;$('btnCadastrar').disabled=true;
    message('Lendo o certificado com segurança…');
    try {
      const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(selected);});
      const data=await request('/api/certificado/inspecionar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pfx_b64:base64,senha:password.value})});
      if(token!==revision) return;
      inspected=true;
      $('inpCnpj').value=data.cnpj; $('inpRazao').value=data.razao||''; fillAddress(data.endereco);
      if(!data.cnpj) { message('O certificado não informa um CNPJ reconhecível. Informe o CNPJ e consulte os dados.',true); return; }
      if(data.vencido) {message('Certificado vencido. Os dados foram lidos, mas será necessário um A1 válido para buscar notas.',true);return;}
      const complete=['logradouro','numero','bairro','municipio','uf','cep'].every(key=>data.endereco?.[key]);
      if(!data.razao || !complete) await lookupCompany(token);
      else message('Dados extraídos do certificado. Confira e clique em Cadastrar.');
    } catch(error) {if(token===revision) message(error.message,true);}
    finally {pending=false;$('inspectCertificate').disabled=false;$('btnCadastrar').disabled=false;}
  }
  const drop=$('certificateDrop');
  for(const event of ['dragenter','dragover']) drop.addEventListener(event,e=>{e.preventDefault();drop.classList.add('dragging');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('dragging'));
  drop.addEventListener('drop',event=>{
    event.preventDefault();drop.classList.remove('dragging');
    if(event.dataTransfer.files.length!==1) {message('Arraste apenas um certificado por vez.',true);return;}
    const selected=event.dataTransfer.files[0];
    if(!/\.(pfx|p12)$/i.test(selected.name)||selected.size>1024*1024) {message('Use um arquivo .pfx ou .p12 de até 1 MB.',true);return;}
    file.files=event.dataTransfer.files;file.dispatchEvent(new Event('change',{bubbles:true}));
  });
  file.addEventListener('change',()=>{revision++;lookupRevision++;lookup.disabled=false;inspected=false;clearCompany();message(file.files[0] ? 'Certificado selecionado. Informe a senha para preencher os dados.' : 'Selecione o certificado.'); if(password.value&&!pending) inspect(); else password.focus();});
  password.addEventListener('input',()=>{revision++;inspected=false;});
  password.addEventListener('blur',()=>{if(!inspected)inspect();});
  password.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();inspect();}});
  $('inspectCertificate').onclick=inspect;
  lookup.onclick=()=>lookupCompany();
  form.addEventListener('submit',event=>{if(pending){event.preventDefault();event.stopImmediatePropagation();message('Aguarde a leitura do certificado.');}},true);
  form.addEventListener('reset',()=>{revision++;lookupRevision++;lookup.disabled=false;inspected=false;message('Selecione o arquivo e informe a senha para preencher os dados.');});
  $('dlgCadastrar').addEventListener('close',()=>{revision++;lookupRevision++;password.value='';file.value='';inspected=false;});
  window.companyRegistration={address:()=>Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,$(id).value.trim()]))};
})();
