#!/bin/bash

# 为 Muse 生成的项目设置 Vite 本地调试环境
# 支持 Vue 和 React Native Web 两种项目类型
# 使用方法: ./init.sh

echo "🚀 开始设置 Vite 配置文件..."
echo ""

# 检测 Node.js
if command -v node &> /dev/null; then
    NODE_VERSION=$(node --version)
    echo "✅ Node.js 已安装: $NODE_VERSION"
else
    echo "❌ Node.js 未安装"
    echo ""
    echo "请先安装 Node.js:"
    echo "  macOS: brew install node"
    echo "  或访问: https://nodejs.org/"
    echo "  或使用 nvm: nvm install node"
    exit 1
fi

# 检测 npm
if command -v npm &> /dev/null; then
    NPM_VERSION=$(npm --version)
    echo "✅ npm 已安装: $NPM_VERSION"
else
    echo "❌ npm 未安装"
    echo ""
    echo "请先安装 npm 或重新安装 Node.js"
    exit 1
fi

echo ""

# 检查 package.json 是否存在
if [ ! -f "package.json" ]; then
    echo "❌ 未找到 package.json"
    exit 1
fi

# 检测项目类型：react-native-web 依赖存在则为 RN Web 项目，否则为 Vue 项目
echo "🔍 检测项目类型..."
if node -e "const pkg=JSON.parse(require('fs').readFileSync('package.json','utf-8')); process.exit(pkg.dependencies && pkg.dependencies['react-native-web'] ? 0 : 1)" 2>/dev/null; then
    PROJECT_TYPE="rn"
    echo "✅ 检测到 React Native Web 项目"
else
    PROJECT_TYPE="vue"
    echo "✅ 检测到 Vue 项目"
fi
echo ""

# 0. 自动更新 package.json
echo "📝 正在更新 package.json..."
NODE_SCRIPT="
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
let modified = false;

if (!pkg.scripts) pkg.scripts = {};
const requiredScripts = {
  dev: 'vite',
  build: 'vite build',
  'build:outside': 'bash build.sh',
  'dev:formula': 'bash fe-patch.sh apply',
  preview: 'vite preview'
};
for (const [key, value] of Object.entries(requiredScripts)) {
  if (pkg.scripts[key] !== value) {
    pkg.scripts[key] = value;
    modified = true;
  }
}

if (!pkg.devDependencies) pkg.devDependencies = {};
const isRN = process.env.PROJECT_TYPE === 'rn';
const requiredDeps = isRN ? {
  '@vitejs/plugin-react': '^4.2.1',
  'vite': '^5.0.8'
} : {
  '@vitejs/plugin-vue': '^4.5.2',
  'typescript': '^5.3.3',
  'vite': '^5.0.8',
  'vue-tsc': '^1.8.25'
};
for (const [key, value] of Object.entries(requiredDeps)) {
  if (pkg.devDependencies[key] !== value) {
    pkg.devDependencies[key] = value;
    modified = true;
  }
}

if (modified) {
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
  process.exit(0);
} else {
  process.exit(1);
}
"

if PROJECT_TYPE=$PROJECT_TYPE node -e "$NODE_SCRIPT"; then
    echo "✅ 已更新 package.json"
else
    echo "⏭️  package.json 已包含所需配置，跳过"
fi

