# Donnie 发布套件 — 三平台安装包打包指南

> 生成：2026-11-04 ｜ Donnie = DSH（DeepSeek Harness）品牌壳，模型服务唯一来源 ai.imatrix.cc
> 本套件自包含：新机器上不需要回看任何对话记录即可完成三类安装包的封装。

## 一、套件里有什么（需要一起转移的全部内容）

```
donnie-release-kit/
├── README.md            ← 本指南
├── MANIFEST.txt         ← 仓库基线 commit + 20 个改动文件清单 + 3 个待删文件
├── donnie-plugin/       ← Donnie 定制插件（8 文件，含 46 用例健壮性单测）
└── dsh-overrides/       ← 对 DSH 仓库的全部改动（按仓库原路径摆放，覆盖式应用）
```

转移方式：整个 `donnie-release-kit/` 文件夹拷走即可（约几 MB，AirDrop/U 盘/网盘均可）。
本机其余与 Donnie 相关的内容（`~/.dsh/` 开发 profile、WorkBuddy 项目记忆）都是开发态数据，打包不需要。

## 二、目标机器环境要求（三类构建通用）

| 依赖 | 版本 | 说明 |
|------|------|------|
| Node.js | >= 24.9.0（本机验证版 v24.22.2） | |
| pnpm | 11.28.5（仓库 packageManager 锁定） | `corepack enable && corepack prepare pnpm@11.28.5 --activate` |
| Git | 任意新版 | 用于 clone 仓库基线 |
| 网络 | 可访问 npm registry + GitHub | electron-builder / @electron/get 会下载对应平台 Electron 发行包 |

**打包环境两个必设开关（本机实测踩坑）**：

- `NODE_OPTIONS=` 清空：WorkBuddy 等宿主注入的文件代理 shim 会拦截 pnpm 的符号链接并超时，导致 `pnpm install` 失败；
- `NODE_USE_ENV_PROXY=1`：Node 原生 `fetch` 默认不读 `HTTP_PROXY/HTTPS_PROXY`，`prepare:runtime` 下载 Electron 会报 `TypeError: fetch failed`；Node 24+ 用此开关让 fetch 走环境代理（国内机器也可改用 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`）。
- 完整命令示例：`NODE_OPTIONS= NODE_USE_ENV_PROXY=1 pnpm run package:desktop:mac:x64:unsigned`；
- `ELECTRON_BUILDER_BINARIES_MIRROR=https://registry.npmmirror.com/-/binary/electron-builder-binaries/`：国内网络下 electron-builder 从 GitHub 拉 `icons-bundle.tar.gz` 常返回 502；指定该镜像（或预先把校验值为
  `4e5bb546c9d3ab0c2bbacc22857467bf415f742a34c2be9dd138779d2fc066f9` 的 tarball 放到
  `~/Library/Caches/electron-builder/icons@1.2.3/icons-bundle.tar.gz`）即可跳过该下载。

## 三、新机器标准流程（三类版本共同的准备工作）

```bash
# 1. 取仓库基线（commit 见 MANIFEST.txt）
git clone https://github.com/deepseek-ai/deepseek-harness
cd deepseek-harness
git checkout 8bd073392e

# 2. 应用 Donnie 改动：把 dsh-overrides/ 里的内容按原路径覆盖进仓库
#    （macOS/Linux: cp -R dsh-overrides/* . ；Windows: 资源管理器整层覆盖）
cp -R <套件路径>/dsh-overrides/* .

# 3. 删除 3 个旧鲸鱼文件（清单见 MANIFEST.txt「需要在目标机器删除的文件」）
rm packages/client/ui-chat/src/client/assets/running-whale@2x.png
rm packages/client/ui-chat/src/client/chat/RunningWhaleTail.tsx
rm packages/client/ui-chat/tests/running-whale-tail.client.spec.tsx

# 4. 安装依赖并跑门禁（必须 10 项全过再打包）
pnpm install
pnpm run build
```

**插件预装接线（已完成，本套件已携带全部改动文件）**：
开发机是 `dsh plugin add` 软链挂载；正式包改为预装。落地的四步：

1. 把 `donnie-plugin/` 整个目录复制成仓库根下的 `donnie/brand/`（**不要**放进 `packages/*/*` 或 `apps/*`：会被全局 tsdown 当成 TS 包要求 `lib/types` 入口、被 release family 当发布成员，导致门禁失败）；
2. `pnpm-workspace.yaml` 的 packages 加 `- donnie/*`（使 pnpm 识别为 workspace 包）；
3. `packages/util/official-bundles/src/bundles.ts` 的 `PROFILE_TEMPLATES.web.bundles` 加 `'@donnie/brand'`（首次启动自动预装）；`apps/cli/package.json` 的 dependencies 加 `"@donnie/brand": "workspace:*"`（打进运行时依赖闭包）；
4. `apps/desktop/scripts/package-target.ts` 的 `pack()` 里，在 desktop-host pack 之后补一条 `--dir donnie/brand pack --pack-destination <packedDsh>`（独立目录不属于 release family，需显式打成 tgz 才能进入 prepare:packages 的依赖闭包）。

