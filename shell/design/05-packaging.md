# 设计 05 · Donnie 壳封装与多版本 DSH 融合说明

> 定位：随 `DonnieShell-Dist/` 分发的正式封装说明（packaging specification）。
> 生成：2026-12-30 ｜ 更新：2026-12-31（第 16 条 H1 字标补丁整合与实机部署对齐）｜ 上游依据：`MANIFEST.md`、`design/01`–`04`、`mod-kit/kit.json`、`manifest/patches.json`（16 条）、`manifest/dependencies.json`（D01–D16，未新增 D17）、`manifest/anchors/*.json`（5 组）、`donnie-plugin/client.js@v0.17`、`donnie-plugin/index.js@v0.7.1`、`Donnie-迁移包-20261107/donnie-release-kit/MANIFEST.txt` 与 `README.md`、根目录图标与开屏脚本。
> 使用方式：随 `DonnieShell-Dist/` 分发的正式封装说明；根目录 `PACKAGING.md` 与 `design/05-packaging.md` 内容一致。

## 命名约定（避免 A/B 混淆）

本封装说明与团队任务口径、`DonnieShell-Dist/README.md`、`DonnieShell-Dist/source-overrides/README.md` 统一：**路线 A = asar 级 mod-kit（推荐、已实测）**，对应 `kit/`；**路线 B = 从 DSH 源码构建新包**，对应 `source-overrides/` + `plugin/`。

---

## 一、总览与分发形态

### 1.1 单一分发目录

全部 Donnie 相关代码集中于 `shell/`（173 文件，含正式封装说明 `PACKAGING.md`、`design/05-packaging.md` 与 `verification/checksums.sha256`；整体纯复制装配，`kit/` 第 16 条 H1 字标补丁为 Dist 相对源 mod-kit 的增量，三处 `client.js` 与原始基线源文件零改动）。所有融合工作围绕该目录进行：对**已安装 DSH** 做 asar 手术走 `kit/`；对**新版 DSH 源码**重新构建走 `source-overrides/` + `plugin/`。

| 层 | 文件数 | 职责 | 属性 |
|---|---:|---|---|
| `plugin/` | 8 | `@donnie/brand` v0.1.0 插件本体：`client.js`(v0.17)、`index.js`(v0.7.1)、`cordis.patch.yml`、`icon.svg`、`locale/{en,zh}.json`、`package.json`、`robustness-unit-test.mjs` | **运行时必需**（两条路线共用） |
| `kit/` | 42 | `donnie-mod-kit` v1.0.0：`kit.json`、`manifest/patches.json`(16)、`manifest/dependencies.json`(D01–D16，未新增 D17)、`manifest/anchors/*.json`(5 组，含 `hero-badge.json`)、`assets/`、`plugin/client.js`、`engine/*.mjs|.ps1`、`tools/`、`tests/` | **运行时必需**（路线 A 全部；不含历史 `reports/`） |
| `assets/` | 22 | 品牌资产：`donnie-logo.png`、`donnie-rounded.ico`、`donnie-tray.ico`、`desktop/`(icon.png/icon-macos.png/icon-windows.png/donnie.icns)、`web/`(6 文件)、`original-frames/`(盘点快照)、`welcome/`(部署态 CSS/JS 摘录 + `donnie-welcome.png`) | **运行时必需**（图标/欢迎页/源码构建）+ 历史对照 |
| `icons/` | 7 | OS 图标盘点、生成、资源替换与 PE 图标替换脚本（`icon-audit.py`、`generate-donnie-icons.py`、`replace-donnie-resource-icons.py`、`replace-exe-icon.py`、`crop_logo.py`、`crop-logo.ps1`、`fix-donnie-icon.ps1`） | **开发工具**（分发给运维，非应用运行时） |
| `source-overrides/` | 66 | 源码级覆盖层：`dsh-overrides/`(历史基线 36 文件，不含 `.DS_Store`)、`tier1/`(28 文件当前参考)、`tier2/`(仅 `pnpm-workspace.yaml` 1 文件)、`README.md` | **路线 B 开发工具**；`dsh-overrides/` 属**历史归档** |
| `tools/` | 8 | asar 手术/部署脚本（`repack-bootflow.js`、`repack-sidebar.js`、`repack-sidebar-rail.js`、`patch-bootflow-fixed.js`、`patch-welcome.js`、`deploy-*.ps1`、`replace-asar.ps1`） | **开发工具/历史归档**（已被 `kit/` 收编，保留可追溯） |
| `design/` | 6 | 01–05 号设计文档与 H1 字标生成脚本 `make-base-version-handwritten.py` | **设计归档** |
| `docs/` | 4 | `MANIFEST.md`、`README.md`、`MANIFEST.release-kit-20261107.txt`、`README.release-kit-20261107.md` | **文档/历史归档** |
| `previews/` | 6 | Hero 光学/跳动预览、H1 手写体字标验收图 `hero-badge-h1-handwritten.png`、图标预览、欢迎页预览 | **视觉验收归档** |
| `verification/` | 2 | `checksums.sha256`（172 行，GNU `sha256sum -c` 格式，覆盖除自身外全部 172 文件）、`TEST-RESULTS.md`（158 + 45 用例复跑结果） | **分发校验** |

### 1.2 明确不携带的内容

- **不携带任何 `app.asar*` 大文件**（本机 `app.asar.*` 约 226MB，共十余份旁路/备份产物）；运行时直接操作用户已安装 DSH 的 asar，或由源码构建生成。
- **不携带 DSH 基线源码**与 `app.asar.unpacked/`（1567 个 unpacked 节点）。
- 不携带 `mod-kit/reports/` 历史预检/应用报告、运行日志（`_boot-canary.log`、`_deploy-*.log`）、调试截图、`_icon-audit/` 与 `_icon-out/` 之外的临时产物，以及历史旧版 `donnie-plugin/client.js`（`18de0a7d…d49`）。
- `plugin/client.js`、`kit/plugin/client.js` 与源 `donnie-shell/donnie-plugin/client.js` 三处 SHA256 均为 `3ab5b8cb815c8fe09b52dee2f14d815242d4dce83734a684784948eeb88e44cc`（v0.17）。

### 1.3 分发范围边界 / 明确排除

1. **本分发目录仅包含 Donnie 品牌壳资产与 `@donnie/brand` 单一插件**；**不包含「律师工作台」插件或任何第三方业务插件**，不随包分发、不注入、不打包。分发目录内插件层只有 `plugin/` 的 8 个 `@donnie/brand` 文件（`client.js`、`index.js`、`cordis.patch.yml`、`icon.svg`、`locale/en.json`、`locale/zh.json`、`package.json`、`robustness-unit-test.mjs`）；`kit/plugin/client.js` 与该插件为同一 v0.17 文件。
2. 用户侧 Donnie 侧边栏菜单里出现的「律师工作台」条目属其本机已安装的其他插件，与 Donnie 壳无关；`design/03-user-panel-collapse.md:27`（及同文第 50 行 ASCII 示意图中的「⚖ 律师台」）仅在描述截图观察时提及该菜单项，属历史设计观察记录，并非随包组件。
3. 已核查 `DonnieShell-Dist/plugin/` 仅 8 个 `@donnie/brand` 文件，`source-overrides/` 与 `kit/` 亦无律师工作台代码；全目录检索「律师」仅命中 `README.md` 的本边界声明与上述历史设计文档。

### 1.4 版本与验证基线

| 项 | 值 |
|---|---|
| 已实测 DSH | `0.2.2-alpha.3`（2026-11-08 构建，tag `8bd073392e`）；`kit.json.verifiedDsh` 仅此一项 |
| 工具链 | pnpm 11.28.5（packageManager 锁定）/ Node ≥ 24（0.4.x 起 engines 收紧）；`kit.json.engineCompat`: `node >=24`、`asarFormula: pickle-4field-v1` |
| 套件 | `donnie-mod-kit` v1.0.0；`supportedTargets: ["installed-asar"]`；实机 asar 23360 条目 / 1567 unpacked 节点 |
| 品牌插件 | `@donnie/brand` v0.1.0；浏览器半 `client.js` v0.17；宿主半 `index.js` v0.7.1 |
| 已部署实机 asar | `app.asar.badge-h1`（SHA256 `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`，已部署；含第 16 条 `hero-badge-base-version` 补丁，前版 `app.asar.hero-v17` `d750b3e8…d4f42`） |
| 历史门禁 | 2026-11-05 门禁 10/10（含插件预装接线复验）；Intel Mac DMG 实测产出；2026-12-30 v0.13 链 11 轮部署实测 |

---

## 二、子系统封装说明

每个子系统按「资产清单 → 注入/替换位置 → 依赖契约 → 版本兼容风险 → 回滚方式」五段描述。

