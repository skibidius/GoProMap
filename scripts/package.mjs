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
  .filter((name) => statSync('dist/' + name).isFile() && !['sw.js', 'release.json'].includes(name))
  .map((name) => name.replaceAll('\\', '/'))
  .sort()
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const worker = readFileSync('scripts/offline.js', 'utf8')
const files = Object.fromEntries(list.map((name) => [name, digest(readFileSync('dist/' + name))]))
const id = digest(worker + JSON.stringify(files)).slice(0, 16)
const html = readFileSync('dist/index.html', 'utf8').replace('__EDITOR_BUILD__', id)
writeFileSync('dist/index.html', html)
files['index.html'] = digest(html)
writeFileSync('dist/release.json', JSON.stringify({ id, version: own.version }))
writeFileSync('dist/sw.js', worker.replace('__VERSION__', id).replace('__FILES__', JSON.stringify(files)))
