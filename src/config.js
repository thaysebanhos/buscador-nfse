import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const PROJECT_DIR = fileURLToPath(new URL('../', import.meta.url));
config({ path: resolve(PROJECT_DIR, '.env') });

// A instalação local mantém os dados junto do projeto, independentemente do terminal.
process.env.NFSE_DATA_DIR = resolve(PROJECT_DIR, process.env.NFSE_DATA_DIR || 'data');
if (process.env.NFSE_DB_PATH) {
  process.env.NFSE_DB_PATH = resolve(PROJECT_DIR, process.env.NFSE_DB_PATH);
}
if (process.env.NFSE_MASTER_KEY && Buffer.from(process.env.NFSE_MASTER_KEY, 'base64').length !== 32) {
  throw new Error('NFSE_MASTER_KEY inválida no .env. Informe 32 bytes em base64 ou remova a variável para usar a chave local automática.');
}
