/**
 * localize-assets.mjs
 *
 * 映射方案：源码零改动，build 后在 dist/ 里递归替换所有内网 URL 为本地资源。
 *
 * 流程：
 *   1. fetch 阶段  拉取所有内网资源 → scripts/url-map.json（url → 本地文件路径）
 *                  已下载的 URL 直接复用缓存，支持增量更新
 *   2. post 阶段   读取 url-map.json，扫描 dist/ 所有 HTML/CSS/JS
 *                  递归替换：内网 URL → /assets/vendor/filename
 *                  替换后的文件若含新 URL，继续扫描直到无变化
 *
 * 用法：
 *   node scripts/localize-assets.mjs fetch   # 只拉资源建映射
 *   node scripts/localize-assets.mjs post    # 只做 dist/ 替换（需已有 url-map.json）
 *   node scripts/localize-assets.mjs         # fetch + post（完整流程）
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createHash } from 'crypto'

const PHASE = process.argv[2] || 'all'  // fetch | post | all

// 必须用 fileURLToPath：项目路径含空格时 .pathname 会保留 %20，导致找不到 dist/
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPTS_DIR  = path.join(PROJECT_ROOT, 'scripts')
const MAP_FILE     = path.join(SCRIPTS_DIR, 'url-map.json')
const CACHE_DIR    = path.join(SCRIPTS_DIR, 'asset-cache')   // 下载的原始文件
const DIST_DIR     = path.join(PROJECT_ROOT, 'dist')
const DIST_VENDOR  = path.join(DIST_DIR, 'assets', 'vendor') // 替换后资源放这里

// 包含这些关键词的域名都需要本地化
const TARGET_KEYWORDS = ['xiaohongshu.com', 'xhscdn.com', 'cdn.tailwindcss.com']

// 这些 URL 是纯接口，无法作为静态资源下载，替换为空字符串
const API_PATTERNS = [
  /\/trpc\//,
  /\/data\/muse_dynamic/,
]

// ---------- 持久映射：url → { cacheFile, distPath } ----------

function loadMap() {
  if (fs.existsSync(MAP_FILE)) {
    return JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'))
  }
  return {}
}

function saveMap(map) {
  fs.mkdirSync(SCRIPTS_DIR, { recursive: true })
  fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 2))
}

// ---------- 工具函数 ----------

function shouldLocalize(url) {
  try {
    const host = new URL(url).hostname
    return TARGET_KEYWORDS.some(kw => host === kw || host.endsWith('.' + kw) || host.includes(kw))
  } catch { return false }
}

function isApiUrl(url) {
  return API_PATTERNS.some(p => p.test(url))
}

function urlToFilename(url, contentType = '') {
  const u    = new URL(url)
  const seg  = u.pathname.split('/').filter(Boolean).pop() || 'file'
  const hash = createHash('md5').update(url).digest('hex').slice(0, 8)
  let ext    = path.extname(seg).slice(0, 10)
  const base = seg.replace(/\.[^.]*$/, '').slice(0, 40)
  // 无扩展名时根据 content-type 补充
  if (!ext) {
    if (contentType.includes('css'))        ext = '.css'
    else if (contentType.includes('javascript')) ext = '.js'
    else if (contentType.includes('png'))   ext = '.png'
    else if (contentType.includes('jpeg'))  ext = '.jpg'
    else if (contentType.includes('svg'))   ext = '.svg'
    else if (contentType.includes('webp'))  ext = '.webp'
    else if (contentType.includes('woff2')) ext = '.woff2'
    else if (contentType.includes('woff'))  ext = '.woff'
  }
  return ext ? `${base}-${hash}${ext}` : `${base}-${hash}`
}

// ---------- FETCH 阶段 ----------

// 递归提取文本内容中所有需要本地化的 URL
function extractUrls(content) {
  const found = new Set()
  const pattern = /https?:\/\/[^\s'")`\\,\]>]+/g
  for (const m of content.matchAll(pattern)) {
    const url = m[0].replace(/['")`\\,\]>]+$/, '') // 去掉尾部误匹配字符
    if (shouldLocalize(url)) found.add(url)
  }
  return found
}

async function fetchAll(seedUrls, map) {
  const queue = [...seedUrls]
  const visited = new Set(Object.keys(map))

  while (queue.length > 0) {
    // 并发处理当前队列
    const batch = queue.splice(0, queue.length)
    await Promise.all(batch.map(async url => {
      if (visited.has(url)) return
      visited.add(url)

      if (isApiUrl(url)) {
        // 接口：调用后提取响应里的资源 URL 加入队列，自身标记为 api
        console.log(`  [api]  ${url.slice(0, 80)} → 提取响应中的资源 URL`)
        try {
          const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow' })
          if (res.ok) {
            const ct = res.headers.get('content-type') || ''
            const text = ct.includes('json') || ct.includes('text')
              ? await res.text()
              : ''
            for (const u of extractUrls(text)) { if (!visited.has(u)) queue.push(u) }
          }
        } catch {}
        map[url] = { type: 'api' }
        return
      }

      // 先 HEAD 获取 content-type 用于生成正确的文件名（避免无扩展名文件名错误）
      let preContentType = hintContentType(url)
      if (!preContentType) {
        try {
          const head = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow' })
          preContentType = head.headers.get('content-type') || ''
        } catch {}
      }

      const filename  = urlToFilename(url, preContentType)
      const cachePath = path.join(CACHE_DIR, filename)
      const distPath  = `/assets/vendor/${filename}`

      // 已缓存则直接用，但仍需递归扫描其内容
      if (fs.existsSync(cachePath) && map[url]) {
        console.log(`  [cache] ${filename}`)
        // 如果是文本资源，继续扫描其中的 URL
        const ct = map[url].contentType || ''
        if (ct.includes('css') || ct.includes('javascript') || filename.endsWith('.css') || filename.endsWith('.js')) {
          const inner = extractUrls(fs.readFileSync(cachePath, 'utf8'))
          for (const u of inner) { if (!visited.has(u)) queue.push(u) }
        }
        return
      }

      process.stdout.write(`  [dl]   ${url.slice(0, 85)}`)
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow' })
        if (!res.ok) {
          console.log(` → HTTP ${res.status}, skip`)
          map[url] = { type: 'failed', status: res.status }
          return
        }

        const contentType = res.headers.get('content-type') || preContentType
        const buf = Buffer.from(await res.arrayBuffer())
        fs.mkdirSync(CACHE_DIR, { recursive: true })
        fs.writeFileSync(cachePath, buf)
        console.log(` → ${(buf.length / 1024).toFixed(1)}KB`)

        map[url] = { type: 'asset', cacheFile: cachePath, distPath, contentType, filename }

        // 文本资源递归扫描内部 URL
        if (contentType.includes('css') || contentType.includes('javascript') ||
            filename.endsWith('.css') || filename.endsWith('.js')) {
          const inner = extractUrls(buf.toString('utf8'))
          for (const u of inner) { if (!visited.has(u)) queue.push(u) }
        }
      } catch (e) {
        console.log(` → ERROR: ${e.message}`)
        map[url] = { type: 'error', message: e.message }
      }
    }))
  }
}

// 对某些无法从 URL/HEAD 推断类型的资源，预设 content-type
const CONTENT_TYPE_HINTS = {
  'cdn.tailwindcss.com': 'text/javascript',
}

function hintContentType(url) {
  try {
    const host = new URL(url).hostname
    for (const [k, v] of Object.entries(CONTENT_TYPE_HINTS)) {
      if (host === k || host.endsWith('.' + k)) return v
    }
  } catch {}
  return ''
}

// 收集 index.html 中的种子 URL
function collectSeedUrls() {
  const seeds = new Set()
  const htmlPath = path.join(PROJECT_ROOT, 'index.html')
  if (fs.existsSync(htmlPath)) {
    for (const u of extractUrls(fs.readFileSync(htmlPath, 'utf8'))) seeds.add(u)
  }
  return seeds
}

// ---------- POST 阶段 ----------

// 把 cache 中的资源文件复制到 dist/assets/vendor/
function copyAssetsToDistVendor(map) {
  fs.mkdirSync(DIST_VENDOR, { recursive: true })
  for (const [url, entry] of Object.entries(map)) {
    if (entry.type !== 'asset') continue
    const dest = path.join(DIST_DIR, entry.distPath)
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(entry.cacheFile, dest)
    }
  }
}

// 对单个文件内容做一轮全量替换，返回 [新内容, 是否有变化]
function replaceInContent(content, map) {
  let result = content
  let changed = false
  for (const [url, entry] of Object.entries(map)) {
    if (entry.type !== 'asset') continue  // 只替换静态资源，api/failed/error 保持不变
    if (!result.includes(url)) continue
    if (entry.distPath !== url) {
      result = result.split(url).join(entry.distPath)
      changed = true
    }
  }
  return [result, changed]
}

// 从 dist/index.html 中删除 muse-dynamic-script（运行时动态注入，外网无法访问）
function removeDynamicScript() {
  const htmlPath = path.join(DIST_DIR, 'index.html')
  if (!fs.existsSync(htmlPath)) return
  let html = fs.readFileSync(htmlPath, 'utf8')
  const before = html
  // 移除整个 <script id="muse-dynamic-script">...</script> 标签
  html = html.replace(/<script\s+id="muse-dynamic-script"[\s\S]*?<\/script>/g, '')
  if (html !== before) {
    fs.writeFileSync(htmlPath, html)
    console.log('  已移除 muse-dynamic-script')
  }
}

// 注入 fetch 拦截器到 dist/index.html
// 拦截运行时 API 调用，返回本地预置数据：
//   parseCsvOrExcelFile → /assets/notes.json（重建原始 2D 数组格式）
//   getDirectStorageUrl → /assets/logo.{ext}
function injectFetchInterceptor() {
  // 找 logo 文件
  let logoDistPath = ''
  for (const ext of ['png', 'jpg', 'svg', 'webp']) {
    const src = path.join(CACHE_DIR, `logo.${ext}`)
    if (fs.existsSync(src)) {
      const dest = path.join(DIST_DIR, 'assets', `logo.${ext}`)
      fs.copyFileSync(src, dest)
      logoDistPath = `/assets/logo.${ext}`
      console.log(`  复制 logo.${ext} → dist/assets/`)
      break
    }
  }

  // 找 notes.json
  const notesCache = path.join(CACHE_DIR, 'notes.json')
  let notesDistPath = ''
  if (fs.existsSync(notesCache)) {
    fs.copyFileSync(notesCache, path.join(DIST_DIR, 'assets', 'notes.json'))
    notesDistPath = '/assets/notes.json'
    console.log('  复制 notes.json → dist/assets/')
  }

  if (!logoDistPath && !notesDistPath) return

  const htmlPath = path.join(DIST_DIR, 'index.html')
  if (!fs.existsSync(htmlPath)) return

  // notes.json 存储的是对象数组（ctr 已解析为小数），拦截器需重建原始 2D CSV 格式：
  // [[header], [row0], [row1], ...] 供 mock/home.ts 中 const [headers, ...rows] = csvData 消费
  const interceptorScript = `<script>
(function(){
  var _orig=window.fetch.bind(window);
  var _logoPath=${JSON.stringify(logoDistPath || '')};
  var _notesPath=${JSON.stringify(notesDistPath || '')};
  window.fetch=function(url,opts){
    var u=typeof url==='string'?url:(url&&url.url)||String(url||'');
    if(_notesPath&&u.indexOf('parseCsvOrExcelFile')!==-1){
      return _orig(_notesPath).then(function(r){return r.json();}).then(function(notes){
        var header=['笔记链接','笔记id','笔记类型','场域','CPC','CTR','回搜成本','回搜率','内容形式','痛点','表达方式','阶段','对应搜索词'];
        var rows=notes.map(function(n){
          // mock/home.ts 会对 ctr/searchRate 做 parseFloat(x)/100，故此处乘以100还原
          return[n.noteLink,n.noteId,n.noteType,n.scene,n.cpc,n.ctr*100,n.searchCost,n.searchRate*100,n.contentForm,n.painPoint,n.expressionWay,n.stage,n.searchKeyword];
        });
        var body=JSON.stringify({result:{data:[header].concat(rows)}});
        return new Response(body,{status:200,headers:{'Content-Type':'application/json'}});
      });
    }
    if(_logoPath&&u.indexOf('getDirectStorageUrl')!==-1){
      var body=JSON.stringify({result:{data:_logoPath}});
      return Promise.resolve(new Response(body,{status:200,headers:{'Content-Type':'application/json'}}));
    }
    return _orig(url,opts);
  };
})();
</script>`

  let html = fs.readFileSync(htmlPath, 'utf8')
  // 插入到 <head> 最前面（第一个子元素位置），确保在所有其他脚本前生效
  html = html.replace('<head>', '<head>\n' + interceptorScript)
  fs.writeFileSync(htmlPath, html)
  console.log('  已注入 fetch 拦截器 → dist/index.html')
}

// 递归扫描 dist/ 目录所有 HTML/CSS/JS，持续替换直到无变化
function replaceInDist(map) {
  const exts = new Set(['.html', '.css', '.js'])

  function walk(dir) {
    for (const f of fs.readdirSync(dir)) {
      const fp = path.join(dir, f)
      if (fs.statSync(fp).isDirectory()) { walk(fp); continue }
      if (!exts.has(path.extname(f).toLowerCase())) continue

      let content = fs.readFileSync(fp, 'utf8')
      let totalChanged = false
      // 循环替换：替换后可能出现新匹配（理论上一轮即可，保险起见最多 5 轮）
      for (let i = 0; i < 5; i++) {
        const [next, changed] = replaceInContent(content, map)
        if (!changed) break
        content = next
        totalChanged = true
      }
      if (totalChanged) {
        fs.writeFileSync(fp, content)
        console.log(`  替换 ${path.relative(PROJECT_ROOT, fp)}`)
      }
    }
  }
  walk(DIST_DIR)
}

// 验证 dist/ 中是否还有残留内网 URL
// 已知被 fetch 拦截器覆盖的 API URL 不算残留，排除在外
const INTERCEPTED_API_PREFIXES = [
  'https://moduxserver.devops.xiaohongshu.com/trpc/oss.parseCsvOrExcelFile',
  'https://moduxserver.devops.xiaohongshu.com/trpc/oss.getDirectStorageUrl',
]
function verifyDist() {
  const pattern = /https?:\/\/[^\s'")`\\]*(?:xiaohongshu|xhscdn)[^\s'")`\\]*/g
  const remaining = []
  const exts = new Set(['.html', '.css', '.js'])

  function walk(dir) {
    for (const f of fs.readdirSync(dir)) {
      const fp = path.join(dir, f)
      if (fs.statSync(fp).isDirectory()) { walk(fp); continue }
      if (!exts.has(path.extname(f).toLowerCase())) continue
      const matches = (fs.readFileSync(fp, 'utf8').match(pattern) || [])
        .filter(u => !INTERCEPTED_API_PREFIXES.some(p => u.startsWith(p)))
      if (matches.length) remaining.push({ file: path.relative(PROJECT_ROOT, fp), urls: [...new Set(matches)] })
    }
  }
  walk(DIST_DIR)

  if (remaining.length === 0) {
    console.log('✅ 验证通过：dist/ 无残留内网 URL（API 调用由 fetch 拦截器覆盖）')
  } else {
    console.warn('⚠️  以下文件仍含内网 URL（可能是运行时动态拼接，需人工确认）：')
    for (const { file, urls } of remaining) {
      console.warn(`   ${file}`)
      for (const u of urls) console.warn(`     ${u}`)
    }
  }
}