### 2.1 图标（OS 各处圆角化）

**资产清单**
- 母版：`assets/donnie-logo.png`（甜甜圈透明 PNG，由 `icons/crop_logo.py` / `crop-logo.ps1` 从母版 `Donnie 透明.png` 按 alpha 分行分块裁切，24px 边距、最大边 480px、Lanczos）。
- 生成：`icons/generate-donnie-icons.py` → `assets/donnie-rounded.ico`（7 帧 BMP-DIB：256/128/64/48/32/24/16，全 32bpp，四角真透明）与 `assets/donnie-rounded-512.png`（512 RGBA，窗口图标）；视觉统一为奶油底 `RGB(251,248,243)` 圆角矩形 `rx=22%` + 居中甜甜圈（Lanczos，主体占比 `≤24px:0.92`、`≤32px:0.88`、`≤64px:0.84`、`≥128px:0.80` 防小尺寸糊化）。
- 桌面/源码资产：`assets/desktop/{icon.png, icon-macos.png, icon-windows.png, donnie.icns}`（覆盖 `apps/desktop/resources/`）；`assets/web/` 六文件（`apple-touch-icon.png`、`favicon.svg`、`favicon-dark.svg`、`icon-192.png`、`icon-512.png`、`icon-maskable-512.png`，历史称「web 图标五件套」）。
- 盘点快照：`assets/original-frames/`（对应 `_icon-audit/`：exe 原始 256/32 帧、tray/donnie-tray/icon 当前帧、`exe-group-1.ico`）。预览：`previews/_icon-preview.png`（7 尺寸 × 深/浅双底）。

**注入/替换位置**
| 位置 | 机制 | 状态 |
|---|---|---|
| `Donnie.exe` PE 资源 `RT_ICON`(3) / `RT_GROUP_ICON`(14) | `icons/replace-exe-icon.py` v2：`LoadLibraryExW(LOAD_LIBRARY_AS_DATAFILE)` 枚举实际 `(name_id, lang)`，实测语言 `1033 (0x0409)` 而非 `LANG_NEUTRAL(0)`；`BeginUpdateResourceW` / `UpdateResourceW`（`lpType`/`lpName` 走 `MAKEINTRESOURCE` 形态 `c_void_p`）按同 id 精确覆盖 7 帧 + group 目录，零删除、零孤立帧；`EndUpdateResourceW` 后重提取校验帧集与 256 帧角点 `alpha=0` | 已完成（exe 246,373,888 → 246,638,080B，BMP 帧变大属正常） |
| `resources/tray.ico`、`resources/donnie-tray.ico` | `icons/replace-donnie-resource-icons.py` 以 `donnie-rounded.ico` 覆盖，回读校验角点 `alpha=0` 与帧集 | 已完成 |
| `resources/icon.png`（BrowserWindow 图标） | 同脚本以 `donnie-rounded-512.png` 覆盖，回读 512×512 RGBA 角点 `alpha=0` | 已完成 |
| 开始菜单/桌面 `.lnk`（`Donnie.lnk` / `Uninstall Donnie.lnk`） | `IconLocation` 独立指向 `resources\donnie-tray.ico`，替换文件后**自动生效，无需改 `.lnk`** | 间接生效 |
| `asar` 内图标条目 | 无图标条目（生产路径只读 `process.resourcesPath` 下 `icon.png` / `tray.ico`）；`patches.json` 的 `icon-rounding` 保留 `enabled:false` 占位 | 不进 asar 管线 |

**依赖契约**：`D15 asar:header-formula` 不涉及本层；本层依赖 Windows `kernel32` 资源 API、Pillow、`tasklist` 运行守卫；与 `kit/` 完全解耦。

**版本兼容风险**
- 语言 ID：Electron 链接器可能产出 `0x0409(1033)` 或其他语言（如 `0x0804`）；v1 按 `LANG_NEUTRAL(0)` 盲删报 `ERROR_INVALID_PARAMETER(87)`，v2 已改为枚举实际语言精确覆盖。换新版本 exe 时须重新枚举确认。
- 帧数：若新版 exe 的 `RT_ICON` 帧数少于新 ICO 的 7 帧，脚本直接中止并要求人工处理。
- `icons/fix-donnie-icon.ps1` 为历史托盘修复脚本，含 `Stop-Process -Name "Donnie" -Force`，**违反不杀进程红线，仅作历史归档，禁止在分发执行流程中使用**。
- 图标缓存由 OS 持有，脚本无法代用户刷新。

**回滚方式**：备份链 `Donnie.exe.bak-<ts>`、`resources/tray.ico.bak-<ts>`、`resources/donnie-tray.ico.bak-<ts>`、`resources/icon.png.bak-<ts>`；退出 Donnie 后按同名回拷。`replace-exe-icon.py` 异常时 `EndUpdateResourceW(h, True)` 取消写入。缓存刷新指引：`ie4uinit.exe -show`（或重启 explorer / 注销重登）。

---

### 2.2 开机动画（WelcomePage）

**资产清单**
- `kit/assets/donnie-logo.png`（→ asar `renderer/donnie-logo.png` 新增条目，补丁 `welcome-logo-entry`）。
- `kit/assets/blocks/welcome-apple.css`（→ `renderer/welcome.css` 追加块，补丁 `welcome-css-apple`）：Apple 官网风格极简纵向流，`#root` 背景 `#fbfbfd`（暗色 `#0b0b0d`），`.brand-logo` 200×200 居中 + `dshLogoIn 0.9s cubic-bezier(0.16,1,0.3,1)` 入场 + `donnieFloat 4.2s ease-in-out 1.2s infinite`（±6px），`.brand-name` 44px/700，口号 `.tagline-slogan` 20px「甜一点，强很多。」（注意 hero 标题为「甜一点，强很多！」），`#entry-actions { display: none !important; }`（无任何登录/API Key 按钮），块首尾标记 `===== donnie-shell v2` / `===== end donnie-shell v2 =====`。
- `kit/assets/blocks/welcome-autoskip.js`（→ `lib/welcome/welcome.js` 追加 `setTimeout(function(){try{window.dshWelcome&&window.dshWelcome.skip()}catch(e){}},3200);`，3.2s 自动跳过）。
- 部署态历史摘录：`assets/welcome/_welcome-css.deployed.css`、`_welcome-js.deployed.js`、`donnie-welcome.png`；源码覆盖 `source-overrides/tier1/apps/desktop/src/client/WelcomePage.tsx` 与 `renderer/welcome.css`。预览：`previews/welcome-fixed-preview.png`。

**注入/替换位置**（`patches.json` 共 10 条 welcome/canary 相关补丁）
| 补丁 ID | 目标条目 | 内容 |
|---|---|---|
| `welcome-mascot-src` | `lib/welcome/welcome.js` | `src:"assets/donnie-welcome.png"` → `src:"donnie-logo.png"` |
| `welcome-tagline` | `lib/welcome/welcome.js` | tagline JSX → `.tagline-slogan`「甜一点，强很多。」 |
| `welcome-autoskip` | `lib/welcome/welcome.js` | 追加 3.2s 自动 skip |
| `welcome-css-apple` | `renderer/welcome.css` | 追加 Apple 风格块 |
| `welcome-logo-entry` | `renderer/donnie-logo.png` | `add-entry`，`entry-sha256` 校验 |
| `needs-welcome-gate` | `lib/main.js` | `needsWelcome(_authentication)` 由 `return false` → `return true`（A/B 两级锚点，`onMiss: fail/abort`） |
| `canary-single-instance` | `lib/main.js` | `claimDesktopSingleInstance` 单实例锁日志 `single-instance OK, pid=` |
| `canary-boot-entered` | `lib/main.js` | `app.whenReady().then(main)` 前记 `boot entered, pid=` |
| `canary-main-entered` | `lib/main.js` | `async function main()` 入口记 `main() entered` |
| `canary-welcome-window` | `lib/main.js` | `openWelcomeWindow` 入口记 `welcome window created` |

4 条 canary 写文件日志到写死的本机绝对路径（try/catch 吞异常）——属开发诊断残留，新机器上失败不影响功能；**跨机分发前需按目标机调整或移除**（详见 §5.3 已知边界）。欢迎页结束后由主窗口呈现 `AuthOverlay` 登录墙。

**依赖契约**：`entry:welcome.files`（`lib/main.js`、`lib/welcome/welcome.js`、`renderer/welcome.css`、`renderer/welcome.html` 四条目存在）、`anchor:needsWelcome`、`store:donnie.*`、`dsh:version-range`、`asar:header-formula`。

