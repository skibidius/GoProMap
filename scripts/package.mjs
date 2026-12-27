import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'

const own = JSON.parse(readFileSync('package.json'))
const licenses = []
const seen = new Set()
function licenseOf(name) {
  if (seen.has(name)) return
  seen.add(name)
  const root = 'node_modules/' + name + '/'
  const pkg = JSON.parse(readFileSync(root + 'package.json'))
  const file = readdirSync(root).find((f) => /^licen[sc]e(\.md|\.txt)?$/i.test(f))
  licenses.push(
    name +
      ' ' +
      pkg.version +
      ' • ' +
      pkg.license +
      '\nhttps://www.npmjs.com/package/' +
      name +
      '/v/' +
      pkg.version +
      (file ? '\n\n' + readFileSync(root + file, 'utf8') : ''),
  )
  for (const dep of Object.keys(pkg.dependencies || {})) licenseOf(dep)
}
for (const dep of Object.keys(own.dependencies)) licenseOf(dep)
writeFileSync('dist/NOTICES.txt', licenses.join('\n\n---------------------------------------\n\n'))
const list = readdirSync('dist', { recursive: true })
  .filter((name) => statSync('dist/' + name).isFile() && name !== 'sw.js')
  .map((name) => name.replaceAll('\\', '/'))
  .sort()
const hash = createHash('sha256')
const worker = readFileSync('scripts/offline.js', 'utf8')
hash.update(worker)
for (const name of list) hash.update(name).update(readFileSync('dist/' + name))
writeFileSync(
  'dist/sw.js',
  worker
    .replace('__VERSION__', hash.digest('hex').slice(0, 16))
    .replace('/* ASSETS */', JSON.stringify(list)),
)
