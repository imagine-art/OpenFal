import { writeFileSync } from 'node:fs';

const [text, out] = process.argv.slice(2);
writeFileSync(out, `${text.toUpperCase()}\n`);
