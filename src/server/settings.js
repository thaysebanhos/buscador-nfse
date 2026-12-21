export const DEFAULT_SETTINGS = Object.freeze({
  name: 'Buscador NFS-e', subtitle: 'Gestão de notas de serviço', initials: 'NF',
  primary: '#1e3a8a', accent: '#f97316', background: '#f8fafc',
  fontSize: 'normal', density: 'comfortable', tableHeight: 440, sidebarCollapsed: false,
});

export function validateSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Configurações inválidas.');
  const result = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(DEFAULT_SETTINGS, key)) throw new Error('Configuração desconhecida: ' + key);
    if (['name', 'subtitle', 'initials'].includes(key)) {
      const max = { name: 60, subtitle: 90, initials: 3 }[key];
      if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\x00-\x1f<>]/.test(value))
        throw new Error('Preencha ' + ({name:'o nome (até 60 caracteres)',subtitle:'a descrição (até 90 caracteres)',initials:'a sigla (até 3 caracteres)'}[key]) + '.');
      result[key] = value.trim();
    } else if (['primary', 'accent', 'background'].includes(key)) {
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Use cores no formato #RRGGBB.');
      result[key] = value.toLowerCase();
    } else if (key === 'fontSize') {
      if (!['normal', 'large'].includes(value)) throw new Error('Tamanho do texto inválido.');
      result[key] = value;
    } else if (key === 'density') {
      if (!['comfortable', 'compact'].includes(value)) throw new Error('Espaçamento inválido.');
      result[key] = value;
    } else if (key === 'tableHeight') {
      if (![320, 440, 600].includes(value)) throw new Error('Altura de tabela inválida.');
      result[key] = value;
    } else {
      if (typeof value !== 'boolean') throw new Error('Estado do menu inválido.');
      result[key] = value;
    }
  }
  return result;
}

export function createSettingsStore(db) {
  db.exec('CREATE TABLE IF NOT EXISTS app_settings (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL)');
  const read = () => ({ ...DEFAULT_SETTINGS, ...JSON.parse(db.prepare('SELECT value FROM app_settings WHERE id = 1').get()?.value || '{}') });
  const update = db.transaction(input => {
    const settings = { ...read(), ...validateSettings(input) };
    db.prepare('INSERT INTO app_settings (id, value) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value').run(JSON.stringify(settings));
    return settings;
  });
  return { read, update };
}
