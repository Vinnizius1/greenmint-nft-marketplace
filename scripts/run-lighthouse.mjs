import { spawn, execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { launch as launchChrome } from 'chrome-launcher'
import lighthouse from 'lighthouse'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const CONFIG_PATH = path.join(ROOT_DIR, 'lighthouse.config.json')
const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))

const PREVIEW_HOST = '127.0.0.1'
const PREVIEW_PORT = 4173
const BASE_URL = config.baseUrl

function resolveChromePath() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH
  }
  const winChromeCandidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ]
  for (const candidate of winChromeCandidates) {
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return undefined
}

async function waitForServerReady(url, timeoutMs = 30_000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok) {
        return
      }
    } catch {
      // Server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  throw new Error(`Timed out waiting for preview server at ${url}`)
}

function startPreviewServer() {
  const isWindows = process.platform === 'win32'
  const command = isWindows ? 'cmd.exe' : 'pnpm'
  const args = isWindows
    ? ['/c', 'pnpm', 'exec', 'vite', 'preview', '--host', PREVIEW_HOST, '--port', String(PREVIEW_PORT)]
    : ['exec', 'vite', 'preview', '--host', PREVIEW_HOST, '--port', String(PREVIEW_PORT)]

  const child = spawn(command, args, {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  return child
}

function stopProcessTree(child) {
  if (!child || child.killed) return
  if (process.platform === 'win32' && child.pid) {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' })
      return
    } catch {
      // Fallback to standard kill
    }
  }
  child.kill('SIGTERM')
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) {
    return sorted[mid]
  }
  return (sorted[mid - 1] + sorted[mid]) / 2
}

function extractRunMetrics(lhr) {
  const toScore = (cat) => Math.round((lhr.categories[cat]?.score ?? 0) * 100)
  const lcpMs = Math.round(lhr.audits['largest-contentful-paint']?.numericValue ?? 0)
  const cls = Number((lhr.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4))
  const tbtMs = Math.round(lhr.audits['total-blocking-time']?.numericValue ?? 0)

  return {
    scores: {
      performance: toScore('performance'),
      accessibility: toScore('accessibility'),
      'best-practices': toScore('best-practices'),
      seo: toScore('seo'),
    },
    metrics: {
      lcpMs,
      cls,
      tbtMs,
    },
  }
}

async function run() {
  const outDir = path.join(ROOT_DIR, config.outputDir)
  mkdirSync(outDir, { recursive: true })

  const pkgJson = JSON.parse(readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
  const previewProc = startPreviewServer()

  let chrome
  try {
    await waitForServerReady(`${BASE_URL}/`)

    const chromePath = resolveChromePath()
    chrome = await launchChrome({
      chromePath,
      chromeFlags: ['--headless=new', '--disable-gpu', '--no-sandbox'],
    })

    const chromeVersion = await fetch(`http://127.0.0.1:${chrome.port}/json/version`)
      .then((res) => res.json())
      .then((info) => info.Browser || 'unknown')
      .catch(() => 'unknown')

    const matrices = []

    for (const route of config.routes) {
      for (const profile of config.profiles) {
        const matrixId = `${route.id}-${profile.id}`
        const targetUrl = `${BASE_URL}${route.path}`
        const runs = []

        console.log(`\n[Lighthouse] Auditing ${matrixId} (${targetUrl}) x ${config.runsPerMatrix}...`)

        for (let runIdx = 1; runIdx <= config.runsPerMatrix; runIdx += 1) {
          const flags = {
            port: chrome.port,
            output: ['html', 'json'],
            logLevel: 'error',
            onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
            formFactor: profile.formFactor,
            screenEmulation: profile.screenEmulation,
            throttlingMethod: profile.throttlingMethod,
            ...(profile.throttling ? { throttling: profile.throttling } : {}),
            disableStorageReset: false,
          }

          const result = await lighthouse(targetUrl, flags)
          if (!result || !result.lhr) {
            throw new Error(`Lighthouse returned empty result on ${matrixId} run ${runIdx}`)
          }

          const extracted = extractRunMetrics(result.lhr)
          const [htmlReport, jsonReport] = Array.isArray(result.report)
            ? result.report
            : [String(result.report), JSON.stringify(result.lhr, null, 2)]

          runs.push({
            run: runIdx,
            ...extracted,
            htmlReport,
            jsonReport,
          })

          console.log(
            `  Run ${runIdx}: Perf=${extracted.scores.performance} A11y=${extracted.scores.accessibility} BP=${extracted.scores['best-practices']} SEO=${extracted.scores.seo} | LCP=${extracted.metrics.lcpMs}ms CLS=${extracted.metrics.cls} TBT=${extracted.metrics.tbtMs}ms`,
          )
        }

        // Select median run by performance score (tie-break by LCP)
        const orderedByPerf = [...runs].sort(
          (a, b) => a.scores.performance - b.scores.performance || b.metrics.lcpMs - a.metrics.lcpMs,
        )
        const medianRun = orderedByPerf[Math.floor(orderedByPerf.length / 2)]

        writeFileSync(path.join(outDir, `${matrixId}.report.html`), medianRun.htmlReport, 'utf8')
        writeFileSync(path.join(outDir, `${matrixId}.report.json`), medianRun.jsonReport, 'utf8')

        const medians = {
          scores: {
            performance: median(runs.map((r) => r.scores.performance)),
            accessibility: median(runs.map((r) => r.scores.accessibility)),
            'best-practices': median(runs.map((r) => r.scores['best-practices'])),
            seo: median(runs.map((r) => r.scores.seo)),
          },
          metrics: {
            lcpMs: Math.round(median(runs.map((r) => r.metrics.lcpMs))),
            cls: Number(median(runs.map((r) => r.metrics.cls)).toFixed(4)),
            tbtMs: Math.round(median(runs.map((r) => r.metrics.tbtMs))),
          },
        }

        matrices.push({
          matrixId,
          route: route.label,
          path: route.path,
          profile: profile.label,
          url: targetUrl,
          runs: runs.map(({ run: runNumber, scores, metrics }) => ({
            run: runNumber,
            scores,
            metrics,
          })),
          medians,
          reports: {
            html: `${config.outputDir}/${matrixId}.report.html`,
            json: `${config.outputDir}/${matrixId}.report.json`,
          },
        })
      }
    }

    const summary = {
      generatedAt: new Date().toISOString(),
      environment: {
        os: `${os.platform()} ${os.release()} (${os.arch()})`,
        node: process.version,
        chrome: chromeVersion,
        lighthouse: pkgJson.devDependencies?.lighthouse ?? 'installed',
        mswActive: true,
        cleanMode: true,
      },
      thresholds: config.thresholds,
      matrices,
    }

    writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8')

    console.log('\n=== Lighthouse 3x Median Summary ===')
    for (const item of matrices) {
      const s = item.medians.scores
      const m = item.medians.metrics
      console.log(
        `${item.matrixId.padEnd(16)} | Perf ${s.performance} | A11y ${s.accessibility} | BP ${s['best-practices']} | SEO ${s.seo} | LCP ${m.lcpMs}ms | CLS ${m.cls} | TBT ${m.tbtMs}ms`,
      )
    }
  } finally {
    if (chrome) {
      await chrome.kill()
    }
    stopProcessTree(previewProc)
  }
}

run().catch((err) => {
  console.error('[audit:lighthouse] Failed:', err)
  process.exit(1)
})