# 1. 创建或更新 vite.config.ts
if [ -f "vite.config.ts" ]; then
    echo "📝 vite.config.ts 已存在，检查并更新配置..."
    # 仅补充 open: true，保持其余配置不变，对 Vue 和 RN 都适用
    NODE_SCRIPT="
    const fs = require('fs');

    function findMatchingBrace(str, startPos) {
      let braceCount = 1;
      let pos = startPos + 1;
      while (pos < str.length && braceCount > 0) {
        if (str[pos] === '{') braceCount++;
        if (str[pos] === '}') braceCount--;
        pos++;
      }
      return pos - 1;
    }

    function mergeServerConfig(content) {
      // 已有 open: true，无需修改
      if (content.match(/open\\s*:\\s*true/)) {
        return null;
      }

      const serverIndex = content.indexOf('server:');
      if (serverIndex !== -1) {
        // server 块已存在，在块内追加 open: true
        const braceStart = content.indexOf('{', serverIndex);
        if (braceStart !== -1) {
          const braceEnd = findMatchingBrace(content, braceStart);
          const serverBlock = content.substring(braceStart + 1, braceEnd);
          const beforeServer = content.substring(0, serverIndex);
          const lastNewline = beforeServer.lastIndexOf('\\n');
          const baseIndent = beforeServer.substring(lastNewline + 1).match(/^\\s*/)?.[0] || '  ';
          const propIndent = baseIndent + '  ';
          const cleanedContent = serverBlock.trim();
          const needsComma = cleanedContent && !cleanedContent.endsWith(',');
          const newServerContent = serverBlock + (needsComma ? ',' : '') + '\\n' + propIndent + 'open: true';
          return content.substring(0, braceStart + 1) + newServerContent + content.substring(braceEnd);
        }
      } else {
        // server 块不存在，在 defineConfig 对象末尾添加完整 server 配置
        const configStart = content.indexOf('defineConfig(');
        if (configStart !== -1) {
          const objStart = content.indexOf('{', configStart);
          if (objStart !== -1) {
            const objEnd = findMatchingBrace(content, objStart);
            const configContent = content.substring(objStart + 1, objEnd);
            const beforeConfig = content.substring(0, objStart);
            const lastNewline = beforeConfig.lastIndexOf('\\n');
            const baseIndent = beforeConfig.substring(lastNewline + 1).match(/^\\s*/)?.[0] || '  ';
            const propIndent = baseIndent + '  ';
            const cleanedConfig = configContent.trim();
            const needsComma = cleanedConfig && !cleanedConfig.endsWith(',');
            const serverConfig = (needsComma ? ',' : '') + '\\n' + propIndent + 'server: {\\n' +
              propIndent + '  port: 3000,\\n' +
              propIndent + '  open: true\\n' +
              propIndent + '}';
            const newConfigContent = configContent + serverConfig;
            return content.substring(0, objStart + 1) + newConfigContent + content.substring(objEnd);
          }
        }
      }
      return null;
    }

    try {
      const content = fs.readFileSync('vite.config.ts', 'utf-8');
      const newContent = mergeServerConfig(content);
      if (newContent && newContent !== content) {
        fs.writeFileSync('vite.config.ts', newContent);
        console.log('已添加 open: true 配置到 server');
        process.exit(0);
      } else {
        console.log('vite.config.ts 已包含 open: true 配置，跳过');
        process.exit(1);
      }
    } catch (err) {
      console.error('更新失败:', err.message);
      process.exit(1);
    }
    "

    if node -e "$NODE_SCRIPT"; then
        echo "✅ 已更新 vite.config.ts，添加 open: true 配置"
    else
        echo "⏭️  vite.config.ts 已包含 open: true 配置，跳过"
    fi
else
    if [ "$PROJECT_TYPE" = "rn" ]; then
