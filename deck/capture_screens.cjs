// Captures the pitch-deck screenshots from a running VoltTwin Studio at 2x device scale.
// Run it against a fresh data folder so the canonical presets show:
//   VOLTTWIN_DATA_DIR=/tmp/deck-data .venv/bin/python -m uvicorn services.api.main:app --port 8771
//   VOLTTWIN_URL=http://127.0.0.1:8771 node deck/capture_screens.cjs
// Writes PNGs plus annotations.json (callout target boxes, in CSS px of each capture) to deck/assets/screens/.
const fs = require('fs')
const path = require('path')
const {chromium} = require(path.join(__dirname, '..', 'node_modules', 'playwright-core'))

const BASE = process.env.VOLTTWIN_URL || 'http://127.0.0.1:8771'
const OUT = path.join(__dirname, 'assets', 'screens')
fs.mkdirSync(OUT, {recursive: true})
const notes = {}
const errors = []

const box = async (locator) => {
  try { return await locator.first().boundingBox({timeout: 4000}) } catch { return null }
}
const rel = (b, clip) => (b ? [b.x - clip.x, b.y - clip.y, b.width, b.height].map(v => Math.round(v * 10) / 10) : null)

async function shot(page, name, clip, targets) {
  const file = name + '.png'
  await page.screenshot({path: path.join(OUT, file), clip})
  const boxes = {}
  for (const [key, locator] of Object.entries(targets || {})) boxes[key] = rel(await box(locator), clip)
  notes[name] = {file, w: clip.width, h: clip.height, boxes}
  console.log('captured', file, Math.round(clip.width), 'x', Math.round(clip.height), 'css px')
}

const viewportClip = {x: 0, y: 0, width: 1440, height: 900}
const around = (boxes, pad, page) => {
  const xs = boxes.map(b => b.x), ys = boxes.map(b => b.y)
  const x2 = boxes.map(b => b.x + b.width), y2 = boxes.map(b => b.y + b.height)
  const x = Math.max(0, Math.min(...xs) - pad), y = Math.max(0, Math.min(...ys) - pad)
  return {x, y, width: Math.min(1440, Math.max(...x2) + pad) - x, height: Math.min(900, Math.max(...y2) + pad) - y}
}

