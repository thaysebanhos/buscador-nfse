import { resolve, relative, isAbsolute } from 'node:path';
import { realpathSync, readFileSync } from 'node:fs';

export class InputError extends Error { constructor(message,status=400) { super(message);this.status=status; } }
export function safeSegment(value) {
  const text=String(value);
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(text)) throw new InputError('Identificador de arquivo inválido.');
  return text;
}
export function safeDataRead(path, root, encoding='utf8') {
  const target=realpathSync(resolve(path)), base=realpathSync(resolve(root));
  const rel=relative(base,target);
  if (rel==='..' || rel.startsWith('..\\') || rel.startsWith('../') || isAbsolute(rel)) throw new InputError('Arquivo fora da pasta de dados.');
  return readFileSync(target,encoding);
}
export function decodePfx(input, password) {
  if (typeof password!=='string' || password.length<1 || password.length>1024) throw new InputError('Senha do certificado inválida.');
  if (typeof input!=='string' || input.length>1398104 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input)) throw new InputError('Certificado inválido. Use um A1 de até 1 MB.');
  const buffer=Buffer.from(input,'base64');
  if(buffer.length<100 || buffer.length>1048576) throw new InputError('Certificado inválido. Use um A1 de até 1 MB.');
  return buffer;
}
export function assertPortalUrl(url, host) {
  if(url.protocol!=='https:' || url.hostname!==host || (url.port && url.port!=='443') || url.username || url.password) throw new InputError('Redirecionamento fora do portal autorizado bloqueado.');
}
export function limitWindow(max,windowMs) {
  let since=0,count=0;
  return () => { if(Date.now()-since>=windowMs){since=Date.now();count=0;} return ++count<=max; };
}