**版本兼容风险**
- 上游若换新欢迎页实现（如内嵌品牌图或改 tagline 节点结构），`welcome-mascot-src`/`welcome-tagline` 为 `warn-skip`，`manual` 字段给 grep 指引；`needs-welcome-gate` 与 `welcome-logo-entry` 为 `fail/abort`，禁止盲打。
- 4 条 canary 锚点 `warn-skip`（历史轮 `canary-welcome-window` 即非致命 WARN）。
- `01-boot-animation.md` 的 96px `HeroDonut` + "Donnie" 字标设计**未实施**，现行开机动画为上述 WelcomePage 方案 + 主窗口 hero 品牌位。

**回滚方式**：`engine/rollback.ps1` 按 `app.asar.bak-<ts>` 回拷；历史基座 `app.asar.bak-<ts>`；`tools/deploy-bootflow-fix.ps1`（含备份/替换步骤）仅作历史参考。

---

### 2.3 登录墙（AuthOverlay 与 imatrix 代理）

**资产清单**：`plugin/client.js`（`AuthView`/`AuthOverlay`/`api`/`fetchProfile`）、`plugin/index.js`（宿主半本地代理）、`plugin/cordis.patch.yml`（`- insert: - id: donnie-brand / name: '@donnie/brand'`）、`plugin/locale/*.json`、`docs/imatrix-third-party-integration-api.md`（位于历史迁移包）。

**注入/替换位置**
- `ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'donnie-auth-overlay' }, AuthOverlay))`——**单实体**，不与 Ctrl+B 引导气泡共用（避免破坏登录墙实体性）。
- `AuthOverlay`：未登录（`localStorage['donnie.loggedIn'] !== '1'`）时 `locked=true`，`zIndex:200` 全屏不透明遮罩 `rgba(30,22,16,0.97)`，**无关闭途径**（点击遮罩不关闭、无 ✕、Esc 无效）；已登录手动唤起（`donnie:open-auth`）为半透明弹窗，✕/Esc 可关。事件联动：`donnie:open-auth`、`donnie:key-received`、`donnie:auth-changed`、`storage`。
- `AuthView`：登录主视图内 `password | sms` 分段切换（邮箱密码 `/api/auth/login`；手机验证码 `/api/auth/send-sms-code` + `/api/auth/login/phone`）；注册独立子页（昵称→邮箱→邮件验证码 `/api/auth/send-code`→密码≥6→选填 orgName/referralCode→`/api/auth/register`），**注册成功自动以同凭据调用 `/api/auth/login` 登录并 `fetchProfile`，全程零跳转**；失败则明示「注册成功，但自动登录失败…」。`sync` 防重锁用 `React.useRef` 避免异步 disabled 前的双击双发；60s 验证码倒计时。
- 宿主编排：`plugin/index.js` v0.7.1 仅绑定 `127.0.0.1`，按序监听 `33177–33181`；`/ping` 返回 `{donnie:true, proxy:'imatrix', v:1}`；`/forward` 仅允许 `PATH_OK = /^\/(api|v1)\//`，转发至固定 `https://ai.imatrix.cc`，client 探测端口后复用，超时 20s（客户端 `/forward` 25s、`/setkey` 8s）；`/setkey` 调 `ctx.get('credentials')` 写/清 `DONNIE_API_KEY`（登录推 key、退出/401/未登录启动清 key）。CORS 开放 `*`，无 secret 校验。

**依赖契约与响应信封**
- `slot:shell.overlay`（D03，缺失 `warn-skip`，插件有降级）；`entry:@donnie/brand/client.js`（D09，`abort`）；`store:donnie.*`（D08，自检）；宿主 `credentials` 服务（`/setkey` 缺失时 500）。
- imatrix 统一信封 `{code, message, data, success}`：`api()` 按权威度裁决 ① `data.success === false` → 抛平台 `message`（真实错误如 `{"code":1001,"message":"用户不存在","data":null,"success":false}`）；② `code` 为数字且不在 `{0, 200}` → 业务失败（文档成功码 0，实测生产登录返回 200）；③ `raw.status >= 400` 兜底。`status=401 / code=401` 在 `bootstrap()` 中触发 `clearAuth()`，网络瞬断则保留登录态等 3 分钟周期自愈。

**关于 `PROXY_SECRET` 与 `/setkey` 的版本差异（重要）**
- 历史源码级迁移包（`Donnie-迁移包-20261107/deepseek-harness/donnie/brand/`）引入请求级共享密钥 `PROXY_SECRET = <REDACTED>`，三处必须一致：`brand/index.js`、`brand/client.js`、`ui-settings-models`；`/setkey`、`/forward` 校验 `job.secret`，并叠加 origin 门禁（`dsh-app://app`、localhost/127.0.0.1/[::1]）与 `Content-Type: application/json` 强制（`smoke-proxy.mjs` 有完整用例）。
- **当前 asar 部署版 `plugin/client.js@v0.17` 与 `plugin/index.js@v0.7.1` 不带 `PROXY_SECRET`**，仅依赖 127.0.0.1 绑定 + `/api/*`、`/v1/*` 路径白名单；`/setkey` 与 `/forward` 请求体不含 `secret` 字段。
- 因此路线 B 若混用历史 `brand/index.js`（校验 secret）与当前 `plugin/client.js`（不发 secret），登录会全部 403；**新旧插件半场必须成对替换，或按目标版本统一补齐 secret 三处**。

**与 DSH 账户系统的边界**：DSH 只作壳，账号/套餐/余额/Key 唯一数据源为 `ai.imatrix.cc`；插件 localStorage 命名空间 `donnie.imatrix.token`、`donnie.imatrix.key`、`donnie.loggedIn`、`donnie.account`、`donnie.avatar`、`donnie.plan`、`donnie.balance`、`donnie.userId`、`donnie.money`、`donnie.cost24h`、`donnie.quotaUsed`、`donnie.quotaTotal`、`donnie.keyMissing`；本地不存密码；通过 `/setkey` 将 imatrix Key 写入宿主 `credentials` 的 `DONNIE_API_KEY`。DSH 原生账户/模型设置页（`ui-settings-account`、`ui-settings-models`）仅做展示与字段锁定，不参与登录裁决。

**版本兼容风险**：`slot:shell.overlay` 漂移则登录墙品牌位缺失；`credentials` 服务改名则 `/setkey` 返回 500（登录仍成功但模型不可用，启动校验与 3 分钟周期会重推自愈）；`127.0.0.1:33177–33181` 端口被占用时 5 端口全忙报「本地服务代理未启动，请重启 Donnie 后重试」，失败后有 30s 负缓存避免空转。

**回滚方式**：`rollback.ps1` 回拷 asar；清 `donnie.*` localStorage 键并重启即回到未登录态；宿主 `DONNIE_API_KEY` 由未登录启动自愈清除。

---

### 2.4 用户面板（FooterAccountCard）

**资产清单**：`plugin/client.js` 内 `FooterAccountCard`、`AccountBubble`、`USAGE_STEPS`、`usageLevel`、`fmtMoney`/`fmtM`/`hours`、`readDonnieUser`、`fetchProfile`。无独立资源文件。

**注入/替换位置**
- `ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({ name: 'sidebar.footer.action', id: 'donnie-account-card' }, FooterAccountCard))`（list 插槽第二实体，注册序在 `donnie-pinned-rail` 之后）。
- 全宽态（`wide !== false`，含 `undefined`）：头像/昵称、AI Matrix 套餐、¥余额+充值、近 24h 消耗、预计可用、额度进度条，**与 v0.8 像素级一致（回归红线）**。
- rail 紧凑态（`props.wide === false`）：36px 锚点（对齐原生 `.iconButton` 36px 规格、hover 走 `var(--dsw-alias-interactive-bg-hover)`）内 24px 头像（`donnie.avatar`，失败兜底 DonutMark 24）+ 右下 8px 用量色点（复用 `USAGE_STEPS` 五档配色；`quotaTotal` 缺失或 `-1` 不限量 → 中性灰点 `--dsw-alias-border-l2`）；点击 = `openPlatform()`（SSO 进平台，`renderSlot` 仅传 `{wide}` 无展开回调，故展开语义不可达）。
- `AccountBubble`：hover 250ms 浮出，`ACCT_BUBBLE_WIDTH=236`，经 `ReactDOM.createPortal` 挂 `document.body`（`AppFrame .sidebarCol{overflow:hidden}` 会裁切 rail 内绝对定位元素），`useLayoutEffect` 实测 rect 后贴右缘翻转到左侧、垂直夹取；`zIndex:300`；内容复用现有 `user` 状态与格式化函数，含余额/消耗/预计可用/套餐/进度条/充值与进入平台入口；`react-dom` 解析失败降级为无气泡紧凑态。组件定义在 `FooterAccountCard` 之外以保证跨渲染类型稳定。

