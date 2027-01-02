import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import lighthouse from 'lighthouse'
import { launch as launchChrome } from 'chrome-launcher'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = join(root, 'docs/accessibility/reports')
const web = process.env.A11Y_WEB_URL ?? 'http://localhost:4321'
const api = process.env.A11Y_API_URL ?? 'http://localhost:8080'
const email = process.env.A11Y_EMAIL ?? 'a11y.audit@example.com'
const password = process.env.A11Y_PASSWORD ?? 'AuditPassw0rd!'
const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']

async function apiJson(path, options = {}) {
  const response = await fetch(`${api}${path}`, options)
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body, headers: response.headers }
}

async function ensureSession() {
  await apiJson('/auth/sign-up', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'a11yaudit', email, password }),
  })
  const signIn = await fetch(`${api}/auth/sign-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!signIn.ok) throw new Error(`sign-in failed: ${signIn.status}`)
  const tokens = await signIn.json()
  const created = await fetch(`${api}/workflows`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${tokens.accessToken}`,
    },
    body: JSON.stringify({ name: 'A11y audit workflow' }),
  })
  const workflow = created.ok ? await created.json() : { id: '' }
  const workflowId = workflow.id ?? workflow.workflow?.id ?? ''
  const auth = { authorization: `Bearer ${tokens.accessToken}`, 'content-type': 'application/json' }
  if (workflowId) {
    await fetch(`${api}/workflows/${workflowId}`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({
        name: 'A11y audit workflow',
        definition: {
          trigger: { id: 'trigger', appId: 'http', triggerKey: 'poll', inputs: { intervalSec: '60' } },
          nodes: [{
            id: 'request',
            type: 'action',
            appId: 'http',
            actionKey: 'request',
            inputs: { method: 'GET', url: `${api}/health` },
          }],
          links: [{ id: 'link-1', from: 'trigger', to: 'request' }],
        },
      }),
    })
  }
  const started = workflowId
    ? await fetch(`${api}/workflows/${workflowId}/run`, { method: 'POST', headers: auth })
    : null
  const startedBody = started?.ok ? await started.json().catch(() => ({})) : {}
  const runsResponse = await fetch(`${api}/runs`, { headers: { authorization: auth.authorization } })
  const runs = runsResponse.ok ? await runsResponse.json() : []
  const listed = Array.isArray(runs) ? runs[0]?.id : runs?.items?.[0]?.id
  return { token: tokens.accessToken, workflowId, runId: startedBody.runId ?? listed ?? '' }
}

async function signInBrowser(page) {
  await page.goto(`${web}/signin`, { waitUntil: 'load' })
  await page.fill('#email', email)
  await page.fill('#password', password)
  await page.click('button[type="submit"]')
  await page.waitForURL('**/workflows', { timeout: 15000 })
}

async function pageChecks(page) {
  return page.evaluate(() => {
    const htmlLang = document.documentElement.getAttribute('lang')
    const main = document.querySelector('main')
    const h1 = document.querySelector('h1')
    const skip = document.querySelector('a.skip, a[href="#main"]')
    const unlabeled = [...document.querySelectorAll('input, select, textarea')].filter((field) => {
      if (field.getAttribute('aria-label') || field.getAttribute('aria-labelledby')) return false
      if (field.id && document.querySelector(`label[for="${field.id}"]`)) return false
      if (field.closest('label')) return false
      return field.type !== 'hidden'
    }).map((field) => field.outerHTML.slice(0, 120))
    return {
      htmlLang,
      hasMain: Boolean(main),
      h1: h1?.textContent?.trim() ?? null,
      hasSkip: Boolean(skip),
      unlabeledFields: unlabeled,
      title: document.title,
    }
  })
}

async function keyboardCheck(page) {
  await page.keyboard.press('Tab')
  const first = await page.evaluate(() => {
    const active = document.activeElement
    return {
      tag: active?.tagName ?? null,
      text: active?.textContent?.trim()?.slice(0, 80) ?? null,
      href: active?.getAttribute?.('href') ?? null,
      className: active?.className ?? null,
    }
  })
  return first
}

async function reflowCheck(page) {
  return page.evaluate(() => {
    const clientWidth = document.documentElement.clientWidth
    const clipped = [...document.querySelectorAll('body *')].flatMap((element) => {
      if (!(element instanceof HTMLElement)) return []
      if (element.closest('.react-flow') || element.tagName === 'PRE' || element.tagName === 'CODE') return []
      const style = getComputedStyle(element)
      const pastViewport = element.getBoundingClientRect().right > clientWidth + 1
      const innerOverflow = (style.overflowX === 'auto' || style.overflowX === 'scroll') && element.scrollWidth > element.clientWidth + 1
      if (!pastViewport && !innerOverflow) return []
      return [{
        tag: element.tagName,
        className: String(element.className).slice(0, 80),
        right: Math.round(element.getBoundingClientRect().right),
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      }]
    }).slice(0, 8)
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth,
      overflowX: document.documentElement.scrollWidth > clientWidth + 1 || clipped.length > 0,
      clipped,
    }
  })
}

