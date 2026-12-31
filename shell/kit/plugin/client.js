// Donnie brand + account client plugin (v0.17).
// Slots: conversation hero brand mark, sidebar brand mark/name, sidebar footer(list ×2).
// Account: 登录/注册全内嵌（注册成功自动登录，零跳转），直连 imatrix 官方
// 第三方对接 API；全部账户数据由 imatrix 回写，DSH 只做壳。
// UI: 颜色一律走 DSH 原生 --dsw-alias-* 主题变量，自动适配明暗主题。
// v0.9: FooterAccountCard 适配原生 sidebar 收缩态（56px rail）。原生 slot 协议
//       renderSlot("sidebar.footer.action", { wide }) 在 rail 态传 wide=false：
//       紧凑态 = 24px 头像 + 右下 8px 用量色点（复用 USAGE_STEPS 五档配色，
//       无额度数据/不限量 → 中性灰点）；hover 250ms 浮出余额气泡（内容与全宽卡
//       同源，零新数据源），经 react-dom createPortal 挂 document.body——
//       AppFrame .sidebarCol{overflow:hidden} 会裁切 rail 内绝对定位元素，
//       portal 是唯一不被裁切的通路；贴边自动翻转方向。
//       wide !== false（含 undefined）保持 v0.8 全宽渲染像素级不变（回归红线）。
// v0.10: 收缩 rail 置顶会话彩色图标列（03 号设计 §十一 v3）。sidebar.footer.action
//       是 list 插槽（允许多实体）：新组件 RailPinnedSessions 以 id 'donnie-pinned-rail'
//       注册在账户卡之前 → rail 内渲染在其上方。数据零新存储：ctx.get("uiWorkspace")
//       的 workspaces.list 快照 pinnedSessionIds（数组序=置顶顺序=颜色序）+
//       sessions.list 快照取标题/retainedBy.mainView>0 判当前会话；双 store subscribe
//       即时刷新，卸载退订。7 色固定 Apple 系统色按 pin 位置分配（色盲友好冗余编码：
//       位置序 + 标题首字 monogram + hover 气泡），当前会话 2px brand 高亮环，
//       >7 截断 + 中性「⋯」钮（点击 layout.toggleSidebar 展开）。点击图标 =
//       uiWorkspace.openSession 直接切换不展开。wide===true 渲染 null（展开态零痕迹）；
//       置顶 0 个渲染 null。宿主服务缺失时防御性降级为 null，绝不炸宿主。
// v0.11: 置顶图标列字段级修复（原生 workspace bundle 实机提取证据）：
//       ① workspaces.list.items 元素的键是 workspaceId（native L1406
//       item.workspaceId === workspaceId），v0.10 误用 x.id → wsName 恒为空；
//       ② 会话行展示标题字段是 displayTitle（native L5865 displayTitle ?? sessionId，
//       title 不保证存在）→ 标题取 displayTitle ?? title，均缺省/trim 后空走纯色点降级；
//       ③ 服务句柄懒重试：插件 apply 可能早于 uiWorkspace 服务就绪（cordis 时序
//       无法保证），一次性赋值会永久 null → HOST_SVC 缓存 ctx，sync/openSession/
//       expandSidebar 在句柄缺失时现场 ctx.get 重试（try/catch），首次成功后
//       一并补齐缓存并补挂订阅。
// v0.12: Ctrl+B 一次性引导气泡。插件加载 2s 后（等 UI 稳定）在标题栏切换按钮下方
//       展示「提示：Ctrl+B 可随时收起 / 展开左侧栏」，点任意处/✕ 关闭，8s 自动淡出
//       （reduced-motion 直接消失）。一次性：localStorage 'donnie.hint.ctrlb' 缺省
//       才展示，挂载即写 '1'（重启不重现）。不进 slots（shell.overlay 实体性未知，
//       避免影响登录墙）——独立 React root（ReactDOM.createRoot）挂 document.body，
//       结束时 unmount+移除宿主节点；react-dom 不可解析/无 createRoot 则完全不展示。
//       定位：探测原生切换按钮 .z2y6OW_toggle rect（构建 hash 类名，升级可能漂移），
//       探测不到降级 left:12 top:44（标题栏高约 40px，即按钮正下方）。z-index 150
//       （低于 AuthOverlay 200，高于内容）。同时只一个实例（root 节点 id + LS 双保险）。
// v0.13: 引导气泡挂载修复。根因：React 18 的 createRoot 只在 react-dom/client 子入口
//       导出，主入口没有 → v0.12 的 typeof ReactDOM.createRoot 恒不成立 → 静默放弃，
//       气泡从未挂载（旁证：createPortal 气泡正常 → 主入口解析无误，唯独 createRoot
//       拿不到）。修复：工厂顶部新增 ReactDOMClient（try require('react-dom/client')，
//       ModuleLoader 懒 CJS 子路径是否注册未确认，可能失败）；mountCtrlBHint 按双链
//       取根 API——a) react-dom/client 的 createRoot；b) 主入口 legacy render +
//       unmountComponentAtNode（React 18 仍导出，有 console 提示不影响功能）；
//       a/b 均不可用才放弃。统一封装 mountReactRoot 助手（返回归一 {unmount}），
//       分支不散落。其余（账户卡/置顶列/气泡定位与一次性逻辑）零改动。
// v0.14: Hero 品牌位光学放大（仅 conversation.hero.brand.mark 一处，其余 DonutMark 全部不变）。
//       宿主 EmptyHero.tsx:149 传 size:34；DonutMark viewBox 64×64 内奶油方块占 60/64、
//       巧克力甜甜圈环占 44/64，故 34px 时奶油块 31.88px ≈ 标题行高 32px、环 23.38px
//       仅 0.88× 实测字面高 26.6px（50 物理 px / DPR 1.882）→ 相对「甜一点，强很多！」偏小。
//       选定 44px：环 30.25px = 1.14× 字面高（内联徽标核心略领先文字，重心恰好），
//       奶油方块 41.25px = 1.29× 行高（上下各溢出字行 4.6px，边框感轻盈不压标题）；
//       奶油边距 (44-41.25)/2≈1.4px 使 10px column-gap 下奶油块到首字视觉间距 ≈11.4px，
//       与中心对齐（align-items:center + inline-block）协同，无需改宿主 CSS。
//       40px 环仅 1.03× 字面仍偏平，46/48px 环 1.19/1.24×、方块高出字行 5.6/6.5px 越显喧宾夺主。
//       浮动位移保持 -4px（占 44px 的 9.1%，与 34px 时 11.8% 相比更克制，节奏自然），
//       reduced-motion 行为不变；不引入外部图片，仍为内联 SVG 与主题色资产。
// v0.15: Hero 品牌位（仅 .donnie-hero-mark）由轻柔浮动升级为跳动 donnieHeroBounce。
//       周期 2.4s，transform-origin 50% 85%（近底边支点，落地压扁时底边近似贴地）；
//       0% 静止 → 8% 蓄力下蹲 +2px scale(1.06,0.92) → 22% 起跳拉长 -10px scale(0.94,1.08)
//       → 33% 顶点悬停 -10px scale(0.98,1.02) → 45% 落地压扁 +1.5px scale(1.08,0.90)
//       → 55% 小回弹 -3px scale(0.98,1.03) → 66%~100% 静止（0.82s 停顿）。
//       定量依据：峰值 -10px = 22.7%×44px、约 0.31×行高 32px，一眼可见但不越出标题视觉带；
//       最大横向压缩 0.94/拉伸 1.08 使奶油方块 41.25px 仅在落地瞬间到 44.55px，
//       10px column-gap 下到首字视觉间距仍 ≈9.7px（静止 11.4px），不拥挤、不推挤标题
//       （transform 不改布局盒）；各段 animation-timing-function 模拟蓄力/起跳/下落/回弹。
//       reduced-motion 仍为 animation:none 静止 44px 原位；其余槽位图标与动画零改动。
// v0.16: 按「尺寸放大到 55px」仅把 hero 品牌位从 44px 抬至 55px，跳动参数逐字节保持不变。
//       55px 光学数值：奶油方块 60/64×55 = 51.56px = 1.61× 行高 32px（上下各溢出字行约 9.8px）；
//       巧克力甜甜圈环 44/64×55 = 37.81px = 1.42× 实测字面高 26.6px（50 物理 px / DPR 1.882）。
//       奶油边距 (55-51.56)/2 ≈ 1.72px → 10px column-gap 下奶油块到首字视觉间距 ≈ 11.72px。
//       跳动峰值 -10px = 18.2%×55px；最大横向 scale 1.08 使奶油块 51.56→55.69px、
//       视觉间距 11.72→9.66px，仍不拥挤；transform 不改布局盒，标题「甜一点，强很多！」零位移；
//       reduced-motion 仍静止 55px；#donnie-anim-style 的 donnieHeroBounce 字符串逐字节不变，
//       DonutMark SVG 几何、默认 28px 与 sidebar.brand.mark 22px 全部零改动。
// v0.17: 修复「重启后没看到 hero 跳动」——实机根因：Windows 系统「动画效果」关闭，
//       SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION=0x1042) 返回 False，Chromium 据此把
//       prefers-reduced-motion 判为 reduce，命中 #donnie-anim-style 末尾注入的
//       @media (prefers-reduced-motion: reduce) { .donnie-hero-mark { animation: none; } }，
//       跳动被完全禁用（v0.13/v0.14 的 donnieFloat 轻柔浮动同样因此从未显示）。
//       用户明确要求 hero 位跳动优先于系统减少动态开关：删除该条 hero reduced-motion 关闭
//       规则，账户卡气泡/引导气泡等其他槽位的 reduced-motion 规则逐字节不变；同时提供应用内
//       显式关闭入口 localStorage 'donnie.hero.motion'='off'（缺省/'on'/存储不可用均跳动）：
//       独立幂等样式 #donnie-hero-motion-style 仅在 off 时写
//       .donnie-hero-mark { animation: none !important; }，HeroDonutMark 挂载时 React.useEffect
//       同步一次并监听 storage 事件（兼容 apply 早于 localStorage 可用与跨标签变更）。
//       HERO_MARK_SIZE=55 与 donnieHeroBounce 7 段关键帧、2.4s、-10px、transform-origin 50% 85%
//       逐字节不变；DonutMark 几何、默认 28px、sidebar 22px、rail/账户卡/登录墙零改动。
window.__ModuleLoader__.load({
  id: '@donnie/brand',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    // v0.9: rail 紧凑态 hover 气泡需 react-dom createPortal。原生包
    // dsh-client-ui-sidebar-right 同样 require("react-dom")（ModuleLoader 可解析）；
    // 解析失败/无 createPortal 时降级：紧凑态仍渲染头像+色点+点击进平台，仅无气泡。
    const ReactDOM = (() => { try { return require('react-dom'); } catch { return null; } })();
    // v0.13: React 18 的 createRoot 只在 react-dom/client 子入口导出（主入口没有）。
    // ModuleLoader 懒 CJS 子路径是否注册 react-dom/client 未确认（原生侧
    // require("react/jsx-runtime") 子路径可用，说明子路径机制存在），解析失败降级
    // legacy render——双链缺一不可，勿假设子入口必然成功。
    const ReactDOMClient = (() => { try { return require('react-dom/client'); } catch { return null; } })();
    const CAN_PORTAL = !!(ReactDOM && typeof ReactDOM.createPortal === 'function');
    // v0.9: rail 紧凑账户卡样式——hover 背景对齐原生 rail .iconButton 规格
    //（--dsw-alias-interactive-bg-hover），气泡入场动画 + reduced-motion 静止。
    if (typeof document !== 'undefined' && !document.getElementById('donnie-rail-account-style')) {
      const stRail = document.createElement('style');
      stRail.id = 'donnie-rail-account-style';
      stRail.textContent = '#donnie-rail-account:hover { background: var(--dsw-alias-interactive-bg-hover); }'
        + '.donnie-acct-bubble { animation: donnieBubbleIn 140ms ease-out; }'
        + '@keyframes donnieBubbleIn { from { opacity: 0; transform: translateY(2px); } to { opacity: 1; transform: none; } }'
        + '@media (prefers-reduced-motion: reduce) { .donnie-acct-bubble { animation: none; } }';
      document.head.appendChild(stRail);
    }
    // donnie-shell v0.15: hero 甜甜圈跳动（仅 .donnie-hero-mark；v0.17 起不受系统 reduced-motion 关闭）
    if (typeof document !== 'undefined' && !document.getElementById('donnie-anim-style')) {
      const st = document.createElement('style');
      st.id = 'donnie-anim-style';
      st.textContent = '.donnie-hero-mark { transform-origin: 50% 85%; animation: donnieHeroBounce 2.4s infinite; } @keyframes donnieHeroBounce { 0% { transform: translateY(0) scale(1, 1); animation-timing-function: ease-in; } 8% { transform: translateY(2px) scale(1.06, 0.92); animation-timing-function: cubic-bezier(0.22, 0.85, 0.32, 1); } 22% { transform: translateY(-10px) scale(0.94, 1.08); animation-timing-function: ease-out; } 33% { transform: translateY(-10px) scale(0.98, 1.02); animation-timing-function: ease-in; } 45% { transform: translateY(1.5px) scale(1.08, 0.90); animation-timing-function: cubic-bezier(0.2, 0.85, 0.3, 1); } 55% { transform: translateY(-3px) scale(0.98, 1.03); animation-timing-function: ease-out; } 66%, 100% { transform: translateY(0) scale(1, 1); } }';
      document.head.appendChild(st);
    }
    // donnie-shell v0.17: hero 跳动优先于 Windows 系统「动画效果」关闭导致的 reduce，
    // 仅应用内显式 localStorage 'donnie.hero.motion'='off' 才关闭；独立幂等样式节点。
    const HERO_MOTION_LS_KEY = 'donnie.hero.motion';
    function syncHeroMotionOverride() {
      if (typeof document === 'undefined') return;
      let st = document.getElementById('donnie-hero-motion-style');
      let off = false;
      try {
        off = typeof localStorage !== 'undefined'
          && localStorage.getItem(HERO_MOTION_LS_KEY) === 'off';
      } catch (_) { off = false; } // 隐私模式/禁用存储：降级为默认开启
      const css = off ? '.donnie-hero-mark { animation: none !important; }' : '';
      if (!st) {
        st = document.createElement('style');
        st.id = 'donnie-hero-motion-style';
        document.head.appendChild(st);
      }
      if (st.textContent !== css) st.textContent = css;
    }
    syncHeroMotionOverride();

    // Donnie 品牌色：仅用于 DonutMark logo 资产本身，UI 一律走 DSH 主题变量。
    const CHOCO = '#6E4526';
    const CREAM = '#F2E8D9';
    // DSH 原生主题别名（与宿主 --dsw-alias-* 体系同源，自动适配明暗主题）
    const T = {
      text: 'var(--dsw-alias-label-primary)',
      text2: 'var(--dsw-alias-label-secondary)',
      text3: 'var(--dsw-alias-label-tertiary)',
      brand: 'var(--dsw-alias-brand-primary)',
      btnFill: 'var(--dsw-alias-button-primary-fill)',
      btnText: 'var(--dsw-alias-label-primary-inverted)',
      hover: 'var(--dsw-alias-interactive-bg-hover)',
      active: 'var(--dsw-alias-interactive-bg-active)',
      border: 'var(--dsw-alias-border-l2)',
      borderSoft: 'var(--dsw-alias-border-l1)',
      layer1: 'var(--dsw-alias-bg-layer-1)',
      layer2: 'var(--dsw-alias-bg-layer-2)',
      err: 'var(--dsw-alias-state-error-primary)',
      ok: 'var(--dsw-alias-state-success-primary)',
      link: 'var(--dsw-alias-link)',
    };
    const IMATRIX_BASE = 'https://ai.imatrix.cc'; // 写死：产品不暴露模型服务配置
    const LS_TOKEN = 'donnie.imatrix.token';
    const LS_KEY = 'donnie.imatrix.key';

    // 套餐额度进度条「用量红绿灯」：按已用比例 5 档换色（0/30/50/70/90 分档）。
    // 用系统级标准色，明暗主题下均保持可读；c1→c2 为条内轻渐变端色。
    const USAGE_STEPS = [
      { limit: 30, c1: '#34c759', c2: '#2aa84a' },  // 绿 · 充裕
      { limit: 50, c1: '#0a84ff', c2: '#0a6fd6' },  // 蓝 · 正常
      { limit: 70, c1: '#ffcc00', c2: '#e0b300' },  // 黄 · 偏高
      { limit: 90, c1: '#ff9500', c2: '#e08600' },  // 橙 · 警戒
      { limit: Infinity, c1: '#ff3b30', c2: '#e0342a' }, // 红 · 告急
    ];
    function usageLevel(pct) {
      const p = Number(pct) || 0;
      return USAGE_STEPS.find((s) => p < s.limit) || USAGE_STEPS[USAGE_STEPS.length - 1];
    }

    function DonutMark(props) {
      const size = (props && props.size) || 28;
      return h('svg', {
        viewBox: '0 0 64 64', width: size, height: size, 'aria-label': 'Donnie',
        style: { display: 'block' },
      },
        h('rect', { x: 2, y: 2, width: 60, height: 60, rx: 14, fill: CREAM }),
        h('path', { fillRule: 'evenodd', fill: CHOCO, d: 'M32 10c12.15 0 22 9.85 22 22s-9.85 22-22 22-22-9.85-22-22 9.85-22 22-22zm0 14a8 8 0 100 16 8 8 0 000-16z' }),
        h('circle', { cx: 20, cy: 24, r: 2, fill: '#F09595' }),
        h('circle', { cx: 44, cy: 21, r: 2, fill: '#97C459' }),
        h('circle', { cx: 47, cy: 38, r: 2, fill: '#EF9F27' }),
        h('circle', { cx: 18, cy: 40, r: 2, fill: '#85B7EB' }),
        h('rect', { x: 38, y: 14, width: 6, height: 2.6, rx: 1.3, transform: 'rotate(30 41 15.3)', fill: '#F0997B' }),
        h('rect', { x: 13, y: 31, width: 6, height: 2.6, rx: 1.3, transform: 'rotate(-40 16 32.3)', fill: '#5DCAA5' }),
        h('rect', { x: 41, y: 47, width: 6, height: 2.6, rx: 1.3, transform: 'rotate(20 44 48.3)', fill: '#ED93B1' }),
        h('circle', { cx: 28, cy: 27, r: 3.4, fill: '#FFFFFF' }), h('circle', { cx: 28.9, cy: 27.6, r: 1.7, fill: '#3A2A1E' }),
        h('circle', { cx: 37, cy: 27, r: 3.4, fill: '#FFFFFF' }), h('circle', { cx: 36.1, cy: 27.6, r: 1.7, fill: '#3A2A1E' }),
        h('path', { d: 'M30 33.4q2.4 2.2 4.8 0', stroke: '#3A2A1E', strokeWidth: 1.4, fill: 'none', strokeLinecap: 'round' }),
      );
    }

    // donnie-shell v0.14: hero 品牌位光学尺寸（仅此一处覆盖 size，不碰 DonutMark 默认 28）
    // 宿主现行传 size:34 → v0.14 抬至 44 → v0.16 抬至 55；若宿主未来改为其他显式尺寸则尊重之。
    // v0.15: 外层 .donnie-hero-mark 承载 donnieHeroBounce 跳动（v0.16 动画参数逐字节不变）。
    // v0.17: 挂载时同步显式关闭开关，并监听 storage 事件（apply 早于 localStorage 可用/跨标签变更）。
    const HERO_HOST_SIZE = 34;
    const HERO_MARK_SIZE = 55;
    function HeroDonutMark(props) {
      if (React && typeof React.useEffect === 'function') {
        React.useEffect(() => {
          syncHeroMotionOverride();
          if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
          const onStorage = (e) => {
            if (!e || e.key === null || e.key === HERO_MOTION_LS_KEY) syncHeroMotionOverride();
          };
          window.addEventListener('storage', onStorage);
          return () => window.removeEventListener('storage', onStorage);
        }, []);
      }
      const requested = props && props.size;
      const heroSize = (typeof requested === 'number' && requested !== HERO_HOST_SIZE)
        ? requested : HERO_MARK_SIZE;
      return h('span', { className: 'donnie-hero-mark', style: { display: 'inline-block' } },
        h(DonutMark, Object.assign({}, props, { size: heroSize })));
    }

    function BrandName() {
      return h('span', {
        style: {
          fontFamily: '-apple-system, system-ui, sans-serif', fontWeight: 700,
          fontSize: 16, color: T.text, letterSpacing: 0.2, userSelect: 'none',
        },
      }, 'Donnie');
    }

    // imatrix 统一响应信封：{code, message, data, success}。文档成功码为 0，
    // 实测生产登录成功返回 code=200；错误响应带 success=false。api() 内统一裁决。
    // 所有请求经宿主侧本地代理转发（ai.imatrix.cc 对鉴权接口不开放 CORS，
    // 浏览器直连会在预检阶段被拦）；代理由插件宿主半在 127.0.0.1 起，
    // 仅转发白名单路径，客户端探测端口后复用。
    let PROXY_BASE = null;
    let PROXY_RETRY_AFTER = 0; // 探测失败后的负缓存：30s 内不再空转 5 端口，操作即时报错
    const PROXY_PORTS = [33177, 33178, 33179, 33180, 33181];
    async function resolveProxy() {
      if (PROXY_BASE) return PROXY_BASE;
      if (Date.now() < PROXY_RETRY_AFTER) return null;
      for (const p of PROXY_PORTS) {
        try {
          const r = await fetch('http://127.0.0.1:' + p + '/ping', { signal: AbortSignal.timeout(1500) });
          const j = await r.json().catch(() => null);
          if (j && j.donnie && j.proxy === 'imatrix') { PROXY_BASE = 'http://127.0.0.1:' + p; PROXY_RETRY_AFTER = 0; break; }
        } catch { /* port not up: probe next */ }
      }
      if (!PROXY_BASE) PROXY_RETRY_AFTER = Date.now() + 30000;
      return PROXY_BASE;
    }

    function apiError(message, status, code) {
      const e = new Error(message);
      if (status !== undefined) e.status = status;
      if (code !== undefined) e.code = code;
      return e;
    }
    const NET_TIMEOUT = /timeout|timed?\s*out|abort/i;

    async function api(path, body, token) {
      const base = await resolveProxy();
      if (!base) throw apiError('本地服务代理未启动，请重启 Donnie 后重试');
      let res;
      try {
        res = await fetch(base + '/forward', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, method: body ? 'POST' : 'GET', payload: body, token }),
          signal: AbortSignal.timeout(25000),
        });
      } catch (err) {
        // 网络层失败：超时/断网/代理中断，统一转成可读中文（原错误多为英文 AbortError）
        throw apiError(NET_TIMEOUT.test(String((err && err.name) || '') + ' ' + String((err && err.message) || ''))
          ? '网络超时，请检查网络后重试' : '网络异常，请检查网络后重试');
      }
      const raw = await res.json().catch(() => ({}));
      if (raw.error) throw apiError(raw.error, raw.status);
      const data = (raw.body && typeof raw.body === 'object') ? raw.body : {};
      // 信封判断（按权威度从高到低）：
      // 1) success === false：imatrix 错误响应实测携带该字段（如
      //    {"code":1001,"message":"用户不存在","data":null,"success":false}），
      //    以它为权威错误信号，直接抛平台 message；status/code 随错误携带，
      //    供调用方区分「鉴权失效（401，应登出）」与「其他业务/网络失败」。
      // 2) code 为数字且不在 {0, 200}：文档写成功码 0；实测生产登录成功
      //    返回 200，均视为成功；其余数字码视为业务失败。
      // 3) 代理侧 HTTP 状态 >= 400 时兜底抛错（信封未给出错误信号时）。
      if (data.success === false) {
        throw apiError(data.message || (typeof data.code === 'number' ? ('code ' + data.code) : '请求失败'), raw.status, data.code);
      }
      if (typeof data.code === 'number' && data.code !== 0 && data.code !== 200) {
        throw apiError(data.message || ('code ' + data.code), raw.status, data.code);
      }
      if (raw.status >= 400) throw apiError(data.message || ('HTTP ' + raw.status), raw.status);
      return data;
    }

    const btnStyle = (extra) => Object.assign({
      width: '100%', padding: '8px 0', fontSize: 13, borderRadius: 8, border: 'none',
      background: T.btnFill, color: T.btnText, cursor: 'pointer', fontWeight: 700,
      fontFamily: 'inherit',
    }, extra || {});

    // v0.8.1: 登录为主视图（密码/手机验证码分段切换），注册为独立子页，
    // 入口是底部小字链接；注册成功自动登录，全程零跳转。配色走 DSH 主题变量。
    function AuthView(props) {
      const view = props.view; // 'login' | 'register'（由弹层持有，标题联动）
      const setView = props.setView;
      const [tab, setTab] = React.useState('password'); // 登录方式: password | sms
      const [email, setEmail] = React.useState('');
      const [nickname, setNickname] = React.useState('');
      const [password, setPassword] = React.useState('');
      const [phone, setPhone] = React.useState('');
      const [code, setCode] = React.useState('');
      const [orgName, setOrgName] = React.useState('');
      const [referralCode, setReferralCode] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [countdown, setCountdown] = React.useState(0);
      const field = { width: '100%', boxSizing: 'border-box', padding: '9px 10px', fontSize: 13, borderRadius: 8, border: '1px solid ' + T.border, background: 'transparent', color: T.text, marginBottom: 10, fontFamily: 'inherit' };

      React.useEffect(() => {
        if (!countdown) return;
        const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
        return () => clearTimeout(t);
      }, [countdown]);

      const reset = (msg) => { setError(''); setNotice(msg || ''); };
      const switchTab = (m) => { setTab(m); reset(''); };
      // 宽松邮箱校验：只挡明显乱填（缺 @ 或缺域名），细节交给平台判定
      const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      // 同步防重锁：disabled 置灰依赖 React 重渲染（异步），同步双击会双发请求；
      // ref 锁在同一次事件循环内立即生效，彻底杜绝重复提交。
      const lock = React.useRef(false);
      const acquire = () => { if (lock.current) return false; lock.current = true; return true; };
      const release = () => { lock.current = false; };

      async function finishWithToken(token) {
        if (!token) throw new Error('平台未返回会话凭证');
        await fetchProfile(token);
        if (props.onAuthed) props.onAuthed();
      }

      async function sendSms() {
        reset('');
        if (!/^1[3-9]\d{9}$/.test(phone)) { setError('请输入正确的手机号'); return; }
        if (!acquire()) return;
        setBusy(true);
        try {
          await api('/api/auth/send-sms-code', { phone });
          setNotice('验证码已发送，请查收短信');
          setCountdown(60);
        } catch (err) {
          setError(String(err.message || err));
        } finally { release(); setBusy(false); }
      }

      async function sendEmailCode() {
        reset('');
        if (!EMAIL_OK.test(email.trim())) { setError('请输入正确的邮箱地址'); return; }
        if (!acquire()) return;
        setBusy(true);
        try {
          await api('/api/auth/send-code', { email: email.trim() });
          setNotice('验证码已发送，请查收邮件');
          setCountdown(60);
        } catch (err) {
          setError(String(err.message || err));
        } finally { release(); setBusy(false); }
      }

      async function submitLogin() {
        reset('');
        if (!acquire()) return;
        setBusy(true);
        try {
          let token;
          if (tab === 'password') {
            if (!email || !password) throw new Error('请填写邮箱和密码');
            if (!EMAIL_OK.test(email.trim())) throw new Error('请输入正确的邮箱地址');
            const res = await api('/api/auth/login', { email: email.trim(), password });
            token = res.data && res.data.token;
          } else {
            if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('请输入正确的手机号');
            if (!code) throw new Error('请填写验证码');
            const res = await api('/api/auth/login/phone', { phone, code });
            token = res.data && res.data.token;
          }
          await finishWithToken(token);
        } catch (err) {
          setError(String(err.message || err));
        } finally { release(); setBusy(false); }
      }

      async function submitRegister() {
        reset('');
        if (!acquire()) return;
        setBusy(true);
        try {
          if (!nickname.trim()) throw new Error('请填写昵称');
          if (!EMAIL_OK.test(email.trim())) throw new Error('请输入正确的邮箱地址');
          if (!code) throw new Error('请填写邮箱验证码');
          if (!password || password.length < 6) throw new Error('密码至少 6 位');
          // 负载与官方注册页逐字段对齐（orgName/referralCode 为选填，空则不传）
          const payload = { email: email.trim(), password, nickname: nickname.trim(), code: code.trim() };
          if (orgName.trim()) payload.orgName = orgName.trim();
          if (referralCode.trim()) payload.referralCode = referralCode.trim();
          await api('/api/auth/register', payload);
          // 注册成功 → 用刚填的凭据自动登录，用户无感进入 Donnie
          try {
            const res = await api('/api/auth/login', { email: email.trim(), password });
            await finishWithToken(res.data && res.data.token);
          } catch (err) {
            // 账号已建好但自动登录失败：明示用户下一步动作，避免「注册了却登不上」的困惑
            throw new Error('注册成功，但自动登录失败（' + String(err.message || err) + '）。请点「返回登录」用刚设置的密码登录');
          }
        } catch (err) {
          setError(String(err.message || err));
        } finally { release(); setBusy(false); }
      }

      // 登录方式分段切换：圆角容器 + 选中项浮起，弱化边框感
      const segWrap = { display: 'flex', background: 'var(--dsw-alias-bg-skeleton)', borderRadius: 9, padding: 3, gap: 2, marginBottom: 12 };
      const segOpt = (m, label) => {
        const active = tab === m;
        return h('button', {
          key: m, onClick: () => switchTab(m),
          style: {
            flex: 1, padding: '6px 0', fontSize: 12, borderRadius: 7, cursor: 'pointer', border: 'none',
            background: active ? T.layer1 : 'transparent', color: active ? T.text : T.text3,
            fontWeight: active ? 700 : 400,
          },
        }, label);
      };

      const linkBtn = (label, onClick) => h('button', {
        onClick, style: {
          border: 'none', background: 'none', padding: 0, cursor: 'pointer',
          fontSize: 12, color: T.link, fontWeight: 600, fontFamily: 'inherit',
        },
      }, label);

      const codeRow = (onSend, placeholder) => h('div', { style: { display: 'flex', gap: 8 } },
        h('input', { style: Object.assign({}, field, { flex: 1, marginBottom: 10 }), value: code, onChange: (e) => setCode(e.target.value), placeholder: placeholder || '验证码', inputMode: 'numeric' }),
        h('button', {
          onClick: onSend, disabled: busy || countdown > 0,
          style: { flexShrink: 0, padding: '0 12px', fontSize: 12, borderRadius: 8, cursor: countdown > 0 ? 'default' : 'pointer', border: '1px solid ' + T.border, background: T.hover, color: T.text, fontWeight: 600 },
        }, countdown > 0 ? countdown + 's' : '发送验证码'),
      );

      const msgEls = h(React.Fragment, null,
        error && h('div', { style: { fontSize: 11, color: T.err, marginBottom: 8 } }, error),
        notice && !error && h('div', { style: { fontSize: 11, color: T.ok, marginBottom: 8 } }, notice),
      );

      if (view === 'register') {
        // 字段与顺序对齐官方注册页：昵称 → 邮箱 → 验证码 → 密码 → 组织码 → 推荐码
        return h('div', null,
          h('input', { style: field, value: nickname, onChange: (e) => setNickname(e.target.value), placeholder: '你的称呼', maxLength: 24 }),
          h('input', { style: field, value: email, onChange: (e) => setEmail(e.target.value), placeholder: '邮箱（用于登录与接收验证码）', type: 'email', autoComplete: 'username' }),
          codeRow(sendEmailCode, '6 位验证码'),
          h('input', { style: field, value: password, onChange: (e) => setPassword(e.target.value), placeholder: '设置密码（至少 6 位）', type: 'password', autoComplete: 'new-password' }),
          h('input', { style: field, value: orgName, onChange: (e) => setOrgName(e.target.value), placeholder: '组织名称（不填则注册为个人用户）', maxLength: 64 }),
          h('input', { style: field, value: referralCode, onChange: (e) => setReferralCode(e.target.value), placeholder: '代理商推荐码（选填）', maxLength: 32 }),
          msgEls,
          h('button', { onClick: submitRegister, disabled: busy, style: btnStyle({ opacity: busy ? 0.6 : 1 }) }, busy ? '处理中…' : '注册并进入'),
          h('div', { style: { textAlign: 'center', marginTop: 12, fontSize: 12 } },
            h('span', { style: { color: T.text3 } }, '已有账号？'),
            linkBtn('返回登录', () => { setView('login'); reset(''); }),
          ),
        );
      }
      return h('div', null,
        h('div', { style: segWrap },
          segOpt('password', '密码登录'),
          segOpt('sms', '手机验证码'),
        ),
        tab === 'password'
          ? h(React.Fragment, null,
              h('input', { style: field, value: email, onChange: (e) => setEmail(e.target.value), placeholder: '邮箱', type: 'email', autoComplete: 'username' }),
              h('input', { style: field, value: password, onChange: (e) => setPassword(e.target.value), placeholder: '密码', type: 'password', autoComplete: 'current-password' }),
            )
          : h(React.Fragment, null,
              h('input', { style: field, value: phone, onChange: (e) => setPhone(e.target.value), placeholder: '手机号', type: 'tel', autoComplete: 'tel' }),
              codeRow(sendSms),
            ),
        msgEls,
        h('button', { onClick: submitLogin, disabled: busy, style: btnStyle({ opacity: busy ? 0.6 : 1 }) }, busy ? '处理中…' : '登录'),
        h('div', { style: { textAlign: 'center', marginTop: 12, fontSize: 12 } },
          h('span', { style: { color: T.text3 } }, '没有账号？'),
          linkBtn('注册', () => { setView('register'); reset(''); }),
        ),
      );
    }

    function readDonnieUser() {
      try {
        return localStorage.getItem('donnie.loggedIn') === '1'
          ? {
            name: localStorage.getItem('donnie.account') || 'imatrix 用户',
            avatar: localStorage.getItem('donnie.avatar') || '',
            plan: localStorage.getItem('donnie.plan') || '—',
            money: localStorage.getItem('donnie.money'),
            cost24h: localStorage.getItem('donnie.cost24h'),
            quotaUsed: localStorage.getItem('donnie.quotaUsed'),
            quotaTotal: localStorage.getItem('donnie.quotaTotal'),
            keyMissing: localStorage.getItem('donnie.keyMissing'),
          } : null;
      } catch { return null; }
    }

    // Donnie v0.8: 登录墙。未登录 = 全屏锁定（不透明遮罩、无关闭途径），登录成功
    // 才放行——配置与模型调用均不可达（宿主凭据已销毁，双保险）。已登录后手动唤起
    // 的弹窗保留原有交互（✕ / Esc 可关、误触保护）。
    function AuthOverlay() {
      const isLoggedOut = () => { try { return localStorage.getItem('donnie.loggedIn') !== '1'; } catch { return true; } };
      const [page, setPage] = React.useState(() => (isLoggedOut() ? 'login' : null));
      const [locked, setLocked] = React.useState(() => isLoggedOut());
      React.useEffect(() => {
        const onOpen = () => setPage('login');
        const onSession = () => setPage(null);
        const onAuth = () => {
          const out = isLoggedOut();
          setLocked(out);
          setPage(out ? 'login' : null); // 未登录→登录墙；登录成功→关闭一切弹层
        };
        const onKey = (e) => { if (!locked && e.key === 'Escape') setPage(null); };
        window.addEventListener('donnie:open-auth', onOpen);
        window.addEventListener('donnie:key-received', onSession);
        window.addEventListener('donnie:auth-changed', onAuth);
        window.addEventListener('storage', onAuth);
        window.addEventListener('keydown', onKey);
        return () => { window.removeEventListener('donnie:open-auth', onOpen); window.removeEventListener('donnie:key-received', onSession); window.removeEventListener('donnie:auth-changed', onAuth); window.removeEventListener('storage', onAuth); window.removeEventListener('keydown', onKey); };
      }, [locked]);
      if (!page) return null;
      return h('div', {
        style: {
          position: 'fixed', inset: 0, zIndex: 200,
          background: locked ? 'rgba(30,22,16,0.97)' : 'rgba(30,22,16,0.55)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: '-apple-system, system-ui, sans-serif',
        },
        // 误触保护：点击遮罩不关闭（仅 ✕ 按钮或 Esc）；登录墙态（locked）无任何关闭途径
      },
        h('div', {
          style: {
            width: 'min(360px, 92vw)', background: T.layer1, borderRadius: 14, padding: 20,
            boxShadow: '0 24px 64px rgba(0,0,0,0.35)', color: T.text, position: 'relative',
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 } },
            h(DonutMark, { size: 22 }),
            h('span', { style: { fontWeight: 700, fontSize: 15 } }, page === 'register' ? '注册 Donnie' : '登录 Donnie'),
            !locked && h('button', {
              onClick: () => setPage(null),
              style: { marginLeft: 'auto', border: 'none', background: 'none', fontSize: 16, cursor: 'pointer', color: T.text3, lineHeight: 1 },
            }, '✕'),
          ),
          h('div', { style: { fontSize: 12, color: T.text3, marginBottom: 14 } },
            page === 'register' ? '注册成功后自动登录，全程无需跳转。'
              : locked ? '登录 Donnie 账号后才能使用。Key 随登录写入、随退出销毁。'
                : '账户信息由 imatrix 提供，登录后自动返回。'),
          h(AuthView, { view: page, setView: setPage, onAuthed: () => setPage(null) }),
        ),
      );
    }

    // Donnie v0.7: 登录后的账户信息卡（侧边栏底部常驻）：头像 + 昵称 + AI Matrix
    // + 套餐 / 积分余额。全部数据来自 imatrix 官方 API 实时回写，无占位符。
    // v0.9: 适配原生 sidebar 收缩态（56px rail）——原生 slot 协议
    // renderSlot("sidebar.footer.action", { wide }) 在 rail 态传 wide=false：
    // 紧凑态 = 36px 锚点（对齐原生 rail 图标钮规格）内 24px 头像 + 右下 8px
    // 用量色点（复用 usageLevel(已用%) 五档配色；quotaTotal 缺失/-1 → 中性灰点）。
    // 点击紧凑态 = openPlatform()（SSO 进平台）：renderSlot 仅传 { wide }，
    // 无法感知原生「展开 sidebar」事件，展开语义不可达，故与「充值」同语义进平台。
    // hover 250ms 浮出余额气泡（AccountBubble）：内容复用现有 user 状态与
    // fmtMoney/fmtM/hours 格式化（零新数据源），必须经 react-dom createPortal
    // 挂 document.body——AppFrame .sidebarCol{overflow:hidden} 会裁切 rail 内
    // 绝对定位气泡，portal 是唯一不被裁切的通路（03 号设计 §8.4-1）。
    // wide !== false（含 undefined）走全宽分支，渲染与 v0.8 像素级一致。
    const ACCT_BUBBLE_WIDTH = 236; // 气泡固定宽（px），定位/翻转计算依赖

    // rail 紧凑态 hover 余额气泡（仅 compact 分支渲染）。必须定义在
    // FooterAccountCard 之外：组件类型须跨渲染稳定，否则每次渲染重挂载、
    // useLayoutEffect 反复 setPos 引发死循环。首帧隐藏并离屏定位，挂载后
    // 实测气泡尺寸再定最终位置（贴右缘翻转到左侧，垂直方向夹取防裁切）。
    function AccountBubble(props) {
      const [pos, setPos] = React.useState(null);
      const ref = React.useRef(null);
      React.useLayoutEffect(() => {
        const el = ref.current;
        const anchor = props.anchorRef && props.anchorRef.current;
        if (!el || !anchor) return;
        const r = anchor.getBoundingClientRect();
        const b = el.getBoundingClientRect();
        const W = window.innerWidth, H = window.innerHeight;
        let left = r.right + 8; // 默认：锚点右侧 8px，垂直居中对齐
        if (left + b.width > W - 8) left = r.left - 8 - b.width; // 贴右缘 → 翻到左侧
        if (left < 8) left = Math.max(8, Math.min(W - 8 - b.width, r.left)); // 两侧都放不下 → 贴屏缘
        let top = r.top + r.height / 2 - b.height / 2;
        top = Math.max(8, Math.min(H - b.height - 8, top)); // 垂直夹取：贴底/贴顶不裁切
        setPos({ left: Math.round(left), top: Math.round(top) });
      }, []);
      const style = Object.assign({
        position: 'fixed', zIndex: 300, width: ACCT_BUBBLE_WIDTH, boxSizing: 'border-box',
        background: T.layer1, border: '1px solid ' + T.border, borderRadius: 12,
        padding: 14, color: T.text, boxShadow: '0 12px 40px rgba(0,0,0,0.22)',
        fontFamily: 'inherit',
      }, pos || { left: -9999, top: -9999, visibility: 'hidden' });
      // portal 挂 document.body：卸载时 React 自动移除 portal 内 DOM 节点，无需手动清理
      return ReactDOM.createPortal(
        h('div', {
          ref, className: 'donnie-acct-bubble', style,
          onMouseEnter: props.onEnter, onMouseLeave: props.onLeave,
        }, props.children),
        document.body,
      );
    }

    function FooterAccountCard(props) {
      // 原生 rail 态传 wide=false；undefined/true 均按全宽渲染（回归红线）
      const wide = !(props && props.wide === false);
      const [user, setUser] = React.useState(readDonnieUser);
      const [avatarFailed, setAvatarFailed] = React.useState(false);
      const [bubbleOpen, setBubbleOpen] = React.useState(false);
      const anchorRef = React.useRef(null);
      const openTimer = React.useRef(null);
      const closeTimer = React.useRef(null);
      React.useEffect(() => {
        const sync = () => setUser(readDonnieUser());
        window.addEventListener('donnie:auth-changed', sync);
        window.addEventListener('storage', sync);
        return () => { window.removeEventListener('donnie:auth-changed', sync); window.removeEventListener('storage', sync); };
      }, []);
      // 头像 URL 换人或重试后恢复 <img> 展示
      React.useEffect(() => { setAvatarFailed(false); }, [user && user.avatar]);
      // 卸载清理：悬停定时器（气泡节点由 React portal 卸载自动移除）
      React.useEffect(() => () => { clearTimeout(openTimer.current); clearTimeout(closeTimer.current); }, []);
      if (!user) return null;
      const row = { display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '3px 0' };
      const key = { color: T.text3 };
      const val = { color: T.text, fontWeight: 700 };
      const fmtMoney = (v) => {
        const n = Number(v);
        if (!isFinite(n)) return '—';
        return '¥ ' + n.toFixed(4).replace(/\.?0+$/, '');
      };
      // 百万（M）单位：77448→0.077M，20000000→20M
      const fmtM = (v) => {
        const n = Number(v);
        if (!isFinite(n)) return '—';
        const m = n / 1e6;
        const s = m >= 100 ? String(Math.round(m)) : m >= 1 ? m.toFixed(1) : m.toFixed(3);
        // 只剥小数部分的尾零（整数分支如 1000 绝不能剥，否则 1000M→1M 十倍缩水）
        return (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s) + 'M';
      };
      const money = user.money != null ? Number(user.money) : null;
      const cost = user.cost24h != null ? Number(user.cost24h) : null;
      // 预计可用时长：官方算法 balance ÷ 24h消耗 × 24，>999 小时封顶
      let hours = '—';
      if (money != null && cost != null) {
        if (cost > 0) {
          const h = money / cost * 24;
          hours = h > 999 ? '> 999 小时' : Math.round(h) + ' 小时';
        } else if (money > 0) hours = '> 999 小时';
      }
      // SSO 免登录进平台（官方 /sso?token=JWT 落地自动写 cookie 进 dashboard）
      const openPlatform = () => {
        try {
          const t = localStorage.getItem(LS_TOKEN);
          window.open(t ? 'https://ai.imatrix.cc/sso?token=' + encodeURIComponent(t) : 'https://ai.imatrix.cc/app/dashboard', '_blank');
        } catch { /* ignore */ }
      };
      // 额度已用百分比（全宽进度条与紧凑色点共用）：quotaTotal>0 且有 used 才可算；
      // quotaTotal=-1（不限）或缺失 → null（紧凑态显示中性灰点，全宽态不显示进度条）
      const quotaPct = user.quotaTotal != null && Number(user.quotaTotal) > 0 && user.quotaUsed != null
        ? Math.min(100, Math.max(0, Number(user.quotaUsed) / Number(user.quotaTotal) * 100))
        : null;
      // 套餐额度进度条（全宽卡与 hover 气泡共用）：USAGE_STEPS 分档渐变；
      // >0 但过小时给 2% 视觉下限，保证刚开用时也看得到颜色
      const quotaBarEl = (pct) => {
        const lv = usageLevel(pct);
        return h('div', { style: { height: 4, borderRadius: 2, background: T.hover, overflow: 'hidden', marginTop: 4 } },
          h('div', {
            style: {
              height: '100%', borderRadius: 2,
              background: 'linear-gradient(90deg, ' + lv.c1 + ', ' + lv.c2 + ')',
              width: pct > 0 ? Math.max(2, pct) + '%' : '0%',
              transition: 'width .4s ease, background .4s ease',
            },
          }));
      };

      // ── rail 紧凑态（wide === false）─────────────────────────────────────────
      if (!wide) {
        const dotLv = quotaPct != null ? usageLevel(quotaPct) : null;
        const dotColor = dotLv ? dotLv.c1 : T.border; // 无额度数据/不限量 → 中性灰点
        // 悬停调度：进入 250ms 后浮出（设计 §三）；移入气泡不收、移出延迟收起
        const scheduleOpen = () => {
          clearTimeout(closeTimer.current);
          if (!CAN_PORTAL) return;
          clearTimeout(openTimer.current);
          openTimer.current = setTimeout(() => setBubbleOpen(true), 250);
        };
        const scheduleClose = () => {
          clearTimeout(openTimer.current);
          clearTimeout(closeTimer.current);
          closeTimer.current = setTimeout(() => setBubbleOpen(false), 180);
        };
        const bubbleEnter = () => clearTimeout(closeTimer.current);
        // 头像 24px：img 失败/缺失降级首字母圆（复用全宽卡同款降级逻辑）
        const avatarEl = user.avatar && !avatarFailed
          ? h('img', { src: user.avatar, alt: user.name, onError: () => setAvatarFailed(true), style: { width: 24, height: 24, borderRadius: '50%', objectFit: 'cover', display: 'block' } })
          : h('span', { style: {
            width: 24, height: 24, borderRadius: '50%', background: T.hover, color: T.text3,
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700,
          } }, user.name.slice(0, 1).toUpperCase());
        return h('button', {
          id: 'donnie-rail-account',
          ref: anchorRef,
          onClick: openPlatform,
          onMouseEnter: scheduleOpen,
          onMouseLeave: scheduleClose,
          'aria-label': 'Donnie 账户',
          style: {
            position: 'relative', width: 36, height: 36, flexShrink: 0,
            border: 'none', background: 'none', padding: 0, margin: 0, cursor: 'pointer',
            borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: 'inherit',
          },
        },
          avatarEl,
          // 8px 用量色点：USAGE_STEPS 五档配色（与展开态进度条同源）；2px 底色环保证暗色主题可读
          h('span', {
            'aria-hidden': true,
            style: {
              position: 'absolute', right: 3, bottom: 3, width: 8, height: 8, borderRadius: '50%',
              background: dotColor, boxShadow: '0 0 0 2px var(--dsw-alias-bg-layer-1)',
            },
          }),
          bubbleOpen && CAN_PORTAL
            ? h(AccountBubble, { anchorRef, onEnter: bubbleEnter, onLeave: scheduleClose },
                // 内容与全宽卡同源：余额 / 近24h消耗 / 预计可用 / 套餐 / 额度进度条 + 入口
                h('div', { style: { fontWeight: 700, fontSize: 13, marginBottom: 8, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } },
                  money != null ? fmtMoney(money) : '—'),
                h('div', { style: Object.assign({}, row, { padding: '2px 0' }) },
                  h('span', { style: key }, '近24小时消耗'),
                  h('span', { style: val }, cost != null ? fmtMoney(cost) : '—')),
                h('div', { style: Object.assign({}, row, { padding: '2px 0' }) },
                  h('span', { style: key }, '预计可用'),
                  h('span', { style: val }, hours)),
                h('div', { style: Object.assign({}, row, { padding: '2px 0' }) },
                  h('span', { style: key }, '套餐'),
                  h('span', { style: val }, user.plan)),
                quotaPct != null
                  ? h('div', { style: { marginTop: 6 } },
                      h('div', { style: Object.assign({}, row, { padding: '2px 0' }) },
                        h('span', { style: key }, '额度已用'),
                        h('span', {
                          style: Object.assign({}, val,
                            quotaPct >= 90 ? { color: '#ff3b30' } : null),
                        }, fmtM(user.quotaUsed) + ' / ' + fmtM(user.quotaTotal))),
                      quotaBarEl(quotaPct))
                  : user.quotaTotal != null && Number(user.quotaTotal) === -1
                    ? h('div', { style: Object.assign({}, row, { padding: '2px 0' }) },
                        h('span', { style: key }, '额度'), h('span', { style: val }, '不限'))
                    : null,
                // Key 缺失警告与全宽卡同文案（紧凑气泡空间有限，省略操作指引后半句）
                user.keyMissing === '1'
                  ? h('div', { style: { fontSize: 10, color: T.err, marginTop: 6, lineHeight: 1.5 } },
                      '模型 Key 未获取：请确认平台已有可用套餐')
                  : null,
                h('div', { style: { marginTop: 10, paddingTop: 8, borderTop: '1px dashed ' + T.borderSoft, display: 'flex', justifyContent: 'space-between', gap: 12 } },
                  h('button', {
                    onClick: openPlatform, title: '免登录进入 imatrix 平台充值',
                    style: { border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 12, color: T.link, fontWeight: 700, fontFamily: 'inherit' },
                  }, '充值'),
                  h('button', {
                    onClick: openPlatform,
                    style: { border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 12, color: T.link, fontWeight: 600, fontFamily: 'inherit' },
                  }, '进入平台 ↗'),
                ),
              )
            : null,
        );
      }

      // ── 全宽态（wide !== false，含 undefined）：与 v0.8 像素级一致 ─────────────
      return h('div', {
        style: {
          width: '100%', background: T.layer2, border: '1px solid ' + T.borderSoft, borderRadius: 10,
          padding: '9px 10px', fontFamily: 'inherit', color: T.text,
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 7 } },
          user.avatar && !avatarFailed
            ? h('img', { src: user.avatar, alt: user.name, onError: () => setAvatarFailed(true), style: { width: 22, height: 22, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 } })
            : h('span', { style: {
              width: 22, height: 22, borderRadius: '50%', background: T.hover, color: T.text3, flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700,
            } }, user.name.slice(0, 1).toUpperCase()),
          h('div', { style: { minWidth: 0 } },
            h('div', { style: { fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, user.name),
            h('div', { style: { fontSize: 10, color: T.text3 } }, 'AI Matrix'),
          ),
        ),
        h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: '1px dashed ' + T.borderSoft } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
            h('span', { style: { fontSize: 16, fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } },
              money != null ? fmtMoney(money) : '—'),
            h('button', {
              onClick: openPlatform, title: '免登录进入 imatrix 平台充值',
              style: { flexShrink: 0, border: 'none', background: T.btnFill, color: T.btnText, fontSize: 11, fontWeight: 700, borderRadius: 7, padding: '4px 12px', cursor: 'pointer', fontFamily: 'inherit' },
            }, '充值'),
          ),
          h('div', { style: Object.assign({}, row, { marginTop: 5 }) },
            h('span', { style: key }, '近24小时消耗'),
            h('span', { style: val }, cost != null ? fmtMoney(cost) : '—')),
          h('div', { style: row },
            h('span', { style: key }, '预计可用'),
            h('span', { style: val }, hours)),
        ),
        h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: '1px dashed ' + T.borderSoft } },
          h('div', { style: row }, h('span', { style: key }, '套餐'), h('span', { style: val }, user.plan)),
          // Key 缺失警告：无套餐新用户拿不到模型 Key 时，明示原因而不是让用户对着「已配置」发呆
          user.keyMissing === '1'
            ? h('div', { style: { fontSize: 10, color: T.err, marginTop: 4, lineHeight: 1.5 } },
                '模型 Key 未获取：请确认平台已有可用套餐，或退出后重新登录')
            : null,
          // 套餐额度进度条：used / quota_total（-1 视为不限，不显示进度条）；大数用 M（百万）单位
          // 颜色按用量分档（红绿灯），与紧凑态色点同源
          quotaPct != null
            ? h('div', { style: { marginTop: 5 } },
                h('div', { style: row },
                  h('span', { style: key }, '额度已用'),
                  h('span', {
                    style: Object.assign({}, val,
                      quotaPct >= 90 ? { color: '#ff3b30', fontWeight: 700 } : null),
                  }, fmtM(user.quotaUsed) + ' / ' + fmtM(user.quotaTotal))),
                quotaBarEl(quotaPct))
            : user.quotaTotal != null && Number(user.quotaTotal) === -1
              ? h('div', { style: Object.assign({}, row, { marginTop: 5 }) }, h('span', { style: key }, '额度'), h('span', { style: val }, '不限'))
              : null,
          h('button', {
            onClick: openPlatform,
            style: { marginTop: 6, border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 11, color: T.link, fontWeight: 600, fontFamily: 'inherit' },
          }, '进入平台 ↗'),
        ),
      );
    }

    // Donnie v0.10: 收缩 rail 置顶会话彩色图标列（03 号设计 §十一 v3）。
    // 渲染点：sidebar.footer.action list 插槽第二实体（id 'donnie-pinned-rail'，
    // 注册顺序在账户卡之前 → rail 内渲染在其上方）；仅 props.wide===false 渲染，
    // 展开态渲染 null（零回归红线），置顶 0 个渲染 null。
    // 数据（零新存储，全部来自宿主 store 快照，§11.1 已查证）：
    //   - workspaces.list.getSnapshot().pinnedSessionIds：string[]，数组序=置顶顺序=颜色序
    //   - sessions.list.getSnapshot().byId[id]：{ id, title, blank, retainedBy, workspaceId… }
    //     标题取 title.trim()（blank 空会话跳过）；retainedBy.mainView > 0 判当前会话
    //   - 订阅：workspaces.list.subscribe + sessions.list.subscribe 双订阅（原生先例
    //     ui-workspace L1605），置顶改/标题改/当前会话变都即时刷新，卸载退订
    // 7 色：固定 Apple 系统色按 pin 位置分配（§11.3；主题内无 7 个语义色变量，
    //   沿用 USAGE_STEPS 同色系先例）。色盲友好冗余编码：位置序 + 首字 monogram +
    //   hover 气泡（标题+工作区名）三通道；黄/青底用深字保证对比度。
    // 交互：点击 = uiWorkspace.openSession 直接切换不展开；当前会话 2px brand 高亮环
    //   + aria-current；>7 截断显示中性「⋯」钮（点击 layout.toggleSidebar 展开）。
    // 防御性：HOST_SVC 句柄在 apply(ctx) 时赋值，服务/store 缺失或形状不符时
    //   渲染 null，绝不炸宿主（探查快照未含 store 管线代码，形状以设计 §11.1 为准）。
    const RAIL_COLORS = [
      '#0a84ff', // 1 蓝 · 与 USAGE_STEPS 蓝同源
      '#34c759', // 2 绿 · 与 USAGE_STEPS 绿同源
      '#64d2ff', // 3 青 · Apple systemTeal（新增）
      '#ffcc00', // 4 黄 · 与 USAGE_STEPS 黄同源
      '#bf5af2', // 5 紫 · Apple systemPurple（新增）
      '#ff9500', // 6 橙 · 与 USAGE_STEPS 橙同源
      '#ff3b30', // 7 红 · 与 USAGE_STEPS 红同源
    ];
    // monogram 对比度分支：黄/青底亮度高，用深字；其余底用白字
    const MONO_DARK_BG = { '#ffcc00': true, '#64d2ff': true };
    const MONO_DARK_TEXT = '#3A2A1E';
    const RAIL_MAX_PINNED = 7; // >7 截断：只显示前 7 个（数组序），尾部「⋯」展开找回

    // v0.10: 宿主服务句柄（apply(ctx) 时赋值）。组件不直接持有 ctx——slots.register
    // 只传组件，服务经此中转；读取全部套防御式检查。v0.11: 增加 ctx 字段供懒重试。
    const HOST_SVC = { uiWorkspace: null, layout: null, ctx: null };

    function RailPinnedSessions(props) {
      const wide = !(props && props.wide === false);
      const [items, setItems] = React.useState([]);    // [{ id, title, wsName, current }]
      const [overflow, setOverflow] = React.useState(false);
      const [bubble, setBubble] = React.useState(null); // { title, wsName, current }
      const anchorRef = React.useRef(null);
      const openTimer = React.useRef(null);
      const closeTimer = React.useRef(null);
      const disposed = React.useRef(false);
      // 双 store 订阅 + 快照同步（仅 rail 态订阅；展开态零开销）
      React.useEffect(() => {
        if (wide) return undefined;
        disposed.current = false;
        // v0.11: 服务句柄懒重试——插件 apply 可能早于 uiWorkspace 服务就绪（cordis
        // 时序无法保证），一次性赋值会永久 null。缓存句柄缺失时现场 ctx.get 重试，
        // 首次成功后补齐缓存（含 layout）并补挂订阅。
        let svc = HOST_SVC.uiWorkspace;
        const resolveSvc = () => {
          if (svc) return svc;
          const ctxRef = HOST_SVC.ctx;
          if (!ctxRef) return null;
          try {
            svc = ctxRef.get('uiWorkspace') || null;
            if (svc) {
              HOST_SVC.uiWorkspace = svc;
              if (!HOST_SVC.layout) {
                try { HOST_SVC.layout = ctxRef.get('layout') || null; } catch { /* ignore */ }
              }
            }
          } catch { /* 服务未就绪：保持 null，等下次订阅推送 */ }
          return svc;
        };
        const sync = () => {
          if (disposed.current) return;
          if (!svc) svc = resolveSvc();
          if (!svc) return;
          try {
            const ws = svc.workspaces && svc.workspaces.list && typeof svc.workspaces.list.getSnapshot === 'function'
              ? svc.workspaces.list.getSnapshot() : null;
            const ss = svc.sessions && svc.sessions.list && typeof svc.sessions.list.getSnapshot === 'function'
              ? svc.sessions.list.getSnapshot() : null;
            const pinned = ws && Array.isArray(ws.pinnedSessionIds) ? ws.pinnedSessionIds : [];
            const byId = ss && ss.byId ? ss.byId : {};
            const wsItems = ws && Array.isArray(ws.items) ? ws.items : [];
            const list = [];
            for (const sid of pinned.slice(0, RAIL_MAX_PINNED)) {
              const ses = byId[sid];
              if (!ses) continue; // 快照滞后：会话尚不存在则跳过，等下次订阅推送
              // v0.11: 展示标题字段是 displayTitle（native L5865 displayTitle ?? sessionId，
              // title 不保证存在）；均缺省/trim 后空 → 纯色点降级
              const rawTitle = ses.displayTitle != null ? ses.displayTitle : ses.title;
              const title = rawTitle != null ? String(rawTitle).trim() : '';
              if (ses.blank && !title) continue; // blank 空会话标题为空，跳过显示（§11.1）
              // v0.11: items 元素的键是 workspaceId（native L1406），v0.10 误用 x.id
              const wsItem = ses.workspaceId != null ? wsItems.find((x) => x && x.workspaceId === ses.workspaceId) : null;
              list.push({
                id: sid,
                title,
                wsName: wsItem && wsItem.name ? String(wsItem.name) : '',
                current: !!(ses.retainedBy && ses.retainedBy.mainView > 0),
              });
            }
            setItems(list);
            setOverflow(pinned.length > RAIL_MAX_PINNED);
          } catch { /* store 未就绪/形状变更：保持现状，等下次订阅推送 */ }
        };
        // subscribe 返回退订函数（原生先例 ui-workspace L1605）；返回非函数时放弃退订（降级）
        let u1 = null, u2 = null;
        const attach = () => {
          if (!svc) return; // 服务句柄未就绪：无订阅可挂（懒重试成功后会再次调用）
          try {
            if (!u1 && svc.workspaces && svc.workspaces.list && typeof svc.workspaces.list.subscribe === 'function') {
              u1 = svc.workspaces.list.subscribe(sync);
            }
          } catch { /* 快照降级 */ }
          try {
            if (!u2 && svc.sessions && svc.sessions.list && typeof svc.sessions.list.subscribe === 'function') {
              u2 = svc.sessions.list.subscribe(sync);
            }
          } catch { /* 快照降级 */ }
        };
        if (!svc) svc = resolveSvc();
        sync();
        attach();
        // v0.11: 服务仍未就绪 → 500ms 轮询重试直至拿到句柄（拿到后 sync+attach 接管，
        // 后续刷新走订阅链路）；组件卸载即停。
        let retryTimer = null;
        if (!svc) {
          const retry = () => {
            if (disposed.current) return;
            svc = resolveSvc();
            if (svc) { sync(); attach(); }
            else retryTimer = setTimeout(retry, 500);
          };
          retryTimer = setTimeout(retry, 500);
        }
        return () => {
          disposed.current = true;
          if (retryTimer) clearTimeout(retryTimer);
          clearTimeout(openTimer.current);
          clearTimeout(closeTimer.current);
          try { if (typeof u1 === 'function') u1(); } catch { /* ignore */ }
          try { if (typeof u2 === 'function') u2(); } catch { /* ignore */ }
        };
      }, [wide]);
      // 展开态零痕迹 / 置顶 0 个渲染 null（§11.4）
      if (wide || !items.length) return null;
      // 悬停调度：与 T1 账户卡同参数——250ms 延迟浮出、移入气泡不收、移出 180ms 延迟收
      const scheduleOpen = (it, btn) => {
        if (!CAN_PORTAL) return;
        clearTimeout(closeTimer.current);
        clearTimeout(openTimer.current);
        anchorRef.current = btn;
        openTimer.current = setTimeout(() => setBubble({ title: it.title, wsName: it.wsName, current: it.current }), 250);
      };
      const scheduleClose = () => {
        clearTimeout(openTimer.current);
        clearTimeout(closeTimer.current);
        closeTimer.current = setTimeout(() => setBubble(null), 180);
      };
      const bubbleEnter = () => clearTimeout(closeTimer.current);
      // 点击 = 直接切换会话，不展开侧边栏（rail 常驻的意义就是少一步，§11.4）
      const openSession = (id) => {
        try {
          // v0.11: 懒重试——缓存句柄缺失时现场 ctx.get（不回写缓存，失败静默忽略）
          const svc = HOST_SVC.uiWorkspace || (HOST_SVC.ctx ? HOST_SVC.ctx.get('uiWorkspace') : null);
          if (svc && typeof svc.openSession === 'function') svc.openSession(id);
        } catch { /* ignore */ }
      };
      // 「⋯」钮：展开侧边栏让用户在完整列表操作（layout 服务由 apply(ctx) 注入）
      const expandSidebar = () => {
        try {
          // v0.11: 懒重试同 openSession
          const lay = HOST_SVC.layout || (HOST_SVC.ctx ? HOST_SVC.ctx.get('layout') : null);
          if (lay && typeof lay.toggleSidebar === 'function') lay.toggleSidebar();
        } catch { /* ignore */ }
      };
      const iconBtn = (it, i) => {
        const bg = RAIL_COLORS[i % RAIL_COLORS.length];
        const mono = it.title ? it.title.slice(0, 1).toUpperCase() : '';
        return h('button', {
          key: it.id,
          'aria-label': it.title || '置顶会话',
          'aria-current': it.current ? 'true' : undefined,
          onClick: () => openSession(it.id),
          onMouseEnter: (e) => scheduleOpen(it, e.currentTarget),
          onMouseLeave: scheduleClose,
          style: {
            width: 24, height: 24, flexShrink: 0, border: 'none', background: 'none',
            padding: 0, margin: 0, cursor: 'pointer', borderRadius: 6, fontFamily: 'inherit',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          },
        },
          // 18px 色块 + 首字 monogram（标题为空降级纯色点）；当前会话 2px brand 高亮环
          h('span', {
            style: {
              width: 18, height: 18, borderRadius: 5, background: bg,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 10, fontWeight: 700, lineHeight: 1, overflow: 'hidden', userSelect: 'none',
              color: MONO_DARK_BG[bg] ? MONO_DARK_TEXT : '#FFFFFF',
              boxShadow: it.current ? '0 0 0 2px ' + T.brand : 'none',
            },
          }, mono || null),
        );
      };
      return h('div', {
        style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%', padding: '2px 0' },
      },
        items.map((it, i) => iconBtn(it, i)),
        overflow ? h('button', {
          key: 'donnie-rail-more',
          'aria-label': '更多置顶会话',
          title: '更多置顶会话（展开侧边栏查看完整列表）',
          onClick: expandSidebar,
          style: {
            width: 24, height: 24, flexShrink: 0, border: 'none', background: 'none',
            padding: 0, margin: 0, cursor: 'pointer', borderRadius: 6, fontFamily: 'inherit',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 12, fontWeight: 700, color: T.text2, lineHeight: 1,
          },
        }, '⋯') : null,
        // hover 气泡：复用 T1 账户卡的 AccountBubble（portal 挂 body、250ms、贴边翻转）
        bubble && CAN_PORTAL
          ? h(AccountBubble, { anchorRef, onEnter: bubbleEnter, onLeave: scheduleClose },
              h('div', { style: { fontWeight: 700, fontSize: 12, lineHeight: 1.4, color: T.text, wordBreak: 'break-word', whiteSpace: 'pre-wrap' } },
                bubble.title || '（无标题会话）'),
              bubble.wsName ? h('div', { style: { fontSize: 11, color: T.text3, marginTop: 2 } }, bubble.wsName) : null,
              bubble.current ? h('div', { style: { fontSize: 11, color: T.brand, fontWeight: 700, marginTop: 2 } }, '当前') : null,
            )
          : null,
      );
    }

    // Donnie v0.12: Ctrl+B 一次性引导气泡。
    // 展示逻辑：mountCtrlBHint（apply 时调用）→ LS 'donnie.hint.ctrlb' 缺省才继续 →
    //   延迟 2s 等 UI 稳定 → 双检 LS（等待期可能已被写）→ createRoot 挂独立 root 节点。
    // 组件挂载即写 LS '1'（safeSet 兜底，隐私模式降级不持久化也不影响本次展示）。
    // 定位：优先探测原生切换按钮 .z2y6OW_toggle（CSS 审计确认 position:fixed left:12px
    //   在标题栏内）取 rect，气泡置于其正下方；探测不到降级 left:12 top:44
    //   （标题栏高约 40px）。z-index 150 < AuthOverlay 200。
    const HINT_LS_KEY = 'donnie.hint.ctrlb';

    function CtrlBHint(props) {
      const [fading, setFading] = React.useState(false);
      const timersRef = React.useRef([]);
      React.useEffect(() => {
        // 一次性落盘：展示即写（app 在 8s 内被杀也不会重复出现）
        safeSet(HINT_LS_KEY, '1');
        const prefersReduced = typeof window.matchMedia === 'function'
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        // 8s 自动淡出；reduced-motion 直接消失（无动画）
        const t1 = setTimeout(() => {
          if (prefersReduced) { props.onClose(); return; }
          setFading(true);
          const t2 = setTimeout(() => props.onClose(), 300); // 与淡出动画时长一致
          timersRef.current.push(t2);
        }, 8000);
        timersRef.current.push(t1);
        return () => { timersRef.current.forEach(clearTimeout); timersRef.current = []; };
      }, []);
      const close = () => props.onClose(); // onClose = unmount + 移除宿主节点（finish）
      return h('div', {
        id: 'donnie-ctrlb-hint',
        role: 'status',
        onClick: close, // 点气泡任意处关闭（✕ 单独 stopPropagation 无实际差别，保持语义清晰）
        style: {
          position: 'fixed', left: props.pos ? props.pos.left : 12, top: props.pos ? props.pos.top : 44,
          zIndex: 150, maxWidth: 280, boxSizing: 'border-box',
          background: T.layer1, border: '1px solid ' + T.border, borderRadius: 10,
          padding: '10px 12px', color: T.text, fontFamily: 'inherit',
          boxShadow: '0 8px 28px rgba(0,0,0,0.22)', cursor: 'pointer', userSelect: 'none',
          display: 'flex', alignItems: 'flex-start', gap: 8,
          opacity: fading ? 0 : 1, transition: fading ? 'opacity .3s ease' : 'none',
        },
      },
        // 上缘小箭头指向切换按钮（左 12px 对位；旋转 45° 的方角形成 ▲）
        h('span', {
          'aria-hidden': true,
          style: {
            position: 'absolute', top: -5, left: 14, width: 9, height: 9,
            background: T.layer1, borderLeft: '1px solid ' + T.border, borderTop: '1px solid ' + T.border,
            transform: 'rotate(45deg)',
          },
        }),
        h('span', { style: { fontSize: 12, lineHeight: 1.5 } }, '提示：Ctrl+B 可随时收起 / 展开左侧栏'),
        h('button', {
          onClick: (e) => { e.stopPropagation(); close(); },
          'aria-label': '关闭提示',
          style: { flexShrink: 0, border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: T.text3, fontSize: 13, lineHeight: 1, fontFamily: 'inherit' },
        }, '✕'),
      );
    }

    // v0.13: 统一根挂载助手——双链归一。按优先级取根 API：
    //   a) react-dom/client 子入口的 createRoot（React 18 正统；子入口可能未注册，勿假设必成）
    //   b) 主入口 legacy render（React 18 仍导出，console 有提示但不影响功能），
    //      unmount 对应 unmountComponentAtNode
    // 两者都不可用 → 返回 null，调用方放弃展示。分支收敛在此，不散落。
    function mountReactRoot(host, element) {
      if (ReactDOMClient && typeof ReactDOMClient.createRoot === 'function') {
        const root = ReactDOMClient.createRoot(host);
        root.render(element);
        return { unmount: () => root.unmount() };
      }
      if (ReactDOM && typeof ReactDOM.render === 'function') {
        ReactDOM.render(element, host);
        return { unmount: () => { try { ReactDOM.unmountComponentAtNode(host); } catch { /* ignore */ } } };
      }
      return null; // 双链均不可用
    }

    // 独立 React root 挂载引导气泡（不进 slots：shell.overlay 实体性未知，避免影响登录墙）。
    // 全链路降级：react-dom 不可解析 / 根 API 双链均不可用 / body 未就绪 / 已展示过 /
    //   已存在实例 → 完全不展示，绝不影响主流程。
    function mountCtrlBHint() {
      if (typeof document === 'undefined') return;
      if (!CAN_PORTAL) return; // react-dom 解析失败：完全不展示
      // v0.13: 根 API 双链裁决收敛在 mountReactRoot 内——不再在此预判 createRoot
      //（v0.12 的 typeof ReactDOM.createRoot 预判因主入口无该 API 而恒成立，气泡从未挂载）
      let seen = null;
      try { seen = localStorage.getItem(HINT_LS_KEY); } catch { seen = null; }
      if (seen === '1') return; // 一次性：已展示过不再出现
      // 延迟 2s 等 UI 稳定（布局/主题/字体加载）
      setTimeout(() => {
        try { if (localStorage.getItem(HINT_LS_KEY) === '1') return; } catch { /* ignore */ }
        if (typeof document === 'undefined' || !document.body) return;
        if (document.getElementById('donnie-ctrlb-hint-root')) return; // 单实例：已存在
        const host = document.createElement('div');
        host.id = 'donnie-ctrlb-hint-root';
        document.body.appendChild(host);
        let handle = null;
        const finish = () => {
          try { if (handle) handle.unmount(); } catch { /* ignore */ }
          try { if (host.parentNode) host.parentNode.removeChild(host); } catch { /* ignore */ }
          handle = null;
        };
        // 定位：探测原生切换按钮 rect（类名含构建 hash，升级漂移则走降级 12/44）
        let pos = { left: 12, top: 44 };
        try {
          const btn = document.querySelector('.z2y6OW_toggle');
          const r = btn && typeof btn.getBoundingClientRect === 'function' ? btn.getBoundingClientRect() : null;
          if (r && (r.width > 0 || r.height > 0)) {
            pos = { left: Math.max(8, Math.round(r.left)), top: Math.round(r.bottom + 6) };
          }
        } catch { /* 降级固定位置 */ }
        try {
          handle = mountReactRoot(host, h(CtrlBHint, { pos, onClose: finish }));
          if (!handle) {
            // 双链均不可用：清理宿主节点，本次跳过（LS 未写，下次再试）
            try { if (host.parentNode) host.parentNode.removeChild(host); } catch { /* ignore */ }
            return;
          }
        } catch {
          finish(); // 挂载失败：清理宿主节点，本次跳过（LS 可能未写，下次再试）
        }
      }, 2000);
    }

    // Donnie v0.7: imatrix 官方第三方对接 API 直连。登录 → JWT →
    // /api/user/me（资料 + Key 明文）→ /api/user/my-plans（套餐 + 额度）。
    // 平台零改动；密码只经 HTTPS 直达 imatrix，本地不存密码。
    const DONNIE_LS_KEYS = [
      LS_TOKEN, LS_KEY, 'donnie.loggedIn', 'donnie.account',
      'donnie.avatar', 'donnie.plan', 'donnie.balance', 'donnie.userId',
      'donnie.money', 'donnie.cost24h', 'donnie.quotaUsed', 'donnie.quotaTotal',
      'donnie.keyMissing',
    ];

    // localStorage 写入兜底：隐私模式/配额满会抛异常，若不拦截会让登录流程崩溃。
    // 降级语义：不持久化（本次会话内存态仍在，重启后需重新登录），绝不抛出。
    function safeSet(k, v) { try { localStorage.setItem(k, v); } catch { /* 降级为不持久化 */ } }
    function safeRemove(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } }

    function fmtRemaining(v) {
      if (v === -1 || v === '-1') return '不限';
      return String(v);
    }

    // 登录拿到 Key 后推送给宿主写入凭据服务（DONNIE_API_KEY），模型调用即刻可用。
    // 安全策略（v0.8）：Key 生命周期与登录态严格绑定——登录写入、退出销毁、
    // 未登录启动自愈清残。宿主凭据清空后模型调用必然失败（apiKeyEnv 取不到值）。
    async function pushKeyToHost(key) {
      if (!key) return;
      try {
        const base = await resolveProxy();
        if (!base) { console.error('[donnie] setkey skipped: proxy not reachable'); return; }
        await fetch(base + '/setkey', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key }),
          signal: AbortSignal.timeout(8000),
        });
      } catch (err) {
        // best-effort：失败不影响登录态；启动校验与 3 分钟周期会自动重推（自愈）
        console.error('[donnie] setkey failed:', String((err && err.message) || err));
      }
    }

    // 销毁宿主凭据中的 DONNIE_API_KEY（代理端语义：空 key → credentials.unset）。
    // 退出登录 / JWT 失效 / 未登录启动兜底，三条路径都走这里，保证本地零 Key 残留。
    // 失败仅记日志不阻塞——下次启动的 bootstrap 未登录分支会再清一次（自愈）。
    async function clearHostKey() {
      try {
        const base = await resolveProxy();
        if (!base) { console.error('[donnie] clearkey skipped: proxy not reachable'); return; }
        await fetch(base + '/setkey', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: '' }),
          signal: AbortSignal.timeout(8000),
        });
      } catch (err) {
        console.error('[donnie] clearkey failed:', String((err && err.message) || err));
      }
    }

    function clearAuth() {
      DONNIE_LS_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
      void clearHostKey(); // 登出即销毁宿主凭据（Key 与登录态共存亡）
      window.dispatchEvent(new Event('donnie:auth-changed'));
    }

    async function fetchProfile(token) {
      const me = await api('/api/user/me', null, token);
      const u = (me && me.data) || {};
      let key = u.apiKey || '';
      if (!key) {
        // 官方兜底：无生效 Key 时自动创建一把（有写副作用，属预期行为）
        try {
          const qa = await api('/api/api-key/quick-access', {}, token);
          key = (qa && qa.data && qa.data.rawKey) || '';
        } catch { /* 无可用套餐时 Key 留空，不阻塞登录 */ }
      }
      let plan = '';
      let balance = '';
      let quotaSeen = false;
      try {
        const mp = await api('/api/user/my-plans', null, token);
        const p = Array.isArray(mp && mp.data) && mp.data[0];
        if (p) {
          quotaSeen = true;
          plan = p.plan_name || '';
          const q = Array.isArray(p.quotas) && p.quotas.length ? p.quotas[0] : null;
          if (q && q.remaining !== undefined && q.remaining !== null) balance = fmtRemaining(q.remaining);
          // 套餐额度进度条数据：used / quota_total（-1 = 不限）
          if (q && q.quota_total !== undefined && q.quota_total !== null) {
            safeSet('donnie.quotaTotal', String(q.quota_total));
            safeSet('donnie.quotaUsed', String(q.used != null ? q.used : 0));
          }
        }
      } catch { /* 套餐查询失败不阻塞登录 */ }
      if (!quotaSeen) { safeRemove('donnie.quotaTotal'); safeRemove('donnie.quotaUsed'); } // 套餐到期/为空：清残留额度，不显示过期进度条
      // 账户余额（平台内部接口 /api/account，无文档保障；取不到降级显示 —）
      try {
        const acct = await api('/api/account', null, token);
        const a = (acct && acct.data) || {};
        if (a.balance != null) safeSet('donnie.money', String(a.balance));
      } catch { /* 降级：余额显示 — */ }
      // 近24小时消耗（内部接口 /api/usage，区间=昨日~今日，取 totalCost）
      try {
        const fmtDate = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        const end = new Date();
        const start = new Date(end.getTime() - 86400000);
        const usage = await api('/api/usage?startDate=' + fmtDate(start) + '&endDate=' + fmtDate(end), null, token);
        const ug = (usage && usage.data) || {};
        if (ug.totalCost != null) safeSet('donnie.cost24h', String(ug.totalCost));
      } catch { /* 降级：消耗显示 — */ }
      safeSet(LS_TOKEN, token);
      if (key) safeSet(LS_KEY, key);
      safeSet('donnie.loggedIn', '1');
      safeSet('donnie.account', u.nickname || u.email || 'imatrix 用户');
      if (u.avatar) safeSet('donnie.avatar', u.avatar);
      safeSet('donnie.plan', plan || '—');
      safeSet('donnie.balance', balance || '—');
      if (u.id != null) safeSet('donnie.userId', String(u.id));
      // Key 缺失标记：无套餐新用户可能拿不到 Key，账户卡显式提示（模型不可用的原因可视化）
      safeSet('donnie.keyMissing', key ? '0' : '1');
      if (key) void pushKeyToHost(key);
      window.dispatchEvent(new Event('donnie:auth-changed'));
      window.dispatchEvent(new Event('donnie:key-received'));
    }

    // 启动时校验本地 JWT：平台明确判定鉴权失效（HTTP 401 / code 401「认证失败」）
    // 才登出；网络瞬断、代理未起等失败 → 保留登录态与旧数据，交由 3 分钟周期自愈。
    // 仅在 donnie.loggedIn === '1' 时执行，避免宿主登出后幽灵重登录。
    (async function bootstrap() {
      try {
        if (localStorage.getItem('donnie.loggedIn') !== '1') {
          void clearHostKey(); // 未登录启动：自愈清理上次登出可能残留的宿主 Key
          return;
        }
        const t = localStorage.getItem(LS_TOKEN);
        if (!t) { clearAuth(); return; }
        await fetchProfile(t);
      } catch (err) {
        const authDead = err && (err.status === 401 || err.code === 401);
        if (authDead) clearAuth();
        // 非鉴权失败：静默保留登录态，等待下个刷新周期
      }
    })();

    // 定时刷新账户卡数据（余额/消耗/额度），每 3 分钟一次，仅登录态执行。
    // 与启动校验不同：这里失败静默保留旧值，绝不清登录态、绝不显示编造值。
    let refreshing = false;
    setInterval(async () => {
      if (refreshing) return;
      try {
        if (localStorage.getItem('donnie.loggedIn') !== '1') return;
        const t = localStorage.getItem(LS_TOKEN);
        if (!t) return;
        refreshing = true;
        await fetchProfile(t);
      } catch { /* 静默：保留上次数据，等待下个周期 */ }
      finally { refreshing = false; }
    }, 3 * 60 * 1000);

    // 宿主「退出登录」只清 donnie.loggedIn/account，此处联动清空 JWT/Key 并销毁宿主凭据。
    window.addEventListener('donnie:auth-changed', () => {
      try {
        if (localStorage.getItem('donnie.loggedIn') !== '1' && localStorage.getItem(LS_TOKEN)) {
          DONNIE_LS_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
          void clearHostKey();
        }
      } catch { /* ignore */ }
    });

    return {
      // v0.10: 扩 'uiWorkspace'（置顶会话 store）与 'layout'（「⋯」展开 sidebar）服务
      inject: ['slots', 'uiWorkspace', 'layout'],
      apply(ctx) {
        // v0.10: 缓存宿主服务句柄供 RailPinnedSessions 防御性消费（§11.1：ctx.get 是
        // 原生标准用法）。服务缺失/名称变更时置 null → 组件渲染 null，绝不炸宿主。
        // v0.11: 同时缓存 ctx 本体——服务可能晚于插件 apply 就绪（cordis 时序无法
        // 保证），组件内懒重试 ctx.get 补齐句柄。
        try { HOST_SVC.uiWorkspace = ctx.get('uiWorkspace') || null; } catch { HOST_SVC.uiWorkspace = null; }
        try { HOST_SVC.layout = ctx.get('layout') || null; } catch { HOST_SVC.layout = null; }
        HOST_SVC.ctx = ctx || null;
        ctx.slots.inject('conversation.hero.brand.mark', () =>
          ctx.slots.register({ name: 'conversation.hero.brand.mark' }, HeroDonutMark));
        ctx.slots.inject('sidebar.brand.mark', () =>
          ctx.slots.register({ name: 'sidebar.brand.mark' }, DonutMark));
        ctx.slots.inject('sidebar.brand.name', () =>
          ctx.slots.register({ name: 'sidebar.brand.name' }, BrandName));
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: 'donnie-auth-overlay' }, AuthOverlay));
        // v0.10: sidebar.footer.action 是 list 插槽（§8 探查：contract kind:"list"，
        // 允许多实体）。置顶图标列先注册（list 序在前 → rail 内渲染在账户卡上方）。
        ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register({ name: 'sidebar.footer.action', id: 'donnie-pinned-rail' }, RailPinnedSessions));
        ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register({ name: 'sidebar.footer.action', id: 'donnie-account-card' }, FooterAccountCard));
        // v0.12: Ctrl+B 一次性引导气泡（独立 React root，全链路降级，绝不影响主流程）
        try { mountCtrlBHint(); } catch { /* ignore：引导气泡失败不影响插件功能 */ }
      },
    };
  },
});

// cache-probe
