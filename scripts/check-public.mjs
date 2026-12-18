// Fails the public build if the owner's personal data ended up in dist/.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
const banned = [/GD73\s?M[X]E/i, /65,?9[7]3/, /FG09\s?F[W]J/i, /BX73\s?K[N]S/i, /polo\.jpg/i, /vehicle-quick-reference/i]
const hits = []
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.(js|css|html|json|webmanifest|svg|jpg)$/.test(f) && banned.some((r) => r.test(f) || r.test(readFileSync(p, 'latin1'))) && hits.push(p) } }
walk('dist')
if (hits.length) { console.error('Personal data found in public build:\n' + hits.join('\n')); process.exit(1) }
console.log('Public build is clean.')
