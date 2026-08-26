#!/bin/bash

# 一键构建脚本（外网可用版）
# 用法: ./build.sh  或  npm run build:outside

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

MODUX="https://moduxserver.devops.xiaohongshu.com/trpc"

echo "========================================"
echo "  内容种草平台 - 构建脚本"
echo "========================================"
echo ""

# ── 1. 环境检查 ──────────────────────────────
echo "[ 1/4 ] 检查环境..."

if ! command -v node &> /dev/null; then
  echo "❌ 未找到 Node.js，请先安装："
  echo "   macOS: brew install node  或访问 https://nodejs.org/"
  exit 1
fi
if ! command -v npm &> /dev/null; then
  echo "❌ 未找到 npm，请重新安装 Node.js"
  exit 1
fi

echo "   Node.js $(node --version)  /  npm $(npm --version)"
echo "   ✅ 环境检查通过"
echo ""

# ── 2. 拉取业务数据（接口返回内容，用于替换运行时调用）──
echo "[ 2/5 ] 拉取业务数据..."
mkdir -p scripts/asset-cache

# 2-a. 拉取 CSV 数据 → 解析为 notes.json
if [ -f "scripts/asset-cache/notes.json" ]; then
  echo "   [skip] notes.json（已缓存）"
else
  echo "   → 拉取笔记数据（parseCsvOrExcelFile）..."
  CSV_INPUT=$(node -e "process.stdout.write(new URLSearchParams({input: JSON.stringify({url: 'aurora/1040046o31u3iaoas1medrfmu9o'})}).toString())")
  curl -sf --max-time 30 "${MODUX}/oss.parseCsvOrExcelFile?${CSV_INPUT}" -o /tmp/_muse_csv.json \
    || { echo "❌ 拉取 CSV 失败，请确认内网可访问"; exit 1; }

  node -e "
const fs = require('fs');
const raw = JSON.parse(fs.readFileSync('/tmp/_muse_csv.json', 'utf8'));
const [, ...rows] = raw.result.data;
const notes = rows.map(row => ({
  noteLink:      String(row[0]  || '').trim(),
  noteId:        String(row[1]  || '').trim(),
  noteType:      String(row[2]  || '').trim(),
  scene:         String(row[3]  || '').trim(),
  cpc:           parseFloat(String(row[4]  || '0').replace(/\s/g, '')) || 0,
  ctr:           parseFloat(String(row[5]  || '0').replace('%', '').replace(/\s/g, '')) / 100 || 0,
  searchCost:    parseFloat(String(row[6]  || '0').replace(/\s/g, '')) || 0,
  searchRate:    parseFloat(String(row[7]  || '0').replace('%', '').replace(/\s/g, '')) / 100 || 0,
  contentForm:   String(row[8]  || '').trim(),
  painPoint:     String(row[9]  || '').trim(),
  expressionWay: String(row[10] || '').trim(),
  stage:         parseInt(String(row[11]  || '1').trim()) || 1,
  searchKeyword: String(row[12] || '').trim()
}));
fs.writeFileSync('scripts/asset-cache/notes.json', JSON.stringify(notes));
console.log('   已写入 scripts/asset-cache/notes.json，共 ' + notes.length + ' 条记录');
"
  rm -f /tmp/_muse_csv.json
fi

# 2-b. 获取 Logo URL → 下载图片
if [ -f "scripts/asset-cache/logo.png" ] || [ -f "scripts/asset-cache/logo.jpg" ] || [ -f "scripts/asset-cache/logo.svg" ] || [ -f "scripts/asset-cache/logo.webp" ]; then
  echo "   [skip] logo（已缓存）"
else
  echo "   → 获取 Logo（getDirectStorageUrl）..."
  LOGO_INPUT=$(node -e "process.stdout.write(new URLSearchParams({input: JSON.stringify({fieldKey: 'aurora/1040046o31ucgflut1s0c3tkcf0'})}).toString())")
  LOGO_RESP=$(curl -sf --max-time 15 "${MODUX}/oss.getDirectStorageUrl?${LOGO_INPUT}" \
    || { echo "❌ 获取 Logo URL 失败，请确认内网可访问"; exit 1; })

  LOGO_URL=$(node -e "process.stdout.write(JSON.parse(process.argv[1]).result.data)" -- "$LOGO_RESP")
  if [ -z "$LOGO_URL" ]; then
    echo "❌ Logo URL 为空"
    exit 1
  fi

  curl -sf --max-time 30 -L "$LOGO_URL" -o /tmp/_muse_logo \
    || { echo "❌ 下载 Logo 失败"; exit 1; }

  LOGO_MIME=$(file --brief --mime-type /tmp/_muse_logo 2>/dev/null || echo "image/png")
  case "$LOGO_MIME" in
    image/jpeg) LOGO_EXT="jpg" ;;
    image/svg*) LOGO_EXT="svg" ;;
    image/webp) LOGO_EXT="webp" ;;
    *)          LOGO_EXT="png" ;;
  esac
  mv /tmp/_muse_logo "scripts/asset-cache/logo.${LOGO_EXT}"
  echo "   已写入 scripts/asset-cache/logo.${LOGO_EXT}（$(du -sh "scripts/asset-cache/logo.${LOGO_EXT}" | cut -f1)）"
fi

echo "   ✅ 业务数据就绪"
echo ""

# ── 3. 拉取静态资源，建立 URL 映射 ──────────────
echo "[ 3/5 ] 拉取静态资源，建立映射..."
echo "   （已下载的资源自动跳过，增量更新）"
node scripts/localize-assets.mjs fetch \
  || { echo "❌ 资源拉取失败，请确认内网可访问"; exit 1; }

# ── 4. 安装依赖 ──────────────────────────────
echo "[ 4/5 ] 安装依赖..."
npm install --prefer-offline 2>&1 | tail -3
echo "   ✅ 依赖安装完成"
echo ""

# ── 5. 构建 + Post-build 替换内网 URL ────────
echo "[ 5/5 ] 构建项目..."
npm run build
echo ""

echo "[ 5/5 ] Post-build：替换 dist/ 中所有内网 URL..."
node scripts/localize-assets.mjs post \
  || { echo "❌ post-build 替换失败"; exit 1; }

echo "========================================"
echo "  ✅ 构建完成！产物在 dist/ 目录"
echo "========================================"