**依赖契约**：`slot:sidebar.footer.action`（D01：`renderSlot\("sidebar\.footer\.action",\s*\{\s*wide` 形态，缺失 `warn-skip`，插件已有 null 防御）；`api:react-dom.root`/`legacy`（D06/D07 用于 portal 与引导气泡）；imatrix 数据源 `fetchProfile`：登录/启动/3 分钟周期调用 `/api/user/me`、`/api/api-key/quick-access`（无 Key 时自动创建）、`/api/user/my-plans`（`plan_name`、`quotas[0]` 的 `remaining`/`quota_total`/`used`）、`/api/account`（`balance`）、`/api/usage?startDate=…&endDate=…`（`totalCost`）；`storage`/`donnie:auth-changed` 同步链路零改动。

**版本兼容风险**：原生 `renderSlot` 若移除 `{wide}` 参数，rail 态会回落全宽卡挤爆 56px rail；`USAGE_STEPS` 五档阈值为 0/30/50/70/90%（绿 `#34c759`、蓝 `#0a84ff`、黄 `#ffcc00`、橙 `#ff9500`、红 `#ff3b30`），如果要换主题色需与置顶 7 色表同步评估；`donnie.quotaTotal` 残留需在套餐到期时清除（已在 `fetchProfile` 实现）。

**回滚方式**：`rollback.ps1` 回拷 asar；仅回退插件 `client.js` 至 v0.8 可恢复全宽卡单分支（需同步降级 `patches.json` 的 `brand-plugin-replace` 守卫 `minVersion`）。

---

### 2.5 左侧栏伸缩（原生 rail + 插件增强）

**资产清单**：`plugin/client.js`（`RailPinnedSessions`、`CtrlBHint`、`mountReactRoot`、7 色表）、`kit/manifest/anchors/rail-layout.json`、`sidebar-css.json`、补丁 `rail-layout-collapsed-width`、`sidebar-css-titlebar-collapsed-padding`、`sidebar-css-titlebar-collapsed-display-none`。

**注入/替换位置**
1. **原生 56px rail + 快捷键**：原生已自带 `layoutInfo.sidebar === 0 ↔ 280` 切换、`Ctrl+B`（shortcut `sidebar.left.toggle`，desktop `KeyB + primary`，web `+alt`）、topStrip toggle 按钮、36px 图标钮竖排、工作区搜索/新建钮；同 DOM 切 `.collapsed` class 零卸载，滚动位置与选中高亮天然保留；`<1024px` 走 `SIDEBAR_AUTO_COLLAPSE` 抽屉逻辑；**收缩态不持久化**（重启回展开，`donnie.sidebar.collapsed` 仅设计预留未实现）。
2. **Windows 标题栏两处修复**（补丁 ID 见上）：
   - `dsh/node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js`：`const collapsedWidth = drawer || darwin || windowsTitlebar ? 0 : 56;` → `const collapsedWidth = drawer || darwin ? 0 : 56;`（titlebar 收缩也走 56px rail）。
   - `dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js`：删除 `[data-windows-titlebar] .{H}_collapsed .{H}_{panelList,regionArea,footArea}{display:none}`，并把 collapsed padding `0` → `10px 8px 6px`；其余 13 条 titlebar 规则原样保留。
3. **`sidebar.footer.action` list 插槽双实体**：`donnie-pinned-rail`（先注册，rail 内渲染在账户卡上方）+ `donnie-account-card`。
4. **7 色置顶会话图标列**：`inject: ['slots', 'uiWorkspace', 'layout']`；数据源 `ctx.get('uiWorkspace').workspaces.list`（`pinnedSessionIds` 数组序=置顶序=颜色序）与 `sessions.list`（`byId[id]` 展示标题 `displayTitle ?? title`、空白/trim 后空降级纯色点；`retainedBy.mainView > 0` 判当前会话；`workspaceId` 关联工作区名——native L1406 键名 `workspaceId`，native L5865 展示字段 `displayTitle`），双 store `subscribe` 即时刷新、卸载退订、仅 rail 态订阅；`HOST_SVC` 缓存 `ctx` + 500ms 懒重试解决 cordis 服务就绪时序；点击 = `uiWorkspace.openSession(sessionId)` 直接切换不展开侧边栏。
   - 7 色固定 Apple 系统色按 pin 位置分配：`#0a84ff`(蓝)、`#34c759`(绿)、`#64d2ff`(青)、`#ffcc00`(黄)、`#bf5af2`(紫)、`#ff9500`(橙)、`#ff3b30`(红)；冗余编码 = 位置序 + 18px 圆角色块 + 标题首字 monogram（黄/青底深字 `MONO_DARK_BG`）+ hover 气泡（复用 AccountBubble portal，完整标题+工作区名，250ms）；当前会话 2px brand 高亮环 + `aria-current="true"`；`>7` 截断 + 中性「⋯」钮（`layout.toggleSidebar` 展开）；`wide===true` / 置顶 0 个 / 宿主服务缺失 → 渲染 `null`。
5. **Ctrl+B 一次性引导气泡**：`apply()` 内 `try { mountCtrlBHint(); } catch {}`；加载 2s 后双检 `localStorage['donnie.hint.ctrlb']`，缺省才展示、挂载即写 `'1'`（一次性、重启不重现）；文案「提示：Ctrl+B 可随时收起 / 展开左侧栏」+ ✕，点任意处关闭，8s 自动淡出（300ms 过渡；`prefers-reduced-motion` 直接消失）；优先探测 `.z2y6OW_toggle` rect 置于其正下方（`r.bottom + 6`），漂移降级 `left:12 top:44`；`zIndex:150`（低于 AuthOverlay 200）；独立 root `#donnie-ctrlb-hint-root` 不进 slots；`mountReactRoot` 双链：a) `require('react-dom/client').createRoot` → b) 主入口 `ReactDOM.render` + `unmountComponentAtNode`（统一归一 `{unmount}`），双链均不可用才放弃（清理宿主节点、LS 未写下次再试）。

**依赖契约**：`slot:sidebar.footer.action`(D01)、`slot:sidebar.brand.mark`(D02)、`svc:uiWorkspace.shape`(D04：`workspaceId` / `pinnedSessionIds` / `displayTitle` / `retainedBy` 四键缺一即漂移)、`svc:layout.toggleSidebar`(D05，`runtime-degrade`)、`api:react-dom.root`(D06)、`api:react-dom.legacy`(D07)、`plat:windows-titlebar-collapsed`(D12)、`plat:SIDEBAR_AUTO_COLLAPSE`(D13)。

**版本兼容风险**：CSS hash 前缀 `z2y6OW_` 随构建漂移（由 `hashProbe` 捕获 `H` 解决）；`>3` 命中 C 级结构规则视为漂移拒绝；`uiWorkspace` 字段改名、`.z2y6OW_toggle` 改名（引导气泡降级定位）、`react-dom/client` 子入口未注册（降级 legacy）均已设防线；`02-control-panel-collapse.md` 的右侧面板 overlay tab 收缩设计**未实施**。

**回滚方式**：`rollback.ps1` 回拷 `app.asar.bak-<ts>`；历史回滚链：`bak-<ts>`（第 16 条 H1 字标补丁部署前）、`bak-<ts>`（v0.17）、`bak-<ts>`、`bak-<ts>`、`bak-<ts>`（v0.13）、`bak-<ts>`（v0.11）、`bak-<ts>`（v0.10）、`bak-<ts>`（v0.9+rail 修复）、`bak-<ts>`（v0.9）、`bak-<ts>`（v0.8）。

---

### 2.6 Hero 品牌位与动效

**资产清单**：`plugin/client.js` 内 `HeroDonutMark`、`DonutMark`、`#donnie-anim-style`、`#donnie-hero-motion-style`；预览 `previews/_hero-optical-preview.png`（34/44/55 对比）、`_hero-bounce-preview.gif`（55px 跳动 2 周期）、`_hero-bounce-keyframes.png`（7 关键帧拼图）。

**注入/替换位置**：`ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({ name: 'conversation.hero.brand.mark' }, HeroDonutMark))`。宿主 `EmptyHero.tsx:149` 传 `size:34`；`HERO_HOST_SIZE=34`、`HERO_MARK_SIZE=55`——宿主传 34 或缺省 → 55，宿主未来显式改为其他尺寸则尊重之；`DonutMark` viewBox `0 0 64 64` 几何、默认 28px、`sidebar.brand.mark` 22px 全部零改动；无外部图片，仍为内联 SVG。

**光学数值（55px）**：奶油方块 `60/64×55 = 51.56px = 1.61× 行高 32px`（上下各溢出约 9.8px）；巧克力环 `44/64×55 = 37.81px = 1.42× 实测字面高 26.6px`（50 物理 px / DPR 1.882）；奶油边距 ≈1.72px → 10px column-gap 下奶油块到首字视觉间距 ≈11.72px；跳动峰值 `-10px = 18.2%×55px`，最大横向 scale 1.08 使奶油块 51.56→55.69px、视觉间距 11.72→9.66px（不拥挤）；`transform` 不改布局盒，标题「甜一点，强很多！」零位移。

