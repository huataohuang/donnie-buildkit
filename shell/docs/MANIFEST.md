# donnie-shell MANIFEST

> 适配基线与改动清单。生成：2026-12-30。

## 适配基线

- DSH：`0.2.2-alpha.3`（tag `8bd073392e` 之后的 2026-11-08 构建）
- 工具链：pnpm 11.28.5（packageManager 锁定）/ Node ≥ 24.22.3（0.4.x 起 engines 收紧）
- 历史验证：门禁 10/10（2026-11-05，含插件预装接线复验）

## 改动清单（相对上游基线）

### donnie-plugin/（@donnie/brand v0.1.0，插件层，即拷即用）

| 文件 | 作用 |
|---|---|
| client.js | 浏览器半：登录/注册全内嵌弹窗（登录墙）、账户卡（侧边栏底部，v0.9 支持原生 sidebar 收缩态 rail 紧凑渲染：头像+用量色点+hover 余额气泡 portal）、甜甜圈品牌位（hero/sidebar slot 注册）、imatrix 本地代理对接 |
| index.js | 宿主半：127.0.0.1 本地代理（转发 /api/* /v1/* 到 ai.imatrix.cc）+ /setkey 写凭据 |
| cordis.patch.yml | 插件接线补丁 |
| icon.svg / locale/*.json | 品牌资产与文案 |
| package.json | 包定义（name: @donnie/brand） |
| robustness-unit-test.mjs | 128 用例健壮性单测（node 直接跑，含 v0.9 rail 紧凑态 + v0.10/v0.11 置顶图标列 + v0.12/v0.13 引导气泡 + v0.14 hero 光学放大静态/执行断言） |

### overrides-tier1/（29 个文件，整文件覆盖，零合并）

品牌资产与主进程：
- apps/desktop/resources/icon-macos.png / icon-windows.png / icon.png / donnie.icns
- apps/desktop/scripts/electron-builder-config.mjs（productName=Donnie / 产物名 donnie-* / 协议名）
- apps/desktop/src/locale.ts、src/main.ts（About 面板品牌文案）
- apps/desktop/src/client/WelcomePage.tsx（欢迎页品牌化）
- apps/desktop/renderer/welcome.css、renderer/assets/donnie-welcome.png
- apps/desktop/cli/dsh、dsh.cmd（启动器动态读 CFBundleExecutable）
- apps/web/public/ 五件套图标（apple-touch-icon、favicon×2、icon-192/512、maskable）

UI 组件：
- ui-chat：RunningDonut.tsx（甜甜圈运行动画）、RunningStatus.tsx（挂载点）、ChatView.module.css（spin 动画）、running-donut 测试
- ui-conversation：EmptyHero.tsx、HeroShell.module.css、locales.ts（hero.headline=甜一点，强很多！）
- ui-settings-account：AccountMenu.tsx、locales.ts、onboarding-state.ts
- ui-settings-models：ProviderEditor.tsx（imatrix 字段锁定 + 测试连通）

桌面开屏（2026-12-30 改造）：
- 欢迎页 = 纯动画：动画甜甜圈（donnie-welcome.png 已删除）+ Donnie 字标 + 口号「甜一点，强很多！」
- 欢迎页**无任何登录/API Key 按钮**（#entry-actions 隐藏）；3.2s 后自动 skip → 主窗口
- 应用登录框（AuthOverlay 邮箱/密码弹窗）**原样不动**，欢迎页结束后由主窗口呈现
- 口号样式 .tagline-slogan（18px 次级色）

插件开屏（2026-12-30 改造，client.js）：
- hero 品牌位：HeroDonutMark 浮动动画（开屏期间的动画，reduced-motion 静止）

插件账户卡收缩态适配（2026-12-30 改造，client.js v0.9，03 号设计 §九 T1）：
- 原生已自带 sidebar 收缩（Ctrl+B / topStrip toggle，280px ↔ 0，桌面 rail 56px，同 DOM 切 class 零卸载），零原生改动
- FooterAccountCard 读 slot 协议 `renderSlot("sidebar.footer.action", { wide })`：wide=false（rail 态）渲染紧凑态 = 36px 锚点 + 24px 头像（首字母降级复用）+ 右下 8px 用量色点（复用 USAGE_STEPS 五档配色；无额度数据/不限量 → 中性灰点）
- hover 250ms 余额气泡：内容复用现有 user 状态与 fmtMoney/fmtM/hours（零新数据源），经 react-dom createPortal 挂 document.body（规避 AppFrame sidebarCol overflow:hidden 裁切），贴边自动翻转 + 垂直夹取；react-dom 解析失败降级为无气泡紧凑态
- 点击紧凑态 = openPlatform()（SSO 进平台；renderSlot 无「展开 sidebar」回调可感知）
- wide !== false（含 undefined）保持 v0.8 全宽渲染像素级不变；轮询/storage 同步链路零改动

已部署机制：tools/repack-bootflow.js（对已安装 asar 做最小化手术：welcome.js 吉祥物换 SVG + tagline 换口号 + 3.2s 自动 skip；welcome.css 隐藏按钮 + 口号样式 + 甜甜圈动画；client.js 样式注入 + hero 动画，重算 integrity）+ tools/deploy-bootflow-fix.ps1（停止→备份→替换→重启）

已部署机制（收缩态 v0.9）：tools/repack-sidebar.js（Donnie 运行守卫（不杀进程）→ 仅替换 asar 内 @donnie/brand/client.js 单文件 → integrity 重算 → app.asar.sidebar-v09 自校验：头部自洽/目标命中/条目总数不变/抽样未改文件一致）+ tools/deploy-sidebar.ps1（运行检测→备份→替换→哈希校验，不自动启动 Donnie）

rail 显示修复（Windows 标题栏模式，task#5 BugFix）：tools/repack-sidebar-rail.js（asar 双文件三锚点手术 → app.asar.sidebar-rail）：布局层 collapsedWidth 去掉 windowsTitlebar 归零分支（titlebar 收缩也走 56px rail）；侧边栏 CSS 删除 titlebar collapsed 对 panelList/regionArea/footArea 的 display:none、collapsed padding 0→10px 8px 6px。仅影响 Windows 标题栏 collapsed 态；expanded/drawer/darwin/非 titlebar 均不受影响（其余 13 条 titlebar 规则原样保留）

rail 置顶会话彩色图标列（2026-12-30 改造，client.js v0.10+v0.11，03 号设计 §十一 v3）：
- sidebar.footer.action list 插槽第二实体（id 'donnie-pinned-rail'，注册序在账户卡前 → rail 内渲染在其上方）；inject 扩 ['slots','uiWorkspace','layout']
- 数据零新存储：workspaces.list 快照 pinnedSessionIds（数组序=置顶顺序=颜色序）+ sessions.list 快照取标题/retainedBy.mainView>0 判当前会话；双 store subscribe 即时刷新、卸载退订、rail 态才订阅
- 7 色固定 Apple 系统色按 pin 位置分配（蓝/绿/青/黄/紫/橙/红）+ 首字 monogram（黄/青底深字）+ hover 气泡（复用 AccountBubble portal：完整标题+工作区名，250ms）；当前会话 2px brand 高亮环 + aria-current；>7 截断 + 「⋯」钮（layout.toggleSidebar 展开）；点击 = uiWorkspace.openSession 直接切换不展开
- wide===true / 置顶 0 个渲染 null（展开态零痕迹）；宿主服务缺失防御性降级 null
- v0.11 字段级修复（原生 workspace bundle 实机证据）：items 键名 workspaceId（native L1406，v0.10 误用 x.id → wsName 恒空）；标题字段 displayTitle ?? title（native L5865，title 不保证存在）；服务句柄懒重试（apply 可能早于 uiWorkspace 就绪：HOST_SVC 缓存 ctx，sync/resolveSvc/attach 现场重试 + 500ms 轮询直至就绪，openSession/expandSidebar 缓存句柄缺失时现场 ctx.get）
- 部署：tools/repack-sidebar.js（版本标记守卫 ≥v0.9、旁路输出模式）→ app.asar.sidebar-v12（基于已含 rail 显示修复 + v0.11 的实机 asar 构建）
- robustness-unit-test.mjs：105 用例（v0.11 字段/懒重试断言 10 条 + v0.12 引导气泡断言 15 条）

Ctrl+B 一次性引导气泡（2026-12-30 改造，client.js v0.12+v0.13）：
- 展示：插件加载 2s 后（等 UI 稳定），localStorage 'donnie.hint.ctrlb' 缺省才展示、挂载即写 '1'（一次性，重启不重现）；文案「提示：Ctrl+B 可随时收起 / 展开左侧栏」+ ✕，点任意处关闭，8s 自动淡出（reduced-motion 直接消失）
- 定位：探测原生切换按钮 .z2y6OW_toggle rect 置于其正下方（类名含构建 hash，漂移则降级 left:12 top:44）；上缘小箭头指向按钮
- 挂载：独立 React root（不进 slots，避免影响 shell.overlay 登录墙实体性）；v0.13 根 API 双链——a) react-dom/client 子入口 createRoot（React 18 正统，子入口可能未注册）→ b) 主入口 legacy render + unmountComponentAtNode（console 提示不影响功能）→ 双链均不可用才放弃；统一封装 mountReactRoot 助手（归一 {unmount}）。根因：v0.12 预判 typeof ReactDOM.createRoot 但主入口无此 API → 恒放弃、气泡从未挂载
- 结束 root.unmount + 移除宿主节点；z-index 150（< AuthOverlay 200）；apply 内 try/catch 调用，失败不影响插件功能

Hero 品牌位光学放大（2026-12-30 改造，client.js v0.14，仅 `conversation.hero.brand.mark` 一处）：
- 实测基线：宿主 `EmptyHero.tsx:149` 传 `size:34`；DonutMark viewBox 64×64 内奶油方块占 60/64、甜甜圈环占 44/64 → 34px 时奶油块 31.88px ≈ 标题行高 32px、环 23.38px 仅 0.88× 实测字面高 26.6px（50 物理 px / DPR 1.882），相对「甜一点，强很多！」偏小
- 唯一推荐值 **44px**：环 30.25px = 1.14× 字面高（内联徽标核心略领先文字，重心恰好）；奶油方块 41.25px = 1.29× 行高（上下各溢出字行 4.6px，不压标题）；`align-items:center` + `inline-block` 与标题中心对齐；奶油边距 (44-41.25)/2≈1.4px 使 10px column-gap 下奶油块到首字视觉间距 ≈11.4px，无需改宿主 CSS。40px 环仅 1.03× 仍偏平，46/48px 环 1.19/1.24×、方块高出字行 5.6/6.5px 偏喧宾夺主
- 实施：`HeroDonutMark` 内常量 `HERO_HOST_SIZE=34` / `HERO_MARK_SIZE=44`，宿主传 34 或缺省 → 44；宿主未来显式改为其他尺寸则尊重之；`DonutMark` 默认 size=28 与 SVG 几何、sidebar.brand.mark / 22px 侧栏品牌位全部零改动
- 浮动动画保持 `.donnie-hero-mark` 3s ease-in-out infinite / `translateY(-4px)`（-4px 占 44px 的 9.1%，较 34px 时 11.8% 更克制，节奏自然）与 reduced-motion `animation:none`；无外部图片，仍为内联 SVG
- 视觉对比预览：`_hero-optical-preview.png`（34/40/44/46/48 五档，真实 DonutMark 几何，1.882× DPR，高亮 44px）；生成脚本 `assets/make-hero-optical-preview.py`
- 旁路产物：`app.asar.hero-v14`（基于 app.asar.sidebar-v13 仅替换 brand 插件，SHA256 `4377e7dc92c07792f5fce18780dbcc321b940d4f7364699f8246a7bac0817c51`；未触碰实机 asar，待 Donnie 退出后部署）；双份 `client.js` SHA256 `c1903ccfcc3a13eeeef52014e1314c1697c2a053dce3ba2ff6e39513b179aa68`，`mod-kit/manifest/patches.json` brand 守卫 minVersion 升至 0.14
- 测试：robustness-unit-test.mjs 128/128（新增 16 条 v0.14 用例，含源码原文提取后实际执行 DonutMark/HeroDonutMark 渲染树与覆盖行为）；kit 41/41（硬验收 SHA 更新为 v14 目标产物）

Hero 品牌位跳动动画（2026-12-30 改造，client.js v0.15，仅 `.donnie-hero-mark` 一处，新需求覆盖 v0.14 轻柔浮动）：
- 设计：将 `donnieFloat` 3s / -4px 浮动升级为 `donnieHeroBounce` 2.4s infinite，`transform-origin: 50% 85%`（近底边支点），7 段关键帧 + 分段 timing-function 模拟物理节奏：0% 静止 → 8% 蓄力下蹲 `+2px scale(1.06,0.92)` → 22% 起跳拉长 `-10px scale(0.94,1.08)` → 33% 顶点悬停 `-10px scale(0.98,1.02)` → 45% 落地压扁 `+1.5px scale(1.08,0.90)` → 55% 小回弹 `-3px scale(0.98,1.03)` → 66%~100% 静止（0.82s 停顿）
- 定量理由：峰值 -10px = 22.7%×44px、约 0.31×行高 32px，一眼可见且仍在标题视觉带内；最大横向拉伸 1.08 使奶油块 41.25px → 44.55px，10px column-gap 下到首字视觉间距 11.4px → 9.7px（不拥挤）；transform 不改布局盒，标题「甜一点，强很多！」全程零位移；仅 `.donnie-hero-mark` 受控，DonutMark 几何、44px 尺寸、sidebar/rail/账户卡/引导气泡与 `#donnie-anim-style` 幂等注入均不变；`@media (prefers-reduced-motion: reduce)` 仍 `animation:none` 静止原位
- 动态预览：`_hero-bounce-preview.gif`（真实 DonutMark 几何 + 26px 标题 + 10px 间距，1.882× DPR，25fps × 4.8s = 2 个完整周期，含关键帧参数标注）；关键帧拼图 `_hero-bounce-keyframes.png`；生成脚本 `assets/make-hero-bounce-preview.py`
- 旁路产物：`app.asar.hero-v15`（基于 app.asar.hero-v14 仅替换 brand 插件，逐条目内容 diff 恰 1 项 `dsh/node_modules/@donnie/brand/client.js`，SHA256 `66940e2eb9814c0b9f3443623b98b1f1fbc863821e6d9d0c1ae57a713a094f85`；未触碰实机 asar，待 Donnie 退出后部署）；双份 `client.js` SHA256 `20939cc3f433dfc80d0bbdf12543e962164d5b6680a2708c37700f7dcb5699b4`，`mod-kit/manifest/patches.json` brand 守卫 minVersion 升至 0.15
- 测试：robustness-unit-test.mjs 142/142（含实际执行注入块两次验证幂等、解析关键帧/timing-function/reduced-motion、其他槽位动画不受影响、44px 尺寸不变）；kit 41/41（硬验收目标 SHA 更新为 v15 产物）

Hero 品牌位尺寸放大到 55px（2026-12-30 改造，client.js v0.16，仅 `conversation.hero.brand.mark` 一处，跳动动效逐字节保持 v0.15）：
- 实施：`HERO_MARK_SIZE` 44→55（`HERO_HOST_SIZE=34` 与宿主未来显式覆盖逻辑不变；`DonutMark` 默认 28px、SVG 几何、sidebar.brand.mark 22px 全部零改动）；`#donnie-anim-style` 的 `donnieHeroBounce` 字符串与 v0.15 逐字节一致（已与 `app.asar.hero-v15` 内 brand 条目比对验证）
- 55px 光学数值：奶油方块 60/64×55 = 51.56px = 1.61× 行高 32px（上下各溢出字行约 9.8px）；巧克力甜甜圈环 44/64×55 = 37.81px = 1.42× 实测字面高 26.6px（50 物理 px / DPR 1.882）；奶油边距 (55−51.56)/2 ≈ 1.72px → 10px column-gap 下奶油块到首字视觉间距 ≈ 11.72px；跳动峰值 -10px = 18.2%×55px、最大横向 scale 1.08 使奶油块 51.56→55.69px、视觉间距 11.72→9.66px（仍不拥挤）；transform 不改布局盒，标题「甜一点，强很多！」零位移，reduced-motion 仍静止 55px
- 预览：`_hero-bounce-preview.gif`（55px 跳动 2 周期）、`_hero-bounce-keyframes.png`（7 关键帧拼图）、`_hero-optical-preview.png`（34/44/55 对比高亮 55px）；生成脚本 `assets/make-hero-bounce-preview.py`、`assets/make-hero-optical-preview.py`
- 旁路产物：`app.asar.hero-v16`（基于 app.asar.hero-v15 仅应用 brand-plugin-replace，逐条目内容 diff 恰 1 项 `dsh/node_modules/@donnie/brand/client.js`，23360 条目 / 1567 unpacked 节点一致，integrity 自洽，SHA256 `76c1de5244bd542dabdd99d74067ccb72dc1884aa3b22d17cb5983a45d829d3b`；未触碰实机 asar，待 Donnie 退出后部署）；双份 `client.js` SHA256 `2bcdd4a52220659f127ba2146069e95b31dccf4e9dcf9bf9820e3cebf4690027`，`mod-kit/manifest/patches.json` brand 守卫 minVersion 升至 0.16
- 测试：robustness-unit-test.mjs 142/142（全部 44px 期望更新为 55px，动画注入/关键帧/reduced-motion/显式覆盖断言保持）；kit 41/41（硬验收目标 SHA 更新为 v16 产物）

Hero 跳动在系统关闭「动画效果」下仍生效（2026-12-30 改造，client.js v0.17，真实 bug 根因修复）：
- 根因（实机证据）：运行的 renderer 带 `--app-path="%LOCALAPPDATA%\Programs\Donnie\resources\app.asar"`，其内 `@donnie/brand/client.js` 确为 v0.16（含 `HERO_MARK_SIZE=55` 与 `donnieHeroBounce`），但 Windows「动画效果」关闭 → `SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION=0x1042)` 返回 `False` → Chromium 将 `prefers-reduced-motion` 判为 `reduce` → 命中 `#donnie-anim-style` 末尾的 `@media (prefers-reduced-motion: reduce) { .donnie-hero-mark { animation: none; } }`，跳动被完全禁用（v0.13/v0.14 的 `donnieFloat` 同样因此从未显示）
- 修复：删除 `#donnie-anim-style` 中仅针对 `.donnie-hero-mark` 的 reduced-motion 关闭规则（其余 CSS 字符串 764B、9/9 花括号与 v0.16 逐字节一致，55px 与 `donnieHeroBounce` 7 段关键帧/2.4s/-10px/`transform-origin:50% 85%` 零改动）；账户卡气泡 `#donnie-acct-bubble` 与 Ctrl+B 引导气泡的 reduced-motion 规则逐字节不变。新增应用内显式关闭入口：localStorage 键 `donnie.hero.motion='off'` 时由独立幂等样式 `#donnie-hero-motion-style` 写 `.donnie-hero-mark { animation: none !important; }`，缺省/`'on'`/存储不可用均跳动；`HeroDonutMark` 用 `React.useEffect` 挂载同步一次并监听 `storage` 事件（含 `key===null` 的 clear），localStorage 访问 try/catch 包裹、无 document 场景安全返回
- 旁路产物：`app.asar.hero-v17`（基于 app.asar.hero-v16 仅应用 brand-plugin-replace，逐条目内容 diff 恰 1 项 `dsh/node_modules/@donnie/brand/client.js`，23360 条目 / 1567 unpacked 一致，selfCheck 全过，SHA256 `d750b3e82019d23d76c5269949f033e8a4f3ca4badd37aa2b3c6873b627d4f42`；未触碰实机 asar，待 Donnie 退出后部署）；双份 `client.js` SHA256 `3ab5b8cb815c8fe09b52dee2f14d815242d4dce83734a684784948eeb88e44cc`，`mod-kit/manifest/patches.json` brand 守卫 minVersion 升至 0.17
- 测试：robustness-unit-test.mjs 158/158（实际执行注入块两次验证双样式幂等、764B CSS 与 v0.16 逐字节比对、7 段关键帧、显式 off/on/异常降级、useEffect 与 storage 跨标签同步）；kit 41/41（硬验收目标 SHA 更新为 v17 产物）

### overrides-tier2/（5 个文件，需在新版源码上合并）

| 文件 | 合并内容 |
|---|---|
| packages/bundle/web-app/cordis.patch.yml | 追加 imatrix 提供商行（baseURL/apiKeyEnv:DONNIE_API_KEY/默认模型） |
| pnpm-workspace.yaml | packages 加 `- donnie/*` |
| packages/util/official-bundles/src/bundles.ts | PROFILE_TEMPLATES.web.bundles 加 '@donnie/brand' |
| apps/cli/package.json | dependencies 加 `@donnie/brand: workspace:*` |
| apps/desktop/scripts/package-target.ts | desktop-host pack 后补 `--dir donnie/brand pack --pack-destination <packedDsh>` |

### OS 图标圆角化（2026-12-30 改造，任务 #3）

盘点结论（assets：icon-audit.py → _icon-audit\）：
- Donnie.exe PE 资源图标（任务栏/桌面/开始菜单/Alt-Tab）：7 帧（256/128/64/48/32/24/16）全部**不透明方形**（无 alpha，四角奶油填充 + 海报文字）→ 需修订
- resources\tray.ico / donnie-tray.ico（托盘 + .lnk IconLocation 指向）：256/128 帧角点不透明 → 需修订
- resources\icon.png（BrowserWindow 窗口图标）：512 RGB 不透明海报卡 → 需修订
- .lnk（开始菜单 Donnie.lnk / Uninstall Donnie.lnk）：IconLocation 独立指向 resources\donnie-tray.ico，文件替换后自动生效，无需改 .lnk
- asar 内无图标条目（main.js 生产路径只读 process.resourcesPath 下 icon.png / tray.ico）

修订（assets：generate-donnie-icons.py → _icon-out\）：
- 统一视觉：奶油底(251,248,243)圆角矩形 rx=22% + 居中甜甜圈（donnie-logo.png，Lanczos，小尺寸主体放大 0.88~0.92 防糊），四角真透明
- donnie-rounded.ico：7 帧全 BMP-DIB（exe 资源最大兼容）
- donnie-rounded-512.png：512 RGBA 圆角卡（窗口图标）
- 已替换（replace-donnie-resource-icons.py，备份 tray.ico.bak-<ts> / donnie-tray.ico.bak-<ts> / icon.png.bak-<ts>，回读校验角点 alpha=0 通过）：tray.ico / donnie-tray.ico / icon.png
- exe 资源替换：replace-exe-icon.py（ctypes BeginUpdateResource/UpdateResource/EndUpdateResource，内置 Donnie 运行守卫与回滚）——**Donnie 运行中，待用户退出后执行**；exe 已备份 Donnie.exe.bak-<ts>
- 预览：_icon-preview.png（7 尺寸 × 深/浅双底）

### donnie-mod-kit v1（2026-12-30 实现，任务 #2，按 04 号设计）

声明式 mod-kit：`donnie-shell/mod-kit/`（39 文件）。核心原则：数据驱动流水线——业务知识全在 manifest，未来加补丁只改数据文件。

- **K1 基础设施**：kit.json（v1.0.0 + verifiedDsh 0.2.2-alpha.3）；manifest/dependencies.json（D01-D16 全量，D01-D05 证据串/bundle 归属实机核实：sidebar/agent-team/workspace/layout bundle + web-frontend chunk 的 createRoot/unmountComponentAtNode）；engine/asar-lib.mjs（repack-sidebar 机制层提取：pickle 四字段、packed-only 重建、unpacked 节点快照、integrity、selfCheckAgainst、detectDshVersion 双降级）
- **K2 锚点引擎 + 清单**：engine/anchor-engine.mjs（三级锚点 A exact/B hash 感知（hashProbe 捕获 `_root|_collapsed` 稳定类）/C structural loop（≤maxHits=3，>3 漂移拒绝）；每级恰好 1 命中，0 降级、≥2 拒绝；幂等宽容）；manifest/patches.json（15 条：welcome 5 补丁 + canary 4 连 + rail 2 处 + brand v0.13 整替 + logo add-entry + icon-rounding reserved/disabled）+ manifest/anchors/*.json（**tools/build-manifest.mjs 从「原始基线↔v13」程序化提取并校验唯一性，零手写臆造**）
- **K3 预检**：engine/precheck.mjs（D01-D16 逐条 + 锚点 dry-run 标 A/B/C 命中级 + patchPlan → JSON+人类表格 → FAIL exit 2，仅 D14 可 --force）
- **K4 部署链**：engine/verify.mjs（独立全量自校验 + 逐补丁 verify 断言）；apply.mjs（预检硬门禁→补丁→integrity→旁路产物→自校验，abort 不落盘；实机 asar 原位输出前守卫 Donnie 退出）；deploy.ps1/rollback.ps1（备份 bak-<ts> / SHA256 复核 / 不杀进程 / 不自动启动）
- **K5 测试**：node --test 41 用例全过（anchor 15 / manifest 9 / precheck 9 / engine 8）；fixtures = 实机冻结摘录 + 脚本派生漂移变体（hash 改名→B 命中、拆规则→C loop 3 命中、格式化→B 命中、变量改名→onMiss）
- **硬验收（双线 SHA256 全对齐）**：① 实机 v13 幂等干跑 → `db6d6724…f085` 逐字节一致；② 原始基线 bak-111822 全量迁移（14 补丁全落地 + `--placeholder-offsets` 历史兼容模式：unpacked 占位 offset 基于源尺寸序列，实机 1567/1567 验证）→ 同一 SHA256 逐字节一致。零回归证明成立。
- 已知边界（设计 §9）：runtime 探测 v1 不做（插件降级覆盖）；--force 仅放行 D14；fuse 生效则整套 asar 路线作废（supportedTargets 显式声明）
- 环境坑记录：本环境 `fs.cpSync` 递归复制 mod-kit 全目录触发 0xC0000409，测试 helper 改逐文件复制

### 待实现（设计已出，见 design/）

- [x] 01-boot-animation.md：开屏动画（EmptyHero 覆盖 → HeroDonut 96px 动画 + Donnie 字标）——已实施（asar 手术 + apply.ps1 收编）
- [ ] 02-control-panel-collapse.md：控制面板收缩态（overlay tab，不挤左侧）
- [x] 03-user-panel-collapse.md：用户面板收缩态——v2 结论：原生已自带 rail 收缩，仅插件账户卡 rail 适配（client.js v0.9），见 §八/§九/§十

## 第 16 条 H1 `Base Version` 字标补丁与 QA Round 2（2026-12-31）

- **补丁整合**：`hero-badge-base-version` 作为第 16 条补丁进入 `kit/manifest/patches.json`、`kit/manifest/anchors/hero-badge.json` 与 `kit.json.patches`（Dist 相对源 `mod-kit` 的唯一增量）；目标条目 `dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js`（940306 → 940073 B，diff 2 hunk / +2 / -8 行）。B 级 semantic（`hashProbe` 捕获 `.{H}_variantBadge` 当前 `u9aQzG_`）与 C 级 structural（`\1` 反向引用）双 tier 命中，将 CSS + `for`/`base` 双 span JSX 一次替换为 H1 规格单串 `Base Version`（`"Segoe Script"` Bold 12.5px/16px、`letter-spacing:0`、`font-style:normal`、`var(--dsw-alias-state-error-primary)` 着色 + `.5px` 下划线、`padding-bottom:3px`、`padding-right:2.2px`、`margin-right:-2.2px`、`transform:translateY(.8px)`），保留 `"aria-hidden": "true"`。未新增 D17 依赖条目，前 15 条补丁零改动。
- **JS 转义回归防线**：QA Round 1 发现 CSS 内 `"Segoe Script"` 写入 JS 字符串时漏反斜杠会截断字面量并触发 SyntaxError；定稿固定为 `font-family:\"Segoe Script\"`，并由三道防线锁定：`kit/tests/anchor.test.mjs` ⑨ 系列 4 条断言、`patches.json` 第 16 条 `verify` 的 `contains "font-family:\\\"Segoe Script\\\""` 断言、目标 bundle `node --check` 与硬验收逐字节 SHA256。
- **QA Round 2 GO 与实机状态**：插件健壮性单测 `158/158`；kit 测试 `45/45`（anchor 19 / manifest 9 / precheck 9 / engine 8，含 3 条依赖外部 asar 的基线硬验收），双线输出对齐 `app.asar.badge-h1` SHA256 `34cef3e79ebad7e047829cd34d8b04ab92019cf3f69c94706e3ca992e1887b5a`。已部署实机 `app.asar`，部署前备份 `app.asar.bak-<ts>`（前版 `app.asar.bak-<ts>`）。视觉验收资产归档为 `previews/hero-badge-h1-handwritten.png` 与 `design/make-base-version-handwritten.py`。

## 升级记录

| 日期 | DSH 版本 | 结果 |
|---|---|---|
| 2026-11-05 | 0.2.2-alpha.3 | 历史验证：门禁 10/10，Intel Mac DMG 实测产出 |
| 2026-12-30 | 0.4.x | 套件 v1 整理完成；首次实战待执行（目标版本待定：0.4.0-rc.2 / 0.4.1-alpha.1） |
| 2026-12-31 | 0.2.2-alpha.3 | H1 `Base Version` 字标整合（第 16 条补丁 `hero-badge-base-version`、16 条补丁 / 5 组锚点）；插件 158/158、kit 45/45（含 3 条外部基线硬验收）；QA Round 2 GO，实机部署 `app.asar.badge-h1` `34cef3e7…87b5a`（备份 `bak-<ts>`） |