async function runAxe(page) {
  // Let React Flow finish measuring/animating nodes before analysing;
  // otherwise edge and control overlays make axe report false
  // "background could not be determined" incompletes on the builder.
  await page.waitForTimeout(3000)
  const results = await new AxeBuilder({ page }).withTags(tags).analyze()
  return {
    violations: results.violations.map((item) => ({
      id: item.id,
      impact: item.impact,
      help: item.help,
      tags: item.tags,
      nodes: item.nodes.slice(0, 8).map((node) => ({
        html: node.html.slice(0, 200),
        target: node.target,
        failureSummary: node.failureSummary,
      })),
    })),
    passes: results.passes.length,
    incomplete: results.incomplete.length,
    incompleteIds: results.incomplete.map((item) => item.id),
  }
}

async function runLighthouse(url, cookieHeader) {
  const chrome = await launchChrome({
    chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'],
  })
  try {
    const result = await lighthouse(url, {
      port: chrome.port,
      output: 'json',
      onlyCategories: ['accessibility'],
      extraHeaders: cookieHeader ? { Cookie: cookieHeader } : undefined,
    })
    const audits = Object.values(result.lhr.audits)
      .filter((audit) => audit.score !== null && audit.score < 1)
      .map((audit) => ({
        id: audit.id,
        title: audit.title,
        score: audit.score,
        description: audit.description,
      }))
    return {
      score: result.lhr.categories.accessibility.score,
      failedAudits: audits,
    }
  } finally {
    await chrome.kill()
  }
}

const session = await ensureSession()
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()

const publicScreens = [
  { id: 'landing', path: '/' },
  { id: 'register', path: '/register' },
  { id: 'login', path: '/signin' },
]

const report = {
  generatedAt: new Date().toISOString(),
  standard: 'WCAG 2.2 AA',
  tools: ['axe-core via @axe-core/playwright', 'Lighthouse accessibility', 'Playwright keyboard/reflow/landmark checks'],
  screens: [],
}

for (const screen of publicScreens) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${web}${screen.path}`, { waitUntil: 'load' })
  const axe = await runAxe(page)
  const checks = await pageChecks(page)
  const keyboard = await keyboardCheck(page)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.reload({ waitUntil: 'load' })
  const reflow = await reflowCheck(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.evaluate(() => { document.documentElement.style.zoom = '2' })
  const zoom = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }))
  await page.evaluate(() => { document.documentElement.style.zoom = '1' })
  let lighthouseResult = null
  try {
    lighthouseResult = await runLighthouse(`${web}${screen.path}`)
  } catch (error) {
    lighthouseResult = { error: String(error) }
  }
  report.screens.push({ ...screen, axe, checks, keyboard, reflow, zoom, lighthouse: lighthouseResult })
}

const authedScreens = [
  { id: 'home', path: '/workflows' },
  { id: 'builder', path: session.workflowId ? `/builder/${session.workflowId}` : '/workflows' },
  { id: 'builder-narrow', path: session.workflowId ? `/builder/${session.workflowId}` : '/workflows', viewport: { width: 390, height: 844 } },
  { id: 'runs', path: '/runs' },
  { id: 'run-result', path: session.runId ? `/runs/${session.runId}` : '/runs' },
]

for (const screen of authedScreens) {
  const viewport = screen.viewport ?? { width: 1280, height: 800 }
  await page.setViewportSize(viewport)
  await signInBrowser(page)
  const cookies = await context.cookies()
  const cookieHeader = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ')
  await page.goto(`${web}${screen.path}`, { waitUntil: 'load' })
  if (page.url().includes('/signin')) throw new Error(`signed out before ${screen.id}`)
  const axe = await runAxe(page)
  const checks = await pageChecks(page)
  const keyboard = await keyboardCheck(page)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.reload({ waitUntil: 'load' })
  if (page.url().includes('/signin')) throw new Error(`signed out before ${screen.id} reflow`)
  const reflow = await reflowCheck(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload({ waitUntil: 'load' })
  await page.evaluate(() => { document.documentElement.style.zoom = '2' })
  const zoom = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }))
  await page.evaluate(() => { document.documentElement.style.zoom = '1' })
  let lighthouseResult = null
  if (!screen.viewport) {
    try {
      lighthouseResult = await runLighthouse(`${web}${screen.path}`, cookieHeader)
    } catch (error) {
      lighthouseResult = { error: String(error) }
    }
  }
  report.screens.push({ ...screen, axe, checks, keyboard, reflow, zoom, lighthouse: lighthouseResult })
}

await browser.close()

writeFileSync(join(outDir, 'web-axe.json'), `${JSON.stringify(report, null, 2)}\n`)

const summary = report.screens.map((screen) => ({
  id: screen.id,
  violations: screen.axe.violations.length,
  ids: screen.axe.violations.map((item) => item.id),
  h1: screen.checks.h1,
  hasMain: screen.checks.hasMain,
  hasSkip: screen.checks.hasSkip,
  lighthouse: screen.lighthouse?.score ?? null,
  lighthouseFailed: screen.lighthouse?.failedAudits?.map((audit) => audit.id) ?? [],
}))
writeFileSync(join(outDir, 'web-summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
console.log(JSON.stringify(summary, null, 2))

const failedScreens = summary.filter((screen) => screen.violations > 0)
if (failedScreens.length > 0) {
  console.error(
    `axe violations on: ${failedScreens.map((screen) => screen.id).join(', ')}`,
  )
  process.exit(1)
}