**动效规格**：`#donnie-anim-style` 中 `.donnie-hero-mark { transform-origin: 50% 85%; animation: donnieHeroBounce 2.4s infinite; }`，7 段关键帧 + 分段 timing-function：0% 静止 → 8% 下蹲 `+2px scale(1.06,0.92)` → 22% 起跳 `-10px scale(0.94,1.08)` → 33% 顶点 `-10px scale(0.98,1.02)` → 45% 落地 `+1.5px scale(1.08,0.90)` → 55% 回弹 `-3px scale(0.98,1.03)` → 66%~100% 静止（0.82s 停顿）。

**v0.17 根因与修复（系统关闭动画效果仍跳动）**：Windows「动画效果」关闭 → `SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION=0x1042)` 返回 `False` → Chromium 将 `prefers-reduced-motion` 判为 `reduce` → 命中 v0.16 `#donnie-anim-style` 末尾 `@media (prefers-reduced-motion: reduce){.donnie-hero-mark{animation:none}}`（v0.13/v0.14 的 `donnieFloat` 同样因此从未显示）。v0.17 仅删除这条针对 `.donnie-hero-mark` 的 reduced-motion 规则（其余 CSS 764B、9/9 花括号与 v0.16 逐字节一致），账户卡气泡 `#donnie-acct-bubble` 与 Ctrl+B 引导气泡的 reduced-motion 规则逐字节不变。新增应用内显式关闭开关：`localStorage['donnie.hero.motion'] === 'off'` 时独立幂等样式 `#donnie-hero-motion-style` 写 `.donnie-hero-mark { animation: none !important; }`；缺省/`'on'`/存储不可用均跳动；`HeroDonutMark` 用 `React.useEffect` 挂载同步一次并监听 `storage` 事件（含 `key===null` 的 clear）。关闭方式：DevTools 执行 `localStorage.setItem('donnie.hero.motion','off')` 即时生效，`removeItem` 或设 `'on'` 恢复。

**依赖契约**：`entry:@donnie/brand/client.js`(D09) 与 `brand-plugin-replace` 守卫 `minVersion: "0.17"`（正则 `client plugin \(v(\d+)\.(\d+)\)`）；`store:donnie.*`(D08)；`conversation.hero.brand.mark` slot 为宿主稳定契约。

**版本兼容风险**：上游若改变 hero slot 名或传参语义（不再传 34），需复核 `HERO_HOST_SIZE` 判断；系统级 reduced-motion 被有意覆盖，如需尊重系统偏好请改由应用内 `donnie.hero.motion` 控制；动效字符串逐字节保持，升级 v0.17+ 插件时勿回退到 v0.16 样式块。

**回滚方式**：`rollback.ps1` 回拷 asar；或设置 `donnie.hero.motion='off'` 仅关闭动效而保留 55px 与其余功能。

---

### 2.7 Hero `Base Version` 字标（第 16 条补丁）

**资产清单**
- `kit/manifest/anchors/hero-badge.json`：锚点组 `hero-badge`，`hashProbe.pattern = \.(\w{4,8})_variantBadge\{`（group 1，捕获 `HeroShell.module.css` 当前构建 hash 前缀 `H`，当前 `u9aQzG_`）；含 B 级 `semantic` 与 C 级 `structural` 双 tier。
- `kit/manifest/patches.json` 第 16 条 `hero-badge-base-version`（`kind: replace`，`anchorGroup: anchors/hero-badge.json#hero-badge-base-version`；`kit/kit.json.patches` 同步列入；前 15 条补丁零改动，未新增 D17 依赖条目）。
- `previews/hero-badge-h1-handwritten.png`：H1 手写体字标视觉验收图（源自 `_base-version-badge-handwritten-recommended.png`，198148 B，SHA256 `2f58144c8d7db8acab75b6d2a92b4b3dd7aa566a91cefe5b71c82cd6cf39d573`）。
- `design/make-base-version-handwritten.py`：H1 生成脚本（23787 B，SHA256 `077cc4f1639eb65e4df2d001f2e46ccfe68f0ea8bb0cdae5aa6c47ce3b0e70f0`；`FONT_H1 = %WINDIR%\Fonts\segoescb.ttf`，Segoe Script Bold）。
- 旁路基线 `app.asar.badge-h1`（SHA256 `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`）：已部署至实机 `app.asar`（不随本目录分发）。

**注入/替换位置**
- 目标条目：`dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js`，940306 → 940073 B，diff 2 hunk / +2 / -8 行；逐条目 diff 恰 1 项，23360 条目总数与 1567 unpacked 节点不变。
- 双 tier 命中：`hashProbe` 捕获 `H`（当前 `u9aQzG_`）→ **B 级 semantic** 以 `\.{H}_variantBadge\{[^}]*\}\.{H}_variantPrep\{[^}]*\}\.{H}_variantName\{[^}]*\}` 联合 CSS 与后续 JSX 双 span 一次命中；`H` 漂移或探测失败时 **C 级 structural** 用 CSS 规则内反向引用 `(\w+)` / `\1` 捕获并重建 `.$1_variantBadge`；`$1`/`$2` 保留中间字节零改动，每级恰好 1 命中、≥2 拒绝，`idempotentWith` 命中即跳过。
- CSS 替换 `.{H}_variantBadge` 的 H1 规格（11 项核心属性）：`font-family:\"Segoe Script\"`（JS 字符串内**必须保留反斜杠转义**）、`font-weight:700`、`font-style:normal`、`font-size:12.5px`、`line-height:16px`、`letter-spacing:0`、`color:var(--dsw-alias-state-error-primary)`、`border-bottom:.5px solid var(--dsw-alias-state-error-primary)`、`padding-bottom:3px`、`padding-right:2.2px`、`margin-right:-2.2px`、`transform:translateY(.8px)`（并保留 `white-space:nowrap`、`align-self:flex-end`、`align-items:baseline`、`display:inline-flex` 等布局语义）。
- JSX 替换：`variantPrep` / `variantName` 双 span 的 `children:"for"` + `children:"base"` → 单串 `children:"Base Version"`；`className: HeroShell_module_css_default.variantBadge` 与 `"aria-hidden": "true"` 原样保留。
- 门禁与断言：`onMiss` 为 `warn + skip`（`--allow-warn`），`requires: ["dsh:version-range", "asar:header-formula"]`；`verify` 7 条 `contains` / `not-contains` 断言覆盖 `Base Version`、`Segoe Script`、主题变量、`border-bottom:.5px`、`font-family:\"Segoe Script\"`、`transform:translateY(.8px)` 与无 `variantPrep` 引用。

**依赖契约**
- CSS hash 捕获：B 级 `hashProbe` 与 C 级反向引用 `\1` 双层绑定 `HeroShell.module.css` 构建 hash（当前 `u9aQzG_`）。
- 主题变量明暗自动适配：`var(--dsw-alias-state-error-primary)` 同时驱动 color 与 `.5px` border-bottom，浅色主题 `#ec1313` / 暗色主题 `#f25a5a`，无需硬编码色值。
- 字体存在：`%WINDIR%\Fonts\segoescb.ttf`（Segoe Script Bold）为本机系统字体，不随 asar 分发；缺失则回退字体、连笔手写感丧失。
- 未新增 D 条目：沿用 D14 `dsh:version-range`、D15 `asar:header-formula` 与三级锚点门禁；D01–D16 矩阵及前 15 条补丁不变。

**版本兼容风险**
- hash 漂移：`u9aQzG_` 随 DSH 构建变化，B 级由 `hashProbe` 重捕、C 级用 `\1` 兜底；若 CSS 规则结构或 `for`/`base` 双 span 改版导致 0 命中则 WARN skip，须按 §四第 3 步重新提取锚点，禁止篡改测试断言。
- JS 转义缺失致 SyntaxError：CSS 内有引号 `"Segoe Script"`，写入 JS 字符串必须写作 `font-family:\"Segoe Script\"`；漏掉反斜杠会截断字符串字面量使目标 bundle 语法错误（QA Round 1 回归防线：`anchor.test.mjs` ⑨ 系列断言 + `patches.json` verify + `node --check`）。
- 与视觉稿色差：视觉稿 `#DA3426` / `#F06A5F` 为静态预览取色，实机按主题变量解析为浅 `#ec1313` / 暗 `#f25a5a`，差异属预期。
- CSS-module 死键：`variantPrep` / `variantName` 替换后不再被 JSX 引用，成为 bundle 内未使用规则；`verify` 以 `not-contains HeroShell_module_css_default.variantPrep` 确认死键引用清零。
- 亚像素 DPI 浮动：`12.5px` / `.5px` / `translateY(.8px)` / `padding-right:2.2px` 在不同 DPR（实机 1.882）与系统缩放下存在 ±1px 亚像素差异，验收以视觉整体对齐为准。

