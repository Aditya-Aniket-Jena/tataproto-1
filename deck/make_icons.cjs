// Rasterises the Lucide icons the deck uses (ISC licence, already in node_modules via lucide-react) to PNGs.
// Each icon is written twice: white (for blue circles) and navy (for light panels), 256 px, transparent.
//   node deck/make_icons.cjs
const fs = require('fs')
const path = require('path')
const {chromium} = require(path.join(__dirname, '..', 'node_modules', 'playwright-core'))

const SRC = path.join(__dirname, '..', 'node_modules', 'lucide-react', 'dist', 'esm', 'icons')
const OUT = path.join(__dirname, 'assets', 'icons')
const NAMES = `zap thermometer box package activity radar shield-check cpu battery-charging sliders-horizontal play
  list-checks git-compare scale trophy fingerprint file-search monitor server database code layers file-json gauge
  timer flame fan wind clock weight ruler coins triangle-alert circle-check circle-x target rocket flask-conical users
  github video file-text chart-column workflow network microscope sun bike lightbulb link boxes hard-drive
  circuit-board scan-search sigma file-check-2 shield-alert route chart-spline test-tube-diagonal bot thermometer-sun
  plug-zap blocks`.split(/\s+/).filter(Boolean)
const COLOURS = {white: '#FFFFFF', navy: '#0D4FA8'}

function nodes(name) {
  const js = fs.readFileSync(path.join(SRC, name + '.js'), 'utf8')
  const m = js.match(/createLucideIcon\("[^"]+",\s*(\[[\s\S]*?\])\);/)
  if (!m) throw new Error('cannot parse ' + name)
  // The array is plain data: [["path", {d: "...", key: "..."}], ...]
  return JSON.parse(m[1].replace(/([{,]\s*)([A-Za-z][\w-]*)\s*:/g, '$1"$2":'))
}

function svg(name, colour) {
  const body = nodes(name).map(([tag, attrs]) => {
    const a = Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')
    return `<${tag} ${a}/>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 24 24" fill="none" ` +
    `stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
}

;(async () => {
  fs.mkdirSync(OUT, {recursive: true})
  const browser = await chromium.launch()
  const page = await browser.newPage({viewport: {width: 256, height: 256}})
  for (const name of NAMES) {
    for (const [cname, colour] of Object.entries(COLOURS)) {
      await page.setContent(`<html><body style="margin:0;background:transparent">${svg(name, colour)}</body></html>`)
      await page.locator('svg').screenshot({path: path.join(OUT, `${name}-${cname}.png`), omitBackground: true})
    }
  }
  await browser.close()
  console.log(`wrote ${NAMES.length * 2} icons to ${OUT}`)
})()
