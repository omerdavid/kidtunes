// Edits the families list. Reads the current JSON from stdin and writes the new JSON to stdout.
// A new code is printed once, on stderr; only its hash is stored.
import { randomInt } from 'node:crypto';
import { text } from 'node:stream/consumers';
import { hashCode } from './app.js';

const [action, name] = process.argv.slice(2);
const fail = message => { console.error(message); process.exit(1); };
const list = JSON.parse((await text(process.stdin)).trim() || '[]');
const exists = list.some(f => f.name === name);

if (action === 'list') {
  for (const f of list) console.log(`${f.name} (${f.searchesPerDay} searches a day)`);
} else if (!name) {
  fail('Give the family name, for example "Cohen family".');
} else if (action === 'add') {
  if (exists) fail(`"${name}" already has a code. Remove it first to make a new one.`);
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join('');
  const code = Array.from({ length: 5 }, group).join('-');
  console.error(`\n  Access code for ${name}: ${code}\n  Save it now. It cannot be shown again.\n`);
  console.log(JSON.stringify([...list, { name, hash: hashCode(code), searchesPerDay: 30 }]));
} else if (action === 'remove') {
  if (!exists) fail(`There is no family called "${name}".`);
  console.log(JSON.stringify(list.filter(f => f.name !== name)));
} else fail('Use list, add or remove.');