**回滚方式**：`kit/engine/rollback.ps1` 回拷部署前备份 `app.asar.bak-<ts>`（回到 v17 `d750b3e8…d4f42`），或使用 `-List` 回拷 `app.asar.bak-<ts>` 等更早备份；执行前须确认 Donnie 已退出，不杀进程、不自动启动。

---

## 三、两条融合路线

### 路线 A（推荐，已实测）：asar 级 `donnie-mod-kit` v1.0.0

**适用**：已安装 DSH 的 Windows 机器，无需源码/构建链；`supportedTargets: ["installed-asar"]`。全程零第三方依赖（Node ≥ 24 ESM + PowerShell 5.1），数据驱动流水线——业务知识全在 `kit/manifest/`，引擎只实现机制。

**标准流水线**
```bash
# ① 离线预检（只读，报告写 kit/reports/precheck-<ts>.json）
node kit/engine/precheck.mjs <app.asar路径> [--json] [--force]
# 退出码：0 = 无 FAIL；2 = 存在 FAIL 禁止打补丁；1 = 脚本自身错误

# ② 应用补丁（旁路输出，源 asar 只读；WARN 需 --allow-warn，D14 越权需 --force）
node kit/engine/apply.mjs <src.asar> --out <旁路产物.asar> [--allow-warn] [--force] [--placeholder-offsets]
# 历史 unpacked 占位兼容模式：--placeholder-offsets（基于源尺寸序列，实机 1567/1567 验证）

# ③ 独立全量自校验
node kit/engine/verify.mjs <out.asar> --src <src.asar> --kit <kitDir> [--json]

# ④ 部署 / 回滚（先确认 Donnie 已退出，绝不杀进程、不自动启动）
powershell -ExecutionPolicy Bypass -File kit/engine/deploy.ps1 -NewAsar <out.asar>
powershell -ExecutionPolicy Bypass -File kit/engine/rollback.ps1 [-Backup <app.asar.bak-<ts>> | -List]
```
执行策略禁止 `.ps1` 时按 `deploy.ps1` / `rollback.ps1` 文件内注释逐条执行等价内联 PowerShell 命令。`apply.mjs` 若 `--out` 指向实机 `%LOCALAPPDATA%\Programs\Donnie\resources\app.asar`，会先做 `Donnie 运行守卫` + 文件占用检测，未退出即中止；旁路输出模式下源 asar 只读，Donnie 运行中亦安全。

**三级锚点（`kit/engine/anchor-engine.mjs`）**
| 级别 | 形式 | 用途 |
|---|---|---|
| A `exact` | 原样字符串 | 快路径，未变即命中 |
| B `semantic` | hash 感知正则 | `sidebar-css.json` 的 `hashProbe.pattern = \.(\w{4,8})_(root|collapsed)\b` 捕获当前构建 hash 前缀 `H`，注入 `{H}`；含 JS 逻辑行宽松正则 |
| C `structural` | 结构语义正则（反向引用 `\1`） | 忽略 hash/变量名；`display-none` 带 `loop:true, maxHits:3`，拆成多条规则时循环替换，>3 视为漂移拒绝 |

每级锚点**恰好命中 1 次**：0 次降下一级，≥2 次按 `onMiss` 处理；`idempotentWith` 命中即跳过（旧 0 次 + 新签名已存在）。

**依赖矩阵 D01–D16（`kit/manifest/dependencies.json`）**
| ID | 类别 | 缺失行为 |
|---|---|---|
| D01 `slot:sidebar.footer.action` | slot-contract | warn-skip |
| D02 `slot:sidebar.brand.mark` | slot-contract | warn-skip |
| D03 `slot:shell.overlay` | slot-contract | warn-skip |
| D04 `svc:uiWorkspace.shape` | service-shape | warn-skip |
| D05 `svc:layout.toggleSidebar` | service-shape | runtime-degrade |
| D06 `api:react-dom.root` | react-api | warn-skip（目录前缀扫描 `dsh/node_modules/@deepseek-ai/dsh-web-frontend/`） |
| D07 `api:react-dom.legacy` | react-api | warn-skip |
| D08 `store:donnie.*` | self-check | abort |
| D09 `entry:@donnie/brand/client.js` | package-structure | abort（packed） |
| D10 `entry:welcome.files` | package-structure | abort（4 条目） |
| D11 `anchor:needsWelcome` | logic-anchor | abort |
| D12 `plat:windows-titlebar-collapsed` | platform-behavior | warn-skip（三形态 anyMatch） |
| D13 `plat:SIDEBAR_AUTO_COLLAPSE` | platform-behavior | runtime-degrade |
| D14 `dsh:version-range` | version | FAIL（仅此条可 `--force` 降为 WARN） |
| D15 `asar:header-formula` | toolchain | abort（`minEntries: 20000`） |
| D16 `integrity:fuse` | toolchain | DECLARED（记录性条目，apply 后由 verify 覆盖） |

**报告与门禁**：四级 `PASS`（证据充分）/ `WARN`（可降级，附影响与人工 grep 指引）/ `FAIL`（不可降级或版本区间外，附介入步骤）/ `DECLARED`（纯运行时声明）。`precheck` 输出 `patchPlan` 与 `anchorDryRun`（标注 A/B/C 命中级）；`apply` 的 FAIL 硬门禁为 exit 2，WARN 需 `--allow-warn`，任何 abort 不落盘。`verify` 覆盖头部四项 / 条目总数 / unpacked 节点逐字节 / 未改 packed 条目零差异 / 逐补丁 `verify` 断言 / 体积守卫 / 被改条目 integrity（SHA256 全文 + 4MB 分块）。部署层 `bak-<ts>` 备份不自动清理，保留 ≥3 代；`reports/apply-<ts>.json` 记录逐补丁 post-state，支撑补丁层精细回滚（实验性，v1 不承诺）。

**硬验收（2026-12-30 基线 → 2026-12-31 双线 SHA256 对齐）**
- ① 实机 v13 幂等干跑 → `db6d6724…f085` 逐字节一致（2026-12-30 v17 前基线）；
- ② 原始基线 `app.asar.bak-<ts>` 全量迁移（原 14 补丁 + `--placeholder-offsets`）→ 同一 SHA256 逐字节一致；
- ③ **2026-12-31 双线对齐（QA Round 2 GO）**：第 16 条 `hero-badge-base-version` 纳入后（共 16 条补丁），V13 幂等干跑与 ORIG 全量迁移两条线落地补丁数由 1/14 更新为 2/15，输出目标 SHA256 均对齐已部署实机 `app.asar.badge-h1` `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`（`34cef3e7…87b5a`）。
- 当前 kit 测试 `node --test kit/tests/*.test.mjs` = **45/45**（anchor 19 / manifest 9 / precheck 9 / engine 8；其中 3 条硬验收依赖外部基线 asar）；插件单测 `node plugin/robustness-unit-test.mjs` = **158/158**。

**asar 写入侧公式（勿改）**：`[0]=4, [4]=8+jsonPadded, [8]=4+jsonPadded, [12]=jsonLen`；读取侧数据区起点 `8 + u32@4`；unpacked 节点（1567 个）offset 仅占位、数据在 `app.asar.unpacked/`，重建必须排除并逐字节保留节点快照。

---

### 路线 B（从源码构建新 DSH）

**适用**：需要跟随上游 DSH 新版本重打三平台安装包；未在新版 DSH（0.4.x）实测。

**输入与落点**
- `source-overrides/tier1/`（28 文件）：整文件覆盖、零合并；含品牌资产与主进程（`apps/desktop/resources/*`、`scripts/electron-builder-config.mjs`、`src/locale.ts`、`src/main.ts`、`src/client/WelcomePage.tsx`、`renderer/welcome.css`、`cli/dsh`、`dsh.cmd`、`apps/web/public/` 六文件）、UI 组件（`ui-chat` 的 RunningDonut/RunningStatus/ChatView.module.css/测试、`ui-conversation` 的 EmptyHero/HeroShell.module.css/locales.ts、`ui-settings-account` 三文件、`ui-settings-models/ProviderEditor.tsx`）。
- `source-overrides/tier2/`（分发目录内**仅 1 文件** `pnpm-workspace.yaml`）；其余 4 个合并点需按 `docs/MANIFEST.md` 手工重放：
  1. `pnpm-workspace.yaml`：`packages` 加 `- donnie/*`；
  2. `packages/util/official-bundles/src/bundles.ts`：`PROFILE_TEMPLATES.web.bundles` 加 `'@donnie/brand'`；
  3. `apps/cli/package.json`：`dependencies` 加 `"@donnie/brand": "workspace:*"`；
  4. `packages/bundle/web-app/cordis.patch.yml`：追加 imatrix 提供商行（`baseURL` / `apiKeyEnv: DONNIE_API_KEY` / 默认模型）；
  5. `apps/desktop/scripts/package-target.ts`：desktop-host pack 后补 `--dir donnie/brand pack --pack-destination <packedDsh>`。
