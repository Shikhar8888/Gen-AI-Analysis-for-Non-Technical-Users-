// Give every client route a real entry point on Render's static CDN.
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const source = file => readFile(new URL(file, import.meta.url), 'utf8')
const app = await source('src/App.jsx')
const explorer = await source('src/components/Explorer.jsx')
const html = await source('dist/index.html')
const routes = new Set([
    ...Array.from(app.matchAll(/path=["']\/([a-z-]+)["']/g), match => match[1]),
    ...Array.from(explorer.matchAll(/^\s*'([a-z-]+)': \[/gm), match => match[1]),
])
for (const required of ['demo', 'login', 'forecast', 'what-if', 'snapshot', 'ai-excel-analyzer']) {
    if (!routes.has(required)) throw new Error('Missing route ' + required)
}
for (const route of routes) {
    const folder = new URL('dist/' + route + '/', import.meta.url)
    await mkdir(folder, {recursive: true})
    await writeFile(new URL('index.html', folder), html)
}
console.log('Published ' + routes.size + ' direct routes')
