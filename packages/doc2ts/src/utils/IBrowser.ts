import fs from 'fs'
import path from 'path'
import puppeteer, { Browser } from 'puppeteer-core'

const { getEdgePath } = require('edge-paths')
const chromePaths = require('chrome-paths')

function isExecutable(filePath?: string | null): filePath is string {
  return !!filePath && fs.existsSync(filePath)
}

/** edge-paths / which 等依赖找不到浏览器时会抛错，这里统一吞掉 */
function tryGet(fn: () => string | null | undefined): string | null {
  try {
    return fn() ?? null
  } catch {
    return null
  }
}

/**
 * @description 按优先级收集本机已安装的 chromium 内核浏览器路径
 * chrome-paths 返回的是硬编码默认路径(不做存在性校验)，所以必须自行过滤
 */
function getBrowserCandidates(): string[] {
  const { chrome, chromium, chromeCanary } = chromePaths
  const candidates: (string | null | undefined)[] = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    chrome,
    chromium,
    chromeCanary,
    tryGet(getEdgePath)
  ]

  if (process.platform === 'darwin') {
    const appDirs = ['/Applications', process.env.HOME && path.join(process.env.HOME, 'Applications')].filter(
      (dir): dir is string => !!dir
    )
    const appNames = [
      'Google Chrome',
      'Google Chrome Canary',
      'Chromium',
      'Microsoft Edge',
      'Microsoft Edge Beta',
      'Microsoft Edge Dev',
      'Microsoft Edge Canary',
      'Brave Browser',
      'Vivaldi',
      'Opera'
    ]
    appDirs.forEach(dir => {
      appNames.forEach(name => {
        candidates.push(path.join(dir, `${name}.app`, 'Contents', 'MacOS', name))
      })
    })
  } else if (process.platform === 'win32') {
    const prefixes = [process.env.LOCALAPPDATA, process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)']].filter(
      (prefix): prefix is string => !!prefix
    )
    const suffixes = [
      'Google\\Chrome\\Application\\chrome.exe',
      'Google\\Chrome SxS\\Application\\chrome.exe',
      'Chromium\\Application\\chrome.exe',
      'Microsoft\\Edge\\Application\\msedge.exe',
      'Microsoft\\Edge Beta\\Application\\msedge.exe',
      'Microsoft\\Edge Dev\\Application\\msedge.exe',
      'Microsoft\\Edge SxS\\Application\\msedge.exe',
      'BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      'Vivaldi\\Application\\vivaldi.exe',
      'Opera\\launcher.exe'
    ]
    prefixes.forEach(prefix => {
      suffixes.forEach(suffix => {
        candidates.push(path.join(prefix, suffix))
      })
    })
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/usr/bin/brave-browser',
      '/usr/bin/vivaldi',
      '/snap/bin/chromium'
    )
  }

  return candidates.filter(isExecutable)
}

export function getChromePath() {
  const chromePath = getBrowserCandidates()[0]
  if (!chromePath) {
    throw new Error(
      '没找到 chrome 或 chromium 内核的浏览器，请安装 chrome / edge / chromium 等浏览器后重试，或通过环境变量 PUPPETEER_EXECUTABLE_PATH 指定浏览器可执行文件路径'
    )
  }

  return chromePath
}

 class IBrowser {
  chrome!: Browser | null
  private initPromise: Promise<Browser> | null = null

  async init() {
    if (this.chrome) return this.chrome
    if (this.initPromise) return this.initPromise

    this.initPromise = (async () => {
      try {
        const chromePath = getChromePath()
        this.chrome = await puppeteer.launch({ executablePath: chromePath })
        return this.chrome
      } finally {
        this.initPromise = null
      }
    })()

    return this.initPromise
  }

  async newPage() {
    let chrome = this.chrome
    if (!chrome) chrome = await this.init()
    if (!chrome) throw new Error('chrome is not defined')
    return chrome.newPage()
  }

  async close() {
    if (this.chrome) {
      try {
        await this.chrome.close?.()
        this.chrome = null
        console.log('关闭浏览器成功')
      } catch (error) {
        console.error('关闭浏览器失败:', error)
      } finally {
        this.chrome = null
      }
    }
  }
}

export default new IBrowser()