- `plugin/`：整体复制为仓库根 `donnie/brand/`（**不要**放进 `packages/*/*` 或 `apps/*`，否则全局 tsdown 要求 `lib/types` 入口、release family 视为发布成员导致门禁失败）；与 `cordis.patch.yml` 一并预装。开发态可软链 `~/.dsh/profiles/web/node_modules/@donnie/brand` 或 `dsh plugin --profile web add <路径>`。

**标准流程**
```bash
git clone https://github.com/deepseek-ai/deepseek-harness && cd deepseek-harness
git checkout <目标版本>
cp -R <Dist>/source-overrides/tier1/* .
# 手工合并 tier2 5 个文件；复制 <Dist>/plugin -> donnie/brand/
NODE_OPTIONS= NODE_USE_ENV_PROXY=1 pnpm install
NODE_OPTIONS= pnpm run build                 # 门禁 10 项全过再打包
NODE_OPTIONS= pnpm run package:desktop:win:x64:unsigned
```
`NODE_OPTIONS=` 清空（宿主注入的 fs shim 会拦截 pnpm 符号链接超时），`NODE_USE_ENV_PROXY=1` 让 Node 24+ fetch 走环境代理；国内镜像可用 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 与 `ELECTRON_BUILDER_BINARIES_MIRROR=https://registry.npmmirror.com/-/binary/electron-builder-binaries/`（icons-bundle.tar.gz 校验值 `4e5bb546c9d3ab0c2bbacc22857467bf415f742a34c2be9dd138779d2fc066f9`）。mac-arm64 需 Apple Silicon 主机、win-x64 需 Windows x64 主机（脚本硬性校验）；产物在 `apps/desktop/.desktop-build/targets/<目标>/unsigned-artifacts/`。

**历史基线 8bd073392e 与当前 tier1 的差异**
- 历史 `donnie-release-kit/dsh-overrides/` 为 36 文件（不含 `.DS_Store`），当前 `tier1`(28) + `tier2`(5) = 33 文件；差集恰 3 个文件：`apps/desktop/renderer/assets/donnie-welcome.png`（v2 欢迎页改纯动画后已删除）、`packages/client/ui-plugin-manager/src/client/locales.ts`、`packages/client/ui-settings-models/src/client/locales.ts`。`MANIFEST.md` 称 `overrides-tier1/` 29 个文件，实盘为 28（已含删掉的 png 计数差），以实盘为准。
- 历史包携带 `PROXY_SECRET` 三处一致与 origin/Content-Type 门禁；当前 `plugin/` 无 secret 校验（见 §2.3）。
- 历史包 `donnie-plugin/client.js` 为 46 用例旧版（`18de0a7d…d49`），当前 `plugin/client.js` 为 v0.17（158 用例）；路线 B 必须用当前 `plugin/`，不得用 `source-overrides/dsh-overrides/` 内旧插件（该文件不在其中）。

**诚实标注未实测项**
- 路线 B 仅有 2026-11-05 在 `8bd073392e`（0.2.2-alpha.3）上的门禁 10/10 与 Intel Mac DMG 实测产出（283MB）；M 系列 DMG、Windows exe 受构建主机限制**未实测**。
- `0.4.x`（目标 `0.4.0-rc.2` / `0.4.1-alpha.1`）源码 build/package **未实测**；`docs/MANIFEST.md` 升级记录中 2026-12-30 仅「套件 v1 整理完成；首次实战待执行」。
- v0.9–v0.17 的插件增量、rail 显示修复、Apple 欢迎页、图标圆角化与 Hero 动效均在**已安装 asar 路线 A** 上实测，**未回灌到源码构建链验证**；`tier1/` 仅作当前源码参考覆盖。
- `01-boot-animation.md`（96px HeroDonut）与 `02-control-panel-collapse.md`（右侧 overlay tab）为设计稿，未实施。

---

## 四、不同 DSH 版本融合 SOP

1. **版本探测**：`AsarImage.detectDshVersion()` 读 asar 内 `dsh/package.json` 的 `version` → D14 与 `kit.json.verifiedDsh` 比对；解析失败降级 grep `lib/main.js` 版本字符串；两者皆失败则版本未知判 FAIL。同时核对头部四字段（D15）。
2. **离线预检**：`node kit/engine/precheck.mjs <目标app.asar> --json`，保存 `reports/precheck-<ts>.json`；逐条核 D01–D16 与 `anchorDryRun` 命中级，并核对 `manifest/anchors/hero-badge.json` 的 `hashProbe` 捕获 `H` 与 B/C 双 tier 唯一命中（`for`/`base` 双 span 与 `.variantBadge` CSS）；FAIL 硬门禁（仅 D14 可用 `--force`），WARN 逐条读 `manual` 指引判断是否上游已自行修复。
3. **锚点数据更新**：锚点漂移时**不改测试断言**，用 `kit/tools/build-manifest.mjs` 从「原始基线 ↔ 目标已验证产物」程序化提取并校验唯一性，更新 `manifest/anchors/*.json` 与 `manifest/patches.json`；`kit/tools/dump-entry.mjs <asar> <entry>` 辅助解包核对。锚点/矩阵变更升 `kitVersion` 次版本、引擎变更升主版本，并在 `verifiedDsh` 追加已实测版本行。
4. **干跑**：`apply.mjs <src> --out <旁路产物> [--allow-warn] [--force] [--placeholder-offsets]`，源 asar 只读、Donnie 运行中安全；记录 `reports/apply-<ts>.json` 与输出 SHA256。
5. **全量校验**：`verify.mjs <out> --src <src>`；确认头部四项、23360 条目量级、1567 unpacked 节点逐字节一致、未改 packed 条目零差异、逐补丁 `verify` 断言与 integrity 自洽；必要时跑 `node --test kit/tests/*.test.mjs`。
6. **部署**：用户退出 Donnie 后执行 `deploy.ps1`；备份 `app.asar.bak-<ts>` → 替换 → SHA256 复核；不杀进程、不自动启动。图标 PE/资源替换同理先确认 Donnie 已退出。
7. **用户侧验证**：启动后核对欢迎页 3.2s 自动跳过 → AuthOverlay 登录 → 账户卡数据 → `Ctrl+B` 56px rail（7 色置顶图标、头像+用量色点、hover 气泡、Ctrl+B 引导气泡、再按展开）→ hero 55px 2.4s 跳动（`donnie.hero.motion='off'` 可停）→ hero 位 `Base Version` 手写红字（Segoe Script Bold 12.5px、主题红、0.5px 下划线，`aria-hidden` 不变）→ OS 图标四角透明（必要时 `ie4uinit.exe -show`）。
8. **回滚链**：异常即 `rollback.ps1` 回拷最近 `bak-<ts>` 并复核 SHA256（当前最新部署前备份 `app.asar.bak-<ts>`，前版 `app.asar.bak-<ts>`）；图标回拷 `.bak-<ts>`；保留 ≥3 代备份。

**容易漂移的 6 类依赖**
| # | 漂移类 | 证据/表现 | 应对 |
|---|---|---|---|
| 1 | CSS hash 类名 | `z2y6OW_` 等构建 hash 前缀随版本变化，`.z2y6OW_toggle` 定位失效 | `hashProbe` 捕获 `H`（B 级）、结构正则 `\1`（C 级）；引导气泡降级 `12/44` |
| 2 | 宿主 bundle 行序 / offset | `lib/main.js`、`dsh-client-ui-*` 内偏移随构建改变，精确锚点失效 | 锚点以语义串而非 offset 匹配；`manifest/anchors/*.json` 的 `evidence @offset` 仅供溯源 |
| 3 | 字段命名 / localizations | `workspaceId`（非 `x.id`）、`displayTitle ?? title`、`retainedBy.mainView`、`pinnedSessionIds` 任一项改名 | D04 四键静态探测；缺失 warn-skip + 插件 null 防御；升级时按新版 bundle 实测更新字段映射 |
| 4 | React Root API | React 18 `createRoot` 仅在 `react-dom/client` 子入口，主入口无该 API（v0.12 气泡从未挂载） | D06/D07 双探测；`mountReactRoot` 双链 + `unmountComponentAtNode` 兜底 |
| 5 | Windows 资源语言 ID | Electron exe 资源语言为 `1033 (0x0409)`，非 `LANG_NEUTRAL(0)`，盲删报 err=87 | `replace-exe-icon.py` v2 枚举实际 `(id, lang)` 同 id 精确覆盖；换版 exe 重新枚举 |
| 6 | hero CSS hash 与 JS 字符串引号转义 | `.{H}_variantBadge` 前缀随构建漂移（当前 `u9aQzG_`）；CSS 含 `"Segoe Script"`，写入 JS 字符串漏 `\"` 反斜杠即触发 SyntaxError | `hero-badge.json` 的 `hashProbe`（B 级）+ `\1` 反向引用（C 级）捕获 hash；JS 字符串固定写作 `font-family:\"Segoe Script\"`；`anchor.test.mjs` ⑨ 系列与 `patches.json` verify 断言回归防线 |

