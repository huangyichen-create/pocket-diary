#!/bin/bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

PATCH_ZIP="${FE_PUBLISH_PATCH_ZIP:-fe-publish-patch-creative.zip}"
PATCH_DIR="${FE_PUBLISH_PATCH_DIR:-fe-publish-patch-creative}"

usage() {
  cat <<'EOF'
用法:
  ./fe-patch-creative.sh apply
      合并 package.json、同步内网基础文件、应用 fe-publish-patch-creative.zip 补丁，
      安装依赖并启动开发服务。（适用于 React + formula-cli 创意流程）

      在含 package.json 的项目根目录执行：
        bash fe-patch-creative.sh apply
EOF
}

ensure_pnpm() {
  if command -v pnpm >/dev/null 2>&1; then
    echo "pnpm: $(pnpm --version)"
    return
  fi

  echo "未检测到 pnpm，开始安装..."

  if command -v corepack >/dev/null 2>&1; then
    corepack enable && corepack prepare pnpm@9.15.0 --activate
  else
    npm install -g pnpm@9.15.0
  fi

  if ! command -v pnpm >/dev/null 2>&1; then
    echo "pnpm 安装失败，请手动安装后重试。"
    exit 1
  fi

  echo "pnpm 安装完成: $(pnpm --version)"
}

# 写入文本文件：文件不存在则创建，存在且内容不同则生成 .from-template
sync_text_file() {
  local target_file="$1"
  local temp_file
  temp_file=$(mktemp)
  cat > "$temp_file"

  mkdir -p "$(dirname "$target_file")"

  if [ ! -f "$target_file" ]; then
    mv "$temp_file" "$target_file"
    echo "已创建: $target_file"
    return
  fi

  if cmp -s "$temp_file" "$target_file"; then
    rm -f "$temp_file"
    echo "内容一致，跳过: $target_file"
    return
  fi

  mv "$temp_file" "${target_file}.from-template"
  echo "发现差异，已生成: ${target_file}.from-template"
}

# 应用补丁：从 zip 或目录加载，强制覆盖所有文件
apply_patch_payload() {
  local payload_root=""
  local temp_dir=""

  if [ -f "$PATCH_ZIP" ]; then
    if ! command -v unzip >/dev/null 2>&1; then
      echo "检测到补丁包 $PATCH_ZIP，但系统未安装 unzip。"
      exit 1
    fi
    temp_dir=$(mktemp -d)
    unzip -oq "$PATCH_ZIP" -d "$temp_dir"
    # 兼容 zip 内含单层目录（如 fe-publish-patch-creative/）的场景
    local first_child
    first_child=$(find "$temp_dir" -mindepth 1 -maxdepth 1 -type d | head -1)
    payload_root="${first_child:-$temp_dir}"
    echo "已加载补丁包: $PATCH_ZIP"
  elif [ -d "$PATCH_DIR" ]; then
    payload_root="$PATCH_DIR"
    echo "已加载补丁目录: $PATCH_DIR"
  else
    echo "未检测到补丁包（$PATCH_ZIP）或补丁目录（$PATCH_DIR），跳过。"
    return
  fi

  local patch_count=0
  while IFS= read -r rel_path; do
    rel_path="${rel_path#./}"
    [ -z "$rel_path" ] && continue
    patch_count=$((patch_count + 1))
    # 去掉 .tmpl 后缀还原真实文件名
    local dest_path="${rel_path%.tmpl}"
    mkdir -p "$(dirname "$dest_path")"
    cp "$payload_root/$rel_path" "$dest_path"
    echo "已覆盖: $dest_path"
  done < <(cd "$payload_root" && find . -type f | sort)

  [ "$patch_count" -eq 0 ] && echo "补丁包中未找到可同步文件，已跳过。"
  [ -n "$temp_dir" ] && rm -rf "$temp_dir"
}

