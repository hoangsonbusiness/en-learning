import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const file = path.join(path.dirname(require.resolve('mysql2/package.json')), 'lib/base/connection.js');
const source = readFileSync(file, 'utf8');
const marker = 'host: this.config.host, // vstep: verify IP identity without sending IP SNI';
const needle = '        socket: this.stream,\n        servername,';
if (!source.includes(marker)) {
  if (!source.includes(needle)) throw new Error('mysql2 TLS implementation changed; review IP hostname verification patch.');
  writeFileSync(file, source.replace(needle, '        socket: this.stream,\n        ' + marker + '\n        servername,'));
}
console.log('mysql2 TLS IP identity verification patch applied.');