---

## 五、分发校验与已知边界

### 5.1 完整性校验

`verification/checksums.sha256` 覆盖分发目录内除自身外的全部 172 文件（172 行，GNU `sha256sum -c` 兼容格式 `<SHA256>  <相对路径>`：哈希在前、两个空格、POSIX 相对路径、按路径排序）。可直接执行 `sha256sum -c verification/checksums.sha256` 校验；生成方式：**先完成所有文件写入与测试复跑，再逐文件生成清单**。

```bash
sha256sum -c verification/checksums.sha256
sha256sum ../donnie-shell/donnie-plugin/client.js plugin/client.js kit/plugin/client.js
node plugin/robustness-unit-test.mjs        # 158 passed
node --test kit/tests/*.test.mjs            # 45 passed（3 条硬验收需外部基线）
```
Windows 无 `sha256sum` 时用 `Get-FileHash -Algorithm SHA256` 或 Python 逐行核对 `<SHA256>  <相对路径>`。若向 `shell/` 增补文件，**必须重算 `verification/checksums.sha256`**。

### 5.2 两个外部基线 asar（仅测试用，运行时不依赖）

`kit/tests/engine.test.mjs` 的 3 条硬验收以绝对路径读取：
- `app.asar.sidebar-v13`（V13，由 `process.env.DSH_ASAR_V13` 指定；基线 `db6d6724…f085`；纳入第 16 条补丁后输出对齐 `34cef3e7…87b5a`）；
- `%LOCALAPPDATA%\Programs\Donnie\resources\app.asar.bak-<ts>`（ORIG，由 `process.env.DSH_ASAR_ORIG` 指定，原始基线全量迁移，输出同对齐 `34cef3e7…87b5a`）。

两者**均未随分发目录复制**；在其他机器上这 3 条会自动 skip，其余 42 条不依赖外部 asar。运行时（precheck/apply/deploy/rollback）不依赖这两个文件。

### 5.3 未自动化项与操作红线

**未自动化项**
- 新版 DSH（0.4.x）真机 precheck 与锚点提取尚未执行；`kit.json.verifiedDsh` 仅含 0.2.2-alpha.3。
- 图标缓存刷新须由用户执行（`ie4uinit.exe -show` / 重启 explorer / 注销重登）。
- PE 图标替换与实机 asar 原位部署须先由用户退出 Donnie；脚本只守卫与提示，不代杀进程。
- **4 条 canary 补丁写死本机日志路径**（`kit/manifest/anchors/bootflow.json`）；为保持已验证补丁数据与旁路/实机 asar SHA256 不变，本目录未改写该补丁数据，跨机分发前需按目标机调整或移除。
- runtime 探测自动化（在宿主内采集服务形状）v1 不做，由插件降级承担；fuse 生效或签名变化时整套 asar 路线作废（见 `design/04-mod-kit.md` §9）。

**操作红线**
1. **绝不杀 Donnie 进程**（`fix-donnie-icon.ps1` 的 `Stop-Process -Force` 属历史脚本，禁止使用）；**绝不自动启动 Donnie**；**绝不触碰 WorkBuddy** 及其进程/配置。
2. 直接改实机 `resources\app.asar` 前必须先退出 Donnie 并备份；优先旁路产物 + `verify` + `deploy.ps1`。
3. 锚点预检 FAIL 即中止；`--force` 只放行 D14 版本区间，不得放宽其他 FAIL，不得篡改测试断言。
4. 启动/部署环境清理 `ELECTRON_RUN_AS_NODE` / `NODE_OPTIONS` / `NODE_EXTRA_CA_CERTS`；本机 `fs.cpSync` 递归复制整目录触发 `0xC0000409`，批量复制必须逐文件处理。
5. 官方自动更新通道必须关闭（`electron-builder-config.mjs` 已含覆盖），否则一次官方更新会冲掉整个品牌层。

## 6. 0.4.1 在线融合封装（GitHub Actions）

与 0.2.2 的「先封装再改 asar」路线不同，0.4.x 采用**源码级最小覆盖 + GitHub 托管 runner 在线打包**：

- 品牌源：`huataohuang/donnie-buildkit` 的 `shell/`（即本目录发布镜像）。
- 上游源：`huataohuang/deepseek-harness@master`（`0.4.1-alpha.1`），两仓不合并。
- Workflow：`.github/workflows/build-installers.yml`（`workflow_dispatch`，输入 `dsh_ref` 与 `target`）。
- 覆盖脚本：`shell/tools/overlay-minimal-041.py`。阶段 0 差异评估证明 `source-overrides/tier1/` 的 28 个文件基于 0.2.2，其中 5 个代码文件与 0.4.1 差 239–872 行且 2 个文件已删除，整层覆盖会回退上游数千行改动；故改为仅覆盖品牌资产 + 精确合并点。

**覆盖清单（锚点缺失即 exit 1，不做静默降级）**
1. `pnpm-workspace.yaml` 增加 `donnie/*`；`donnie/brand/` 安装 `shell/plugin/` 品牌插件。
2. `bundles.ts` 的 web profile 增加 `@donnie/brand`；`apps/cli/package.json` 增加依赖。
3. `package-target.ts` 将 `donnie/brand` 打入 `packedDsh`；`DeepSeek Harness.app` → `Donnie.app`。
4. `electron-builder-config.mjs`：`productName`/`executableName`/`artifactName`/`protocols` 改为 Donnie。
5. `desktop-build-paths.mjs`：`unpackedDesktopPaths` 定位改为 `Donnie.exe` / `Donnie.app` / `MacOS/Donnie`。
6. `packages/computer-use/cua-macos/native/Package.swift`：`swiftLanguageModes [.v6]` → `[.v5]`（适配 GitHub `macos-15` 的 Xcode 16.4 严格并发检查，不改 Swift 业务源码）。
7. `apps/desktop/scripts/smoke-runtime.ts`：Office 冒烟转换等待 120s → 300s（避免 Intel runner 冷启动超时）。
8. `copy_assets()` 复制 `tier1/` 中的 12 个品牌图标/web public/cli 启动器资产。
9. `write_env_templates()` 写非密占位 `.env.windows` / `.env.macos`（0.4.1 打包前置要求，无任何真实凭据）。

**触发方式**：GitHub 仓库 Actions → `Donnie 在线封装（0.4.x 融合 canary）` → Run workflow，`dsh_ref=master`，`target` 选 `win-x64` / `mac-arm64` / `mac-x64`；Runner 分别为 `windows-latest`、`macos-15`、`macos-15-intel`。产物名 `donnie-<version>-<os>-<arch>-unsigned.exe` / `.dmg`，通过 Actions Artifacts 下载。

**2026-12-31 canary 验证结果**

| 目标 | 结果 | 关键产物 / 说明 |
| --- | --- | --- |
| `win-x64` | PASS（Run 52981057161） | `donnie-0.4.1-alpha.1-win-x64-unsigned.exe`，打包后冒烟（含 `Donnie.exe` 启动、Office 转换、CLI 离线插件）全过 |
| `mac-arm64` | PASS（Run 52988100021） | `donnie-0.4.1-alpha.1-mac-arm64-unsigned.dmg`，12/12 门禁 + 冒烟全过 |
| `mac-x64` | PASS（Run 52996095478） | `donnie-0.4.1-alpha.1-mac-x64-unsigned.dmg`，12/12 门禁 + 冒烟全过；已修复 Xcode Swift 6 并发与 Office 冷启动超时两项上游兼容问题 |

**分发注意**：当前产物为未签名包，Windows 会触发 SmartScreen 提示；macOS 首次打开需 `xattr -cr <app/dmg>` 或复用 `arm64-gate.yml` 的 ad-hoc 重签流程。正式对外分发需在 GitHub Secrets 配置 Windows PFX / Apple Developer 证书，严禁把证书或密钥写入仓库。

**同步口径**：本目录 `DonnieShell-Dist/` 为本地开发源，GitHub `shell/` 为发布镜像；改动 `shell/tools/overlay-minimal-041.py` 后须重算 `verification/checksums.sha256`（当前 173 条）并双向同步。