cmd_apply() {
  echo "开始初始化 FE 发布脚手架（内网 formula 版 — React 创意流程）..."
  echo ""

  if ! command -v node >/dev/null 2>&1; then
    echo "未检测到 Node.js，请先安装后再执行。"
    exit 1
  fi

  if ! command -v npm >/dev/null 2>&1; then
    echo "未检测到 npm，请先安装后再执行。"
    exit 1
  fi

  if [ ! -f "package.json" ]; then
    echo "当前目录未找到 package.json。"
    exit 1
  fi

  ensure_pnpm

  echo "Node.js: $(node --version)"
  echo "npm: $(npm --version)"
  echo ""

  echo "正在合并 package.json（内置规则）..."
  if node <<'NODE'
const fs = require('fs');

const pkgPath = 'package.json';
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
let modified = false;

const projectName = pkg.name || 'web-internal-app';

const managedTopLevel = {
  private: true,
  packageManager: 'pnpm@9.15.0',
  license: 'ISC',
  repository: {
    type: 'git',
    url: `git@code.devops.xiaohongshu.com:fe/${projectName}.git`
  }
};

const managedScripts = {
  'tw:build': 'tailwindcss -i ./tailwind.css -o ./tailwind.generated.css --config ./tailwind.config.cjs',
  predev: 'npm run tw:build',
  prebuild: 'npm run tw:build',
  'prebuild:test': 'npm run tw:build',
  dev: 'formula dev',
  build: 'formula build -e production',
  'build:test': 'formula build -e test',
  deploy: 'formula deploy-fe -e production -s ./public',
  'deploy:test': 'formula deploy-fe -e test -s ./public',
  lint: 'formula lint --staged',
  format: 'formula lint --fix --changed'
};

// React 运行时依赖（内网发布必须）
const managedDependencies = {
  react: '^18.3.0',
  'react-dom': '^18.3.0',
  'react-router-dom': '^6.20.0',
  'class-variance-authority': '^0.7.0',
  clsx: '^2.0.0',
  '@radix-ui/react-slot': '^1.0.0',
  'tailwind-merge': '^2.0.0',
  'tailwindcss-animate': '^1.0.7',
  'lucide-react': '^0.460.0',
  '@ant-design/x': '^2.5.0',
  '@ant-design/x-markdown': '^2.7.0',
  antd: '^5.24.0',
};

// React 构建工具依赖（内网 formula 基建）
const managedDevDependencies = {
  '@xhs/formula-cli': '^4',
  '@babel/preset-react': '^7',
  autoprefixer: '^10.4.27',
  postcss: '^8.5.8',
  tailwindcss: '^3.4.17',
  typescript: '^5',
};

function setDefaultTopLevel(key, value) {
  if (typeof pkg[key] === 'undefined') {
    pkg[key] = value;
    modified = true;
  }
}

function mergeManagedSectionAddOnly(sectionKey, targetValues) {
  const next = { ...(pkg[sectionKey] || {}) };
  for (const [k, v] of Object.entries(targetValues)) {
    if (typeof next[k] === 'undefined') {
      next[k] = v;
      modified = true;
    }
  }
  if (JSON.stringify(pkg[sectionKey] || {}) !== JSON.stringify(next)) {
    pkg[sectionKey] = next;
    modified = true;
  }
}

for (const [key, value] of Object.entries(managedTopLevel)) {
  setDefaultTopLevel(key, value);
}

mergeManagedSectionAddOnly('scripts', managedScripts);
mergeManagedSectionAddOnly('dependencies', managedDependencies);
mergeManagedSectionAddOnly('devDependencies', managedDevDependencies);

// 清理历史补丁遗留的 test 脚本
if (pkg.scripts && pkg.scripts.test === 'formula test') {
  delete pkg.scripts.test;
  modified = true;
}

if (modified) {
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  process.exit(0);
}

process.exit(1);
NODE
  then
    echo "package.json 已更新。"
  else
    echo "package.json 无需变更。"
  fi

  echo ""
  echo "正在同步内置基础文件..."

  # 写入 React 版 formula.config.ts 兜底（补丁包会强制覆盖此文件，这里仅作缺省保底）
  sync_text_file "formula.config.ts" <<'EOF'
import { defineConfig } from '@xhs/formula-cli'

const reactBabelPreset = [
  require.resolve('@babel/preset-react'),
  { runtime: 'automatic' },
]
const ensureReactPreset = (presets = []) => {
  const has = presets.some(p => (Array.isArray(p) ? p[0] : p) === reactBabelPreset[0])
  return has ? presets : [...presets, reactBabelPreset]
}

export default defineConfig({
  bundler: 'rspack',
  source: {
    entry: {
      index: './formula-entry.tsx',
    },
  },
  html: {
    mountId: 'root',
  },
  tooling: {
    bundlerChain: [
      (chain, { CONST }) => {
        const babelUse = chain.module.rules.get(CONST.RULE.BABEL)?.uses.get(CONST.USE.BABEL)
        babelUse?.tap((options = {}) => ({
          ...options,
          presets: ensureReactPreset(options.presets),
        }))
      },
    ],
  },
  transform: {
    include: [
      /node_modules\/tailwind-merge/,
      /node_modules\/@radix-ui/,
      /node_modules\/class-variance-authority/,
      /node_modules\/lucide-react/,
      /node_modules\/@ant-design/,
      /node_modules\/antd\/es/,
      /node_modules\/rc-[a-z]/,
    ],
  },
  output: {
    checkSensitiveWords: false,
  },
})
EOF

  echo ""
  echo "正在应用补丁包..."
  apply_patch_payload

  if [ ! -f ".npmrc" ]; then
    cat > ".npmrc" <<'EOF'
registry=http://npm.devops.xiaohongshu.com:7001/
EOF
    echo "已创建: .npmrc"
  else
    echo "已存在，跳过: .npmrc"
  fi

  echo ""
  echo "脚手架同步完成。"
  echo "merge 规则："
  echo "- package.json：仅补充缺失字段，不覆盖已有包和版本"
  echo "- formula.config.ts：文件不存在则创建，有差异则生成 *.from-template"
  echo "- fe-publish-patch-creative 中的文件：直接覆盖"
  echo ""
  echo "正在安装依赖（pnpm i）..."

  INSTALL_STAMP=".pnpm-install.done"
  if [ -d "node_modules" ] && [ -f "$INSTALL_STAMP" ] && [ "$INSTALL_STAMP" -nt "package.json" ] && { [ ! -f "pnpm-lock.yaml" ] || [ "$INSTALL_STAMP" -nt "pnpm-lock.yaml" ]; }; then
    echo "依赖无变更，跳过重复安装。"
  else
    if pnpm i; then
      touch "$INSTALL_STAMP"
      echo "依赖安装完成。"
    else
      echo "依赖安装失败，请检查网络或镜像配置。"
      exit 1
    fi
  fi

  echo ""
  echo "开始执行构建校验（pnpm run build:test）..."
  if pnpm run build:test; then
    echo "build:test 成功，启动开发服务（pnpm run dev）..."
    pnpm run dev
  else
    echo "build:test 失败，停止执行，请先修复后重试。"
    exit 1
  fi
}

main() {
  local cmd="${1:-}"

  case "$cmd" in
    apply)
      cmd_apply
      ;;
    ""|-h|--help|help)
      usage
      ;;
    *)
      echo "未知命令: $cmd"
      usage
      exit 1
      ;;
  esac
}

main "$@"