// ---------- 主流程 ----------

async function main() {
  const map = loadMap()

  if (PHASE === 'fetch' || PHASE === 'all') {
    console.log('\n[FETCH] 拉取内网资源，建立映射...')
    const seeds = collectSeedUrls()
    console.log(`  种子 URL：${seeds.size} 个`)
    await fetchAll(seeds, map)

    // moduxserver 接口 URL 不加入 map：拦截器通过完整 URL 匹配，不能替换为空字符串
    // （替换为空会导致 fetch('' + new URLSearchParams(...)) 请求当前域名）

    saveMap(map)
    const assets = Object.values(map).filter(e => e.type === 'asset').length
    const apis   = Object.values(map).filter(e => e.type === 'api').length
    const failed = Object.values(map).filter(e => e.type === 'failed' || e.type === 'error').length
    console.log(`\n  映射已保存 → scripts/url-map.json`)
    console.log(`  资源文件 ${assets} 个 | 接口置空 ${apis} 个 | 失败 ${failed} 个\n`)
  }

  if (PHASE === 'post' || PHASE === 'all') {
    console.log('[POST] 替换 dist/ 中的内网 URL...')
    if (!fs.existsSync(DIST_DIR)) {
      console.error('❌ dist/ 不存在，请先执行 vite build')
      process.exit(1)
    }
    if (Object.keys(map).length === 0) {
      console.error('❌ url-map.json 为空，请先运行 fetch 阶段')
      process.exit(1)
    }

    // 扫描 dist/ 发现映射中没有的内网 URL，自动补充（xhscdn mirror 等）
    console.log('  扫描 dist/ 发现新内网 URL...')
    const distUrls = new Set()
    const extsToScan = new Set(['.html', '.css', '.js'])
    function scanDistUrls(dir) {
      for (const f of fs.readdirSync(dir)) {
        const fp = path.join(dir, f)
        if (fs.statSync(fp).isDirectory()) { scanDistUrls(fp); continue }
        if (!extsToScan.has(path.extname(f).toLowerCase())) continue
        for (const u of extractUrls(fs.readFileSync(fp, 'utf8'))) {
          if (!map[u] && !isApiUrl(u)) distUrls.add(u)
        }
      }
    }
    scanDistUrls(DIST_DIR)

    if (distUrls.size > 0) {
      console.log(`  发现 ${distUrls.size} 个未映射 URL，尝试下载或匹配缓存...`)
      await Promise.all([...distUrls].map(async u => {
        try {
          const res = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow' })
          if (!res.ok) { map[u] = { type: 'failed', status: res.status }; return }
          const ct = res.headers.get('content-type') || ''
          const size = parseInt(res.headers.get('content-length') || '0')
          // 尝试匹配已有缓存（content-type + size 相同则复用）
          const cached = Object.values(map).find(e =>
            e.type === 'asset' && e.contentType &&
            e.contentType.split(';')[0] === ct.split(';')[0] &&
            fs.existsSync(e.cacheFile) && fs.statSync(e.cacheFile).size === size
          )
          if (cached) {
            map[u] = { ...cached }
            console.log(`  [mirror] ${u.slice(0, 70)} → ${cached.filename}`)
          } else {
            const buf = Buffer.from(await res.arrayBuffer())
            const filename = urlToFilename(u, ct)
            const cachePath = path.join(CACHE_DIR, filename)
            fs.mkdirSync(CACHE_DIR, { recursive: true })
            fs.writeFileSync(cachePath, buf)
            map[u] = { type: 'asset', cacheFile: cachePath, distPath: `/assets/vendor/${filename}`, contentType: ct, filename }
            console.log(`  [dl] ${filename}  ${(buf.length/1024).toFixed(1)}KB`)
          }
        } catch (e) {
          map[u] = { type: 'error', message: e.message }
        }
      }))
      saveMap(map)
    }

    removeDynamicScript()
    injectFetchInterceptor()
    copyAssetsToDistVendor(map)
    replaceInDist(map)
    console.log('')
    verifyDist()
  }
}

main().catch(e => { console.error(e); process.exit(1) })
