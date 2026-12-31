# DonnieShell-Dist — Donnie 品牌壳单一分发目录

> 将 Donnie 相关代码集中到单一文件夹，用于与不同版本 DSH 融合打包分发。
> 本目录整体为**纯复制装配**，不改动三处 `client.js` 与任何原始基线源文件；唯一增量为 `kit/` 相对源 `mod-kit` 的第 16 条 H1 字标补丁 `hero-badge-base-version`（`kit/manifest/anchors/hero-badge.json`、`kit/manifest/patches.json`），配套视觉验收资产已归档至 `previews/` 与 `design/`；不含 `app.asar*` 大文件与调试/运行日志截图。
> 品牌插件 `@donnie/brand` 当前版本 `client.js@v0.17`（SHA256 `3ab5b8cb815c8fe09b52dee2f14d815242d4dce83734a684784948eeb88e44cc`）。

## 目录说明

| 目录/文件 | 内容 |
|---|---|
| `plugin/` | `@donnie/brand` 插件本体（8 文件，含 `robustness-unit-test.mjs`） |
| `kit/` | donnie-mod-kit v1：声明式 manifest（16 条补丁、5 组锚点）+ 锚点引擎 + 预检/补丁/校验/自测（42 文件，排除历史 `reports/`） |
| `assets/` | 品牌图标与开屏资源（`donnie-logo.png`、`donnie-tray.ico`、`donnie-rounded.ico`、`original-frames/`、`web/`、`desktop/`、`welcome/`） |
| `icons/` | OS 图标圆角化与资源替换脚本（7 个） |
| `source-overrides/` | 源码级覆盖层：`dsh-overrides/`（历史基线）、`tier1/`（当前参考）、`tier2/`，详见其 `README.md` |
| `tools/` | asar 手术/部署脚本与部署工具（8 个） |
| `design/` | 01–05 号设计文档与 H1 生成脚本（6 个，含正式封装说明 `05-packaging.md` 与 `make-base-version-handwritten.py`） |
| `docs/` | 套件 README / MANIFEST、2026-11-07 迁移包 README / MANIFEST |
| `previews/` | Hero 光学/跳动预览、H1 手写体字标验收预览（`hero-badge-h1-handwritten.png`）、图标预览、欢迎页预览（6 个） |
| `verification/` | `checksums.sha256`（全量校验）、`TEST-RESULTS.md`（本次复跑结果） |
| `PACKAGING.md` | **正式封装说明**（与 `design/05-packaging.md` 内容一致）：图标、开机动画、登录墙、用户面板、左侧栏伸缩、Hero 动效、两条融合路线与依赖矩阵 |

## 分发范围边界（明确排除）

- 本目录**仅包含 Donnie 品牌壳资产与 `@donnie/brand` 单一插件**，不包含「律师工作台」插件，也不包含任何其他第三方业务插件；不随包分发、不注入、不打包。
- 用户侧 Donnie 侧边栏中出现的「律师工作台」菜单项属本机另行安装的业务插件，与 Donnie 壳无关；`design/03-user-panel-collapse.md:27` 仅在记录截图观察时提及该菜单项，不是随包组件。
- 已核查：`plugin/` 仅 8 个 `@donnie/brand` 文件，`source-overrides/` 与 `kit/` 均无律师工作台代码。

## 两条融合路线入口

命名与团队封装说明（`design/05-packaging.md`）保持一致：

- **路线 A — asar 级 mod-kit（推荐、已实测，无构建链）**：见 `kit/kit.json`、`kit/manifest/`、`kit/engine/`、`design/04-mod-kit.md`。声明式锚点补丁 + 预检门禁 + 旁路产物生成 + 独立 verify；不依赖 `source-overrides/`。
- **路线 B — 源码构建（可随新版 DSH 升级）**：见 `docs/README.md` §二、`docs/MANIFEST.md`、`source-overrides/README.md`。拉新版 DSH 源码 → `tier1/` 整文件覆盖 → 人工重放 tier2 5 个合并点 → 复制 `plugin/` 至 `donnie/brand/` → `pnpm install && pnpm run build && pnpm run package:desktop:win:x64:unsigned`。

