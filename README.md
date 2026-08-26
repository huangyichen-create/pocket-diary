## 三种使用方式

下载的项目支持三个层级，按需选择：

---

### Tier 1（必选）— 基础 Vite 启动

在**含 `package.json` 的项目根目录**执行：

```bash
bash init.sh
```

脚本会自动完成：
- 检测并安装 pnpm
- 补充 `vite.config.ts`、`tsconfig.json`、`.npmrc` 等基础配置
- 合并 `package.json`（补充缺失字段，不覆盖已有内容）
- 安装依赖、启动开发服务器

完成后日常开发直接：

```bash
npm run dev
```

> 不依赖内网，适合外网环境开箱即用。

---

### Tier 2（可选）— 切换为 formula 基建 走FE发布流程

> 需要能访问小红书内网，安装 `@xhs/formula-cli`、`@xhs/launcher` 等内网包。

在 Tier 1 初始化完成后执行：

```bash
npm run dev:formula
# 等价于: bash fe-patch.sh apply
```

脚本会：
- 将 `package.json` 的脚本和依赖补充为 formula 体系（`formula dev`、`formula build` 等）
- 同步 `formula.config.ts`、`index.ts`（用 `@xhs/launcher` 替换标准 Vue createApp）等骨架文件
- 解压 `fe-publish-patch.zip`，按 `overwrite-files.txt` 声明的文件强制覆盖，其余文件生成 `*.from-template` 供手动合并
- 安装依赖并启动（`formula dev`）

执行后 `npm run dev` 会切换为 `formula dev`。

---

### Tier 3（可选）— 构建纯外网可用的产物，走三方产物发布

> 需要能访问内网拉取初始数据，之后产物可脱离内网运行。

```bash
bash build.sh
# 等价于: npm run build:outside
```

脚本会：
1. 连接内网接口，拉取业务数据（笔记列表、Logo）保存到 `scripts/asset-cache/`
2. 运行 `scripts/localize-assets.mjs fetch`，下载所有内网 CDN 资源（CSS、JS、字体等）到本地缓存
3. 安装依赖、执行 `vite build`
4. 运行 `scripts/localize-assets.mjs post`，将 `dist/` 中所有内网 URL 替换为本地资源路径
5. 注入 fetch 拦截器，将运行时 API 调用映射到本地预置数据

产物在 `dist/`，可部署到任意外网静态托管服务。

---

## 常用命令速查

| 命令 | 层级 | 说明 |
|------|------|------|
| `bash init.sh` | Tier 1 | 初始化项目（首次使用） |
| `npm run dev` | Tier 1 | 本地开发（Vite） |
| `npm run preview` | Tier 1 | 预览构建产物 |
| `npm run dev:formula` | Tier 2 | 切换为内网 formula 基建 |
| `npm run build` | Tier 2 | formula 生产构建 |
| `npm run build:test` | Tier 2 | formula test 环境构建 |
| `bash build.sh` | Tier 3 | 构建纯外网产物 |

## 参考文档

常见问题与更多说明见：[FAQ（内部文档）](https://docs.xiaohongshu.com/doc/42e567fe015d4dad4a09b41627acc16c?anchorLinkId=block-a9c4ff17cea560fa34a5fe56ff33482c)