cat > vite.config.ts << 'EOF'
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // 用数组形式保证 alias 按顺序匹配，具体路径必须排在通配前面
    alias: [
      {
        // react-native-fs 使用 Flow 类型注解（?Date 等），esbuild 无法解析，
        // 且文件系统 API 在 Web 上无法运行，直接用空桩替代
        find: 'react-native-fs',
        replacement: path.resolve(__dirname, 'stubs/react-native-fs.js'),
      },
      {
        // 覆盖 codegenNativeComponent 子路径（Fabric 原生组件注册，Web 不需要）
        find: 'react-native/Libraries/Utilities/codegenNativeComponent',
        replacement: path.resolve(__dirname, 'stubs/codegenNativeComponent.js'),
      },
      {
        // codegenNativeCommands 声明原生视图命令（play/pause 等），
        // Web 上将每个命令映射为空函数
        find: 'react-native/Libraries/Utilities/codegenNativeCommands',
        replacement: path.resolve(__dirname, 'stubs/codegenNativeCommands.js'),
      },
      {
        // 覆盖所有其他 react-native/* 子路径（如各 Libraries 模块），
        // 用通用空桩接管，避免因文件名被当目录而报 "Could not read from file" 错误
        find: /^react-native\/.+/,
        replacement: path.resolve(__dirname, 'stubs/rn-subpath-stub.js'),
      },
      {
        // 精确匹配 react-native 主入口，通过 stub re-export react-native-web 并补齐 native-only API
        find: /^react-native$/,
        replacement: path.resolve(__dirname, 'stubs/react-native.js'),
      },
    ],
    extensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js'],
  },
  optimizeDeps: {
    esbuildOptions: {
      // 部分 RN 第三方库（如 react-native-fs）在 .js 文件中使用了 TypeScript 类型注解，
      // 需要将 .js 文件以 tsx loader 解析，否则 esbuild 遇到 `: string` 等语法会报错
      loader: { '.js': 'tsx' },
    },
  },
  define: {
    // RN 代码中常用 global 对象，在浏览器环境映射到 globalThis
    global: 'globalThis',
    // 部分 RN 包（如 lottie-react-native）引用 process.env，
    // 浏览器没有 process 全局变量，需在构建期静态注入
    'process.env': '{}',
  },
  server: {
    port: 3000,
    open: true,
  },
});
EOF
    else
cat > vite.config.ts << 'EOF'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 3000,
    open: true
  }
})
EOF
    fi
    echo "✅ 已创建 vite.config.ts"
fi

# 2. 创建 tsconfig.json（两种项目类型内容不同）
if [ -f "tsconfig.json" ]; then
    echo "⏭️  tsconfig.json 已存在，跳过"
else
    if [ "$PROJECT_TYPE" = "rn" ]; then
cat > tsconfig.json << 'EOF'
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": false
  },
  "include": ["**/*.ts", "**/*.tsx"],
  "exclude": ["node_modules"]
}
EOF
    else
cat > tsconfig.json << 'EOF'
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "module": "ESNext",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "skipLibCheck": true,

    /* Bundler mode */
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "preserve",

    /* Linting */
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["**/*.ts", "**/*.d.ts", "**/*.tsx", "**/*.vue"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
EOF
    fi
    echo "✅ 已创建 tsconfig.json"
fi

# 3. tsconfig.node.json 和 env.d.ts 仅 Vue 项目需要
if [ "$PROJECT_TYPE" = "vue" ]; then
    if [ -f "tsconfig.node.json" ]; then
        echo "⏭️  tsconfig.node.json 已存在，跳过"
    else
cat > tsconfig.node.json << 'EOF'
{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true
  },
  "include": ["vite.config.ts"]
}
EOF
        echo "✅ 已创建 tsconfig.node.json"
    fi

    if [ -f "env.d.ts" ]; then
        echo "⏭️  env.d.ts 已存在，跳过"
    else
cat > env.d.ts << 'EOF'
/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
EOF
        echo "✅ 已创建 env.d.ts"
    fi
fi

# 4. stubs/ 仅 React Native Web 项目需要
if [ "$PROJECT_TYPE" = "rn" ]; then
    mkdir -p stubs

    if [ -f "stubs/react-native.js" ]; then
        echo "⏭️  stubs/react-native.js 已存在，跳过"
    else
cat > stubs/react-native.js << 'EOF'
// Re-export everything react-native-web provides (no default export)
export * from 'react-native-web';

// 补齐 react-native-web 未导出的 native-only API，
// 避免在 Web 环境下因引用这些 API 而报错
export const TurboModuleRegistry = {
  get: () => null,
  getEnforcing: () => ({}),
};

export const NativeModules = {};

export const NativeEventEmitter = class {
  addListener() { return { remove() {} }; }
  removeAllListeners() {}
};
EOF
        echo "✅ 已创建 stubs/react-native.js"
    fi

    if [ -f "stubs/codegenNativeComponent.js" ]; then
        echo "⏭️  stubs/codegenNativeComponent.js 已存在，跳过"
    else
