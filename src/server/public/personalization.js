(() => {
  let saved;
  let defaults;
  let loadError = '';
  let dirty = false;
  const root = document.documentElement;
  const byId = id => document.getElementById(id);
  const ink = color => {
    const rgb = color.match(/[0-9a-f]{2}/gi).map(n => parseInt(n,16) / 255).map(n => n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4);
    const l = rgb[0]*.2126 + rgb[1]*.7152 + rgb[2]*.0722;
    return (l+.05)/.05 >= 1.05/(l+.05) ? '#000000' : '#ffffff';
  };
  const mix = (color, target, ratio) => '#' + [1,3,5].map(i => Math.round(parseInt(color.slice(i,i+2),16)*(1-ratio)+target*ratio).toString(16).padStart(2,'0')).join('');
  async function api(method='GET', values) {
    const response = await fetch('/api/configuracoes', { method, headers:{'Content-Type':'application/json'}, ...(values ? {body:JSON.stringify(values)} : {}) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Não foi possível salvar.');
    return body;
  }
  function collapsed(value) {
    document.body.classList.toggle('sidebar-collapsed', value);
    const button = byId('toggleSidebar');
    button.setAttribute('aria-expanded', String(!value));
    button.setAttribute('aria-label', value ? 'Expandir menu' : 'Recolher menu');
    button.title = value ? 'Expandir menu' : 'Recolher menu';
  }
  function apply(s) {
    root.style.setProperty('--azul-900', mix(s.primary,0,.25));
    root.style.setProperty('--azul-800', s.primary);
    root.style.setProperty('--azul-700', s.primary);
    root.style.setProperty('--azul-50', mix(s.primary,255,.93));
    root.style.setProperty('--laranja-500', s.accent);
    root.style.setProperty('--laranja-600', mix(s.accent,0,.15));
    root.style.setProperty('--laranja-50', mix(s.accent,255,.93));
    root.style.setProperty('--page-background', s.background);
    root.style.setProperty('--page-ink', ink(s.background));
    root.style.setProperty('--readable-primary', ink(s.primary) === '#ffffff' ? s.primary : mix(s.primary,0,.65));
    root.style.setProperty('--readable-accent', ink(s.accent) === '#ffffff' ? s.accent : mix(s.accent,0,.65));
    root.style.setProperty('--brand-ink', ink(s.primary));
    root.style.setProperty('--primary-button-ink', ink(s.primary));
    root.style.setProperty('--accent-ink', ink(s.accent));
    root.style.setProperty('--table-height', s.tableHeight+'px');
    document.body.dataset.fontSize = s.fontSize;
    document.body.dataset.density = s.density;
    document.querySelector('.sidebar-brand-text strong').textContent = s.name;
    document.querySelector('.sidebar-brand-text small').textContent = s.subtitle;
    document.querySelector('.sidebar-logo').textContent = s.initials;
    document.querySelector('.sidebar-footer > div').textContent = s.name;
    document.title = s.name + ' · NFS-e';
    document.querySelector('#dlgOnboarding h2').textContent = 'Bem-vindo ao ' + s.name;
    document.querySelector('.onboard-logo').textContent = s.initials;
    byId('btnAjuda').title = 'Como usar ' + s.name;
    const icon = document.querySelector('link[rel="icon"]');
    icon.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="'+s.primary+'"/><path d="M20 18h24v28H20zM25 25h14M25 32h14M25 39h9" fill="none" stroke="'+ink(s.primary)+'" stroke-width="3"/></svg>');
    collapsed(s.sidebarCollapsed);
  }
  function wrapTables() {
    document.querySelectorAll('#main table').forEach(table => {
      if (table.parentElement.classList.contains('table-scroll')) return;
      const wrapper = document.createElement('div');
      wrapper.className = 'table-scroll'; wrapper.tabIndex = 0; wrapper.setAttribute('role','region');
      wrapper.setAttribute('aria-label', (table.closest('.card')?.querySelector('h2')?.textContent || 'Tabela de dados') + ' — área com rolagem');
      table.before(wrapper); wrapper.append(table);
    });
  }
  function readForm(form) {
    const result = Object.fromEntries(new FormData(form));
    result.tableHeight = Number(result.tableHeight);
    result.sidebarCollapsed = form.elements.sidebarCollapsed.checked;
    return result;
  }
  function preview(s) {
    byId('previewName').textContent = s.name || 'Nome do sistema';
    byId('previewSubtitle').textContent = s.subtitle || 'Descrição do cliente';
    byId('previewInitials').textContent = s.initials || 'NF';
    byId('previewBrand').style.background = s.primary;
    byId('previewBrand').style.color = ink(s.primary);
    for (const id of ['previewInitials','previewButton']) { byId(id).style.background=s.accent; byId(id).style.color=ink(s.accent); }
    byId('previewContent').style.background = s.background;
    for (const key of ['primary','accent','background']) byId(key+'Value').textContent = s[key].toUpperCase();
  }
  async function render(main) {
    if (!saved) {
      main.innerHTML = '<div class="settings-section"><h1>Configurações indisponíveis</h1><p id="settingsLoadError"></p><button class="btn" id="retrySettings">Tentar novamente</button></div>';
      byId('settingsLoadError').textContent = loadError;
      byId('retrySettings').onclick = () => location.reload(); return;
    }
    dirty = false;
    main.innerHTML = `<div class="page-head"><div><h1>Configurações</h1><p>A identidade do seu escritório, em todas as telas.</p></div><span class="settings-hint">Salvas neste computador</span></div>
    <form id="settingsForm"><div class="settings-layout"><div>
      <section class="settings-section"><h2>Identidade do cliente</h2><p>Defina como o sistema aparece no menu e na aba do navegador.</p><div class="settings-fields">
        <div class="field wide"><label for="settingName">Nome do sistema</label><input id="settingName" name="name" maxlength="60" required autocomplete="organization"><small>Até 60 caracteres.</small></div>
        <div class="field wide"><label for="settingSubtitle">Descrição</label><input id="settingSubtitle" name="subtitle" maxlength="90" required><small>Ex.: Gestão fiscal · Escritório Almeida.</small></div>
        <div class="field"><label for="settingInitials">Sigla da marca</label><input id="settingInitials" name="initials" maxlength="3" required><small>Até 3 letras ou números.</small></div>
      </div></section>
      <section class="settings-section"><h2>Cores da marca</h2><p>Escolha as cores. O contraste dos textos sobre os botões e o menu é ajustado automaticamente.</p><div class="settings-fields">
        <div class="field"><label for="settingPrimary">Cor principal</label><div class="color-control"><input type="color" id="settingPrimary" name="primary"><output id="primaryValue"></output></div></div>
        <div class="field"><label for="settingAccent">Cor de destaque</label><div class="color-control"><input type="color" id="settingAccent" name="accent"><output id="accentValue"></output></div></div>
        <div class="field"><label for="settingBackground">Fundo das páginas</label><div class="color-control"><input type="color" id="settingBackground" name="background"><output id="backgroundValue"></output></div></div>
      </div></section>
      <section class="settings-section"><h2>Leitura e navegação</h2><p>Ajuste o espaço de trabalho. Tabelas extensas têm rolagem própria e cabeçalhos fixos.</p><div class="settings-fields">
        <div class="field"><label for="settingFont">Tamanho do texto</label><select id="settingFont" name="fontSize"><option value="normal">Padrão</option><option value="large">Maior</option></select></div>
        <div class="field"><label for="settingDensity">Espaçamento das tabelas</label><select id="settingDensity" name="density"><option value="comfortable">Confortável</option><option value="compact">Compacto</option></select></div>
        <div class="field wide"><label for="settingHeight">Altura máxima das tabelas</label><select id="settingHeight" name="tableHeight"><option value="320">Menor · 320 px</option><option value="440">Padrão · 440 px</option><option value="600">Maior · 600 px</option></select></div>
        <div class="wide"><label><input type="checkbox" name="sidebarCollapsed"> Iniciar com o menu recolhido</label><p class="settings-hint">O botão ☰ permite expandir e recolher o menu a qualquer momento.</p></div>
      </div></section>
    </div><aside class="settings-preview" aria-label="Prévia da identidade"><header>Prévia da identidade</header><div class="preview-brand" id="previewBrand"><div class="preview-logo" id="previewInitials"></div><div><strong id="previewName"></strong><small id="previewSubtitle"></small></div></div><div class="preview-content" id="previewContent"><div class="preview-card"><p>DOCUMENTOS DO MÊS</p><strong>128</strong><p style="margin-top:10px">Exemplo ilustrativo</p></div><span class="preview-button" id="previewButton">Buscar notas</span></div><div class="settings-note">As alterações serão aplicadas ao salvar. Os documentos fiscais e os dados das empresas permanecem preservados.</div></aside></div>
    <div class="settings-actions"><span id="settingsStatus" class="settings-status" role="status" aria-live="polite">Nenhuma alteração pendente.</span><button type="button" class="btn outline" id="resetSettings">Restaurar padrão</button><button type="button" class="btn outline" id="undoSettings">Descartar</button><button type="submit" class="btn azul" id="saveSettings">Salvar configurações</button></div></form>`;
    const form = byId('settingsForm');
    const fill = s => { for (const [key,value] of Object.entries(s)) { if (key==='sidebarCollapsed') form.elements[key].checked=value; else form.elements[key].value=value; } preview(s); };
    fill(saved);
    const message = (text, error=false) => { byId('settingsStatus').textContent=text; byId('settingsStatus').classList.toggle('error',error); };
    form.oninput = () => { dirty=true; preview(readForm(form)); message('Alterações ainda não salvas.'); };
    byId('undoSettings').onclick = () => { fill(saved); dirty=false; message('Alterações descartadas.'); };
    byId('resetSettings').onclick = () => { fill(defaults); dirty=true; message('Padrão carregado na prévia. Clique em Salvar para aplicar.'); };
    form.onsubmit = async event => {
      event.preventDefault();
      const values = readForm(form);
      const controls = [...form.querySelectorAll('input,select,button')];
      controls.forEach(el => el.disabled=true);
      message('Salvando configurações…');
      try { saved=(await api('PUT',values)).settings; apply(saved); dirty=false; message('Configurações salvas. Serão mantidas ao reabrir o sistema.'); }
      catch(error) { message(error.message,true); }
      finally { controls.forEach(el => el.disabled=false); }
    };
  }
  window.personalization = { render };
  const help = byId('btnAjuda');
  document.querySelector('.sidebar').insertBefore(help, document.querySelector('.sidebar-footer'));
  window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue=''; } });
  document.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (dirty && link && link.hash && link.hash !== location.hash) {
      if (!window.confirm('Há alterações não salvas. Deseja sair e descartá-las?')) { event.preventDefault(); event.stopImmediatePropagation(); }
      else dirty=false;
    }
  }, true);
  document.querySelectorAll('.nav-item').forEach(link => {
    const textNodes = [...link.childNodes].filter(node => node.nodeType===Node.TEXT_NODE);
    const label = textNodes.map(node=>node.textContent).join('').trim();
    const span = document.createElement('span'); span.className='nav-label'; span.textContent=label;
    textNodes.forEach(node=>node.remove()); link.append(span); link.title=label; link.setAttribute('aria-label',label); link.href='#/'+link.dataset.route;
  });
  byId('toggleSidebar').onclick = async () => {
    if (!saved) return;
    const button=byId('toggleSidebar'); button.disabled=true;
    try { saved=(await api('PUT',{sidebarCollapsed:!document.body.classList.contains('sidebar-collapsed')})).settings; collapsed(saved.sidebarCollapsed); const field=byId('settingsForm')?.elements.sidebarCollapsed; if(field) field.checked=saved.sidebarCollapsed; }
    catch(error) { window.alert('Não foi possível salvar o estado do menu: '+error.message); }
    finally { button.disabled=false; }
  };
  new MutationObserver(wrapTables).observe(byId('main'), {childList:true,subtree:true});
  (async () => {
    try { const result=await api(); saved=result.settings; defaults=result.defaults; apply(saved); }
    catch(error) { loadError='Não foi possível carregar as preferências. '+error.message; }
    window.dispatchEvent(new Event('personalization-ready'));
  })();
})();