;(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true})
  const context = await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 2, colorScheme: 'light', acceptDownloads: true})
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror', e => errors.push('page: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })

  // S5 · Home hero with the module exploded (hover state).
  await page.goto(BASE + '/')
  await page.getByRole('heading', {level: 1}).waitFor()
  await page.waitForTimeout(5200)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.locator('.bm-plate > svg').hover()
  await page.waitForTimeout(1800)
  const hero = await box(page.locator('.hm-figure'))
  await shot(page, 's5_home_hero', {x: hero.x, y: hero.y, width: hero.width, height: hero.height})
  await page.mouse.move(4, 300)
  await page.waitForTimeout(900)
  await shot(page, 's5_home_full', viewportClip)

  // S1 · Workbench with the passive baseline active.
  await page.goto(BASE + '/#workbench')
  await page.getByText('Solver online', {exact: true}).waitFor()
  const variants = page.locator('.wb-pane-section').filter({hasText: 'Design variants'})
  await page.locator('[data-project-id="baseline"]').click()
  await page.waitForTimeout(3500)
  await page.mouse.move(1430, 890)
  await page.waitForTimeout(600)
  await shot(page, 's1_workbench', viewportClip, {
    variants: variants,
    inspector: page.getByText('Module configuration', {exact: true}).locator('xpath=..'),
    cellmodel: page.getByText('Cell model', {exact: true}).locator('xpath=..'),
    summary: page.getByText('Nominal voltage', {exact: true}).locator('xpath=../..'),
    editor: page.getByLabel('Interactive 3D module editor'),
    run: page.locator('.wb-run'),
    tools: page.getByLabel('Viewport tools'),
  })

  // S2 · Run the baseline, then the per-cell map and controller timeline at the end of charge.
  await page.locator('.wb-run').click()
  const analysis = page.getByRole('region', {name: 'Simulation analysis'})
  const slider = analysis.getByRole('slider', {name: 'Recorded time'})
  await slider.waitFor({timeout: 240000})
  await page.waitForTimeout(1200)
  await slider.focus()
  await page.keyboard.press('End')
  await page.waitForTimeout(800)
  const map = analysis.getByRole('region', {name: 'Cell temperature by position'})
  const timeline = analysis.getByRole('region', {name: 'Controller timeline'})
  await map.evaluate(el => el.scrollIntoView({block: 'start'}))
  await page.evaluate(() => window.scrollBy(0, -16))
  await page.mouse.move(1430, 890)
  await page.waitForTimeout(800)
  const s2 = around([await box(map), await box(timeline)], 10)
  await shot(page, 's2_results_cells', s2, {
    map: map,
    hottest: map.locator('circle[stroke="#173b45"]'),
    timeline: timeline,
  })
  // Overview top (summary cards plus the first charts) for the annexure.
  await analysis.evaluate(el => el.scrollIntoView({block: 'start'}))
  await page.waitForTimeout(600)
  await shot(page, 's2b_results_overview', viewportClip)

  // S6 · Validation tab (recomputed audits) for the annexure.
  try {
    await analysis.getByRole('tab', {name: 'Validation'}).click()
    await page.waitForTimeout(1500)
    const benchmark = page.getByRole('button', {name: /benchmark/i})
    if (await benchmark.count()) { await benchmark.first().click(); await page.waitForTimeout(6000) }
    await analysis.evaluate(el => el.scrollIntoView({block: 'start'}))
    await page.waitForTimeout(600)
    await shot(page, 's6_validation', viewportClip)
    await analysis.getByRole('tab', {name: 'Overview'}).click()
  } catch (e) { errors.push('validation capture: ' + e.message) }

  // S3 · Compare the three proposal designs.
  const nav = name => page.getByRole('navigation', {name: 'Workspace navigation'}).getByRole('button', {name, exact: true}).click()
  await nav('Compare')
  const comparison = page.getByRole('region', {name: 'Design comparison'})
  await comparison.getByRole('button', {name: 'Run comparison'}).click()
  await page.getByTestId('decision-charts').waitFor({timeout: 300000})
  await page.waitForTimeout(1500)
  const rec = page.getByTestId('recommendation')
  const radar = page.getByTestId('tradeoff-radar')
  const margins = page.getByTestId('requirement-margins')
  await rec.evaluate(el => el.scrollIntoView({block: 'start'}))
  await page.evaluate(() => window.scrollBy(0, -14))
  await page.mouse.move(1430, 890)
  await page.waitForTimeout(900)
  const s3 = around([await box(rec), await box(radar), await box(margins)], 10)
  await shot(page, 's3_compare', s3, {
    recommendation: rec,
    radar: radar,
    margins: margins,
    marginsCharge: margins.getByText('Charge time', {exact: false}),
    marginsMass: margins.getByText('Module mass', {exact: false}),
  })
  const indicators = page.locator('.vr-pane').filter({has: page.getByRole('heading', {name: 'Design indicators'})})
  await indicators.evaluate(el => el.scrollIntoView({block: 'start'}))
  await page.waitForTimeout(700)
  await shot(page, 's3b_compare_indicators', viewportClip, {indicators})

  // S4 · Export the comparison report (real download) and capture its run evidence.
  const [download] = await Promise.all([
    page.waitForEvent('download', {timeout: 60000}),
    page.getByRole('button', {name: 'Export report'}).click(),
  ])
  const reportPath = path.join(OUT, 'comparison_report.html')
  await download.saveAs(reportPath)
  const report = await context.newPage()
  await report.goto('file://' + reportPath)
  await report.waitForTimeout(1200)
  const designHash = report.getByText('Design hash', {exact: true}).first()
  const sectionTable = designHash.locator('xpath=ancestor::table[1]')
  await sectionTable.evaluate(el => el.scrollIntoView({block: 'center'}))
  await report.waitForTimeout(500)
  const tb = await box(sectionTable)
  const s4 = {x: Math.max(0, tb.x - 24), y: Math.max(0, tb.y - 64), width: Math.min(1440, tb.width + 48), height: Math.min(900, tb.height + 96)}
  await shot(report, 's4_report_hashes', s4, {
    job: report.getByText('Job / revision', {exact: true}),
    designHash: designHash,
    scenarioHash: report.getByText('Scenario hash', {exact: true}),
  })
  await report.evaluate(() => window.scrollTo(0, 0))
  await report.waitForTimeout(400)
  await shot(report, 's4b_report_top', viewportClip)
  await report.close()

  // S4c · Traceability tab: requirement → component → assumption → evidence.
  await nav('Traceability')
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.mouse.move(1430, 890)
  await page.waitForTimeout(500)
  await shot(page, 's4c_traceability', viewportClip, {
    evidence: page.locator('.vr-pane').filter({has: page.getByRole('heading', {name: 'Requirement evidence'})}),
    run: page.getByText('Run / samples', {exact: true}).locator('xpath=..'),
    csv: page.getByText('Download run CSV', {exact: true}),
  })

  fs.writeFileSync(path.join(OUT, 'annotations.json'), JSON.stringify({base: BASE, scale: 2, captured: new Date().toISOString(), shots: notes, errors}, null, 1))
  console.log('ERRORS', JSON.stringify(errors))
  await browser.close()
})().catch(e => { console.error('FAILED', e); process.exit(1) })
