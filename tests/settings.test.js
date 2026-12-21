import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSettingsStore, DEFAULT_SETTINGS, validateSettings } from '../src/server/settings.js';

test('identidade persiste ao reabrir banco e atualização do menu preserva a marca', () => {
  const dir=mkdtempSync(join(tmpdir(),'nfse-settings-'));
  let db;
  try {
    db=new Database(join(dir,'test.db'));
    const store=createSettingsStore(db);
    assert.deepEqual(store.read(),DEFAULT_SETTINGS);
    store.update({name:'Escritório Almeida',primary:'#246854',fontSize:'large',tableHeight:600});
    store.update({sidebarCollapsed:true});
    assert.throws(()=>store.update({name:'Não salvar',accent:'invalid'}));
    db.close();
    db=new Database(join(dir,'test.db'));
    const settings=createSettingsStore(db).read();
    assert.equal(settings.name,'Escritório Almeida');
    assert.equal(settings.primary,'#246854');
    assert.equal(settings.sidebarCollapsed,true);
    assert.equal(settings.fontSize,'large');
    assert.equal(settings.tableHeight,600);
    assert.equal(settings.accent,DEFAULT_SETTINGS.accent);
  } finally { if(db?.open) db.close(); rmSync(dir,{recursive:true,force:true}); }
});

test('rejeita HTML, cores inválidas, opções fora da lista e chaves desconhecidas', () => {
  for(const value of [null,[],{name:' '},{name:'x'.repeat(61)},{name:'<script>'},{primary:'red'},{accent:'#fff'},{fontSize:'huge'},{density:'invalid'},{tableHeight:100000},{sidebarCollapsed:'true'},{NFSE_MASTER_KEY:'secret'}]) {
    assert.throws(()=>validateSettings(value));
  }
});