cat > stubs/codegenNativeComponent.js << 'EOF'
// Web 环境桩文件：codegenNativeComponent 是 RN Fabric 原生 API，
// 在 Web 上不需要实际实现，返回空组件避免构建报错
export default function codegenNativeComponent(_componentName, _options) {
  return function NativeStub() { return null; };
}
EOF
        echo "✅ 已创建 stubs/codegenNativeComponent.js"
    fi

    if [ -f "stubs/codegenNativeCommands.js" ]; then
        echo "⏭️  stubs/codegenNativeCommands.js 已存在，跳过"
    else
cat > stubs/codegenNativeCommands.js << 'EOF'
// Web 环境桩文件：codegenNativeCommands 在 RN 中用于声明原生视图命令（如 play/pause）。
// Web 上没有原生视图管理器，将每个命令映射为空函数，避免调用时报错
export default function codegenNativeCommands({ supportedCommands }) {
  return Object.fromEntries(supportedCommands.map(cmd => [cmd, () => {}]));
}
EOF
        echo "✅ 已创建 stubs/codegenNativeCommands.js"
    fi

    if [ -f "stubs/react-native-fs.js" ]; then
        echo "⏭️  stubs/react-native-fs.js 已存在，跳过"
    else
cat > stubs/react-native-fs.js << 'EOF'
// react-native-fs 是 RN 原生文件系统模块，Web 环境下无法运行，
// 用空桩替代以避免 Flow 类型注解导致 esbuild 解析失败
const RNFS = {
  readFile: () => Promise.resolve(''),
  writeFile: () => Promise.resolve(),
  exists: () => Promise.resolve(false),
  unlink: () => Promise.resolve(),
  mkdir: () => Promise.resolve(),
  readDir: () => Promise.resolve([]),
  stat: () => Promise.resolve({}),
  copyFile: () => Promise.resolve(),
  moveFile: () => Promise.resolve(),
  downloadFile: () => ({ promise: Promise.resolve({ statusCode: 0, bytesWritten: 0 }) }),
  stopDownload: () => {},
  DocumentDirectoryPath: '',
  CachesDirectoryPath: '',
  TemporaryDirectoryPath: '',
  LibraryDirectoryPath: '',
  ExternalDirectoryPath: '',
  ExternalCachesDirectoryPath: '',
  MainBundlePath: '',
};

export default RNFS;
export const {
  readFile, writeFile, exists, unlink, mkdir, readDir, stat,
  copyFile, moveFile, downloadFile, stopDownload,
  DocumentDirectoryPath, CachesDirectoryPath, TemporaryDirectoryPath,
  LibraryDirectoryPath, ExternalDirectoryPath, ExternalCachesDirectoryPath,
  MainBundlePath,
} = RNFS;
EOF
        echo "✅ 已创建 stubs/react-native-fs.js"
    fi

    if [ -f "stubs/rn-subpath-stub.js" ]; then
        echo "⏭️  stubs/rn-subpath-stub.js 已存在，跳过"
    else
cat > stubs/rn-subpath-stub.js << 'EOF'
// 通用 React Native 子路径桩文件
// 匹配所有 react-native/Libraries/* 等子路径导入（如 codegenNativeCommands）。
// 默认导出用函数而非 null，兼容被当作工厂函数调用的场景（codegenNativeCommands 等）
export default function rnSubpathStub() { return {}; }
EOF
        echo "✅ 已创建 stubs/rn-subpath-stub.js"
    fi
fi

# 5. 创建 .npmrc
if [ -f ".npmrc" ]; then
    echo "⏭️  .npmrc 已存在，跳过"
else
cat > .npmrc << 'EOF'
registry=http://npm.devops.xiaohongshu.com:7001/
EOF
    echo "✅ 已创建 .npmrc"
fi

echo ""
echo "✨ 配置完成！"

echo ""
echo "📦 开始安装依赖..."
if npm install --legacy-peer-deps; then
    echo ""
    echo "✅ 依赖安装完成！"
    echo ""
    echo "🚀 启动开发服务器..."
    npm run dev
else
    echo ""
    echo "❌ 依赖安装失败"
    exit 1
fi