上述 4 个文件都在 `dsh-overrides/` 里按原路径备好。`NODE_OPTIONS= pnpm install && NODE_OPTIONS= pnpm run build`（WorkBuddy 环境注入的 fs shim 会拦截符号链接超时，必须清空 NODE_OPTIONS）；门禁 10/10 通过（2026-11-05 接线后复验）。

## 四、三类安装包（按构建主机分）

| 目标包 | 构建主机要求 | 命令 | 产物 |
|--------|-------------|------|------|
| **Intel 版 DMG**（mac-x64） | 任意 Mac（Intel 或 M 系列） | `pnpm run package:desktop:mac:x64:unsigned` | `donnie-{版本}-mac-x64.dmg` |
| **M 系列版 DMG**（mac-arm64） | **必须 Apple Silicon Mac**（脚本硬性校验） | `pnpm run package:desktop:mac:arm64:unsigned` | `donnie-{版本}-mac-arm64.dmg` |
| **Windows 安装包**（win-x64） | **必须 Windows x64 机器**（脚本硬性校验） | `pnpm run package:desktop:win:x64:unsigned` | `donnie-{版本}-win-x64.exe`（NSIS 安装器） |

产物输出位置：`apps/desktop/.desktop-build/targets/<目标>/unsigned-artifacts/`

云上替代：三类包也可以用 GitHub Actions 一次出齐——`macos-13`（Intel）/ `macos-14+`（M 系列）/ `windows-latest`（Win x64）三种 runner 与三类构建主机一一对应。

## 五、签名与分发提示（正式给客户前）

- **macOS 未签名包**：客户首次打开需「右键 → 打开」绕过 Gatekeeper；正式分发建议 Apple Developer ID 签名 + 公证（$99/年），打包脚本已内置签名/公证钩子（环境变量驱动，见 `apps/desktop/scripts/` 下 macos-sign 相关文件）；
- **Windows 未签名包**：SmartScreen 会拦截；正式分发需代码签名证书（仓库已有签名缓存与 signtool 接线，`DSH_DESKTOP_WINDOWS_*` 环境变量注入即可）。

## 六、已验证状态（截至 2026-11-05 中午）

- Web 预览全链路（注册 → 登录 → Key 回写 → 模型调用 → 账户卡真实数据）：✅ 实测通过
- 健壮性三层测试（单测 46 + 代理 7 + 浏览器乱操作 7）：✅ 全绿
- 宿主构建门禁 10/10：✅（2026-11-05 接线后复验）
- 插件预装接线：✅ 全新安装包 app.asar 内含 @donnie/brand 全部 11 个文件
- **Intel Mac DMG（mac-x64 unsigned）：✅ 本机实测产出**（283MB，挂载验证 Donnie.app / app.asar / 无自动更新配置）
- M 系列 DMG / Windows exe：⚠️ 受构建主机架构限制，本机无法产出（见第四节）；需在对应主机或 CI runner 上执行

**本机 Intel 打包实测踩坑补充**：磁盘需 ≥4GB 可用（构建中间产物峰值约 3GB，`pnpm store prune` 可回收孤立缓存）；`icons-bundle.tar.gz` 下载 502 时按第二节镜像方案处理；最后一步也可复用中间产物单跑 electron-builder（需补 `DSH_DESKTOP_APP_ID=com.deepseek.harness` 等环境变量）。

**2026-11-05 午后追加（第二轮修复包）**：
- 品牌文案清零：desktop locale.ts 88 处 + main.ts About 面板 + 三个 client 包 locales 64 处的「DeepSeek Harness」全部改为 Donnie；8 语言欢迎引导语改为「登录 Donnie 账号」语境；退出确认弹窗现为「退出 Donnie？」；
- 应用图标透明化：三张 resources PNG 用极坐标环检测抠出甜甜圈主体（孔透空、背景全透明、边缘羽化）；
- CLI 启动器修复：`apps/desktop/cli/dsh` 原硬编码官方二进制名，改为动态读 CFBundleExecutable（dsh.cmd 同步指向 Donnie.exe）；
- 登录/注册弹窗误触保护：点击遮罩不再关闭（仅 ✕ 或 Esc）；
- 隐私实证：app.asar 全文扫描无会话名/用户名/JWT/凭据（命中项均为第三方库示例文档与测试用例）；
- 磁盘极限应对：`hdiutil -srcfolder` 直出压缩 DMG（用 APFS clonefile 组装 staging 零占用），绕开 dmgbuild 需 1GB+ 临时镜像的峰值；代价是 DMG 无安装背景图（卷图标保留），磁盘宽裕后可用标准命令重打完整版。