## H1 `Base Version` 字标补丁与实机基线（2026-12-31）

- 第 16 条补丁 ID `hero-badge-base-version`（`kit/manifest/patches.json`、`kit/manifest/anchors/hero-badge.json`、`kit/kit.json`）：目标条目 `dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js`，940306 → 940073 B，diff 2 hunk / +2 / -8 行；CSS `.{H}_variantBadge`（当前 hash `u9aQzG_`）与 JSX 双 span `for`/`base` → 单串 `Base Version`，保留 `aria-hidden: "true"`。
- H1 规格：`"Segoe Script"` Bold 12.5px/16px、`letter-spacing:0`、`font-style:normal`、color 与 `.5px` border-bottom 均用 `var(--dsw-alias-state-error-primary)`、`padding-bottom:3px`、`padding-right:2.2px`、`margin-right:-2.2px`、`transform:translateY(.8px)`；JS 字符串内写作 `font-family:\"Segoe Script\"`（保留反斜杠转义）。
- 视觉验收：`previews/hero-badge-h1-handwritten.png`，生成脚本 `design/make-base-version-handwritten.py`；未新增 D17 依赖，沿用 D14/D15 与锚点门禁，前 15 条补丁零改动。
- 已部署实机 `app.asar`（已部署）：旁路基线 `app.asar.badge-h1` SHA256 `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`，部署前备份 `app.asar.bak-<ts>`（前版 `app.asar.bak-<ts>`）；QA Round 2 GO，插件单测 158/158、kit 测试 45/45（anchor 19 / manifest 9 / precheck 9 / engine 8）。

## 校验命令

```bash
# 1. 全量文件完整性（GNU 格式 `<SHA256>  <相对路径>`，可直接 sha256sum -c）
sha256sum -c verification/checksums.sha256

# 2. 三处 client.js 一致性（源 + 本目录两处）
sha256sum ../donnie-shell/donnie-plugin/client.js plugin/client.js kit/plugin/client.js

# 3. 插件健壮性单测（158 用例）
node plugin/robustness-unit-test.mjs

# 4. kit 单测（45 用例；其中 3 条硬验收依赖外部 asar 基线）
node --test kit/tests/*.test.mjs
```

在 Windows 无 `sha256sum` 时可用 `Get-FileHash -Algorithm SHA256`，或 Python 逐行核对 `verification/checksums.sha256`。

## 部署红线

1. **严禁**直接修改 `%LOCALAPPDATA%\Programs\Donnie\resources\app.asar`；所有手术先输出旁路产物并做 integrity + 自校验，部署脚本需先确认 Donnie 已退出，不杀进程、不自动启动 Donnie。
2. **严禁**放任官方自动更新通道：`electron-builder-config.mjs` 必须关闭官方更新或改自有更新通道。
3. `kit/` 的锚点预检 FAIL 即中止，除 D14 外不得使用 `--force`；锚点漂移时按新版源码重新提取并更新 manifest，不要篡改测试断言。
4. 图标替换脚本（`replace-exe-icon.py`、`replace-donnie-resource-icons.py`）内置 Donnie 运行守卫与备份回滚，勿在 Donnie 运行时执行。
5. 本机环境禁用 `fs.cpSync` 递归复制整个目录树（触发 `0xC0000409`），批量复制请逐文件处理。

## 已知边界（跨机分发）

- `kit/manifest/anchors/bootflow.json` 的 4 条 canary 补丁写死本机日志路径；为保持已验证补丁数据与旁路/实机 asar SHA256 不变，本目录未改动该补丁数据，**跨机分发前需按目标机调整或移除**。
- `kit/tests/engine.test.mjs` 的 3 条外部 asar 硬验收可通过 `DSH_ASAR_V13` 与 `LOCALAPPDATA` 指定基线；目标机无基线时自动 skip，其余 42 条不依赖外部 asar。
