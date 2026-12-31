// Donnie 健壮性单测：从 client.js 源码原文提取逻辑段，验证真实代码行为。
// 用法: node robustness-unit-test.mjs
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
let pass = 0, fail = 0
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS', name) }
  else { fail++; console.log('  FAIL', name, detail ? '— ' + detail : '') }
}

function extract(startMark, endMark) {
  const a = src.indexOf(startMark)
  const b = src.indexOf(endMark, a)
  if (a < 0 || b < 0) throw new Error('extract failed: ' + startMark)
  return src.slice(a, b + endMark.length)
}

// ── 1. 信封逻辑（api() 的裁决段，含 apiError 构造器） ──
console.log('[1] api() 信封裁决')
const apiErrorSrc = extract('function apiError(', 'return e;')
const envelopeSrc = extract('if (data.success === false) {', "if (raw.status >= 400) throw apiError(data.message || ('HTTP ' + raw.status), raw.status);")
// raw.error 分支在信封段之前，单独从源码提取原文行（并静态断言其存在）
const rawErrLine = (src.match(/if \(raw\.error\) throw apiError\(raw\.error[^;]*;/) || [])[0]
check('raw.error 分支存在于源码', !!rawErrLine)
const judge = new Function('data', 'raw', 'apiError', '"use strict";\n' + apiErrorSrc + '\n}\n' + (rawErrLine || '') + '\n' + envelopeSrc + '\nreturn null')
const apiError = (message, status, code) => { const e = new Error(message); if (status !== undefined) e.status = status; if (code !== undefined) e.code = code; return e }
const t = (data, raw) => { try { judge(data, raw, apiError); return { ok: true } } catch (e) { return { ok: false, msg: e.message, status: e.status, code: e.code } } }
let r = t({ code: 0 }, { status: 200 }); check('{code:0} 成功', r.ok)
r = t({ code: 200 }, { status: 200 }); check('{code:200} 成功（登录实测码）', r.ok)
r = t({ code: 1001, message: '用户不存在', success: false }, { status: 400 }); check('1001+success:false 抛平台文案', !r.ok && r.msg === '用户不存在', JSON.stringify(r))
r = t({ code: 401, message: '认证失败', success: false }, { status: 401 }); check('401 抛「认证失败」且携带 status/code（R1 依据）', !r.ok && r.msg === '认证失败' && r.status === 401 && r.code === 401, JSON.stringify(r))
r = t({ code: 500, message: '服务器内部错误', success: false }, { status: 500 }); check('500 业务错误透传 message', !r.ok && r.msg === '服务器内部错误')
r = t({ code: 999 }, { status: 200 }); check('无 success 字段时按 code 裁决', !r.ok && r.msg === 'code 999')
r = t({}, { status: 502, error: 'upstream down' }); check('代理错误 raw.error 优先', !r.ok && r.msg === 'upstream down')

// ── 2. 邮箱校验（EMAIL_OK 原文） ──
console.log('[2] EMAIL_OK 宽松校验')
const emailSrc = extract('const EMAIL_OK = ', ';')
const EMAIL_OK = new Function('"use strict"; const EMAIL_OK = ' + emailSrc.slice('const EMAIL_OK = '.length) + '; return EMAIL_OK')()
const emailCases = [['a@b.co', true], ['user.name+tag@domain.cn', true], ['卢@奇.麟', true], ['abc', false], ['a@b', false], ['a b@c.d', false], ['@b.c', false], ['a@.c', false], ['', false], ['a@b.', false]]
for (const [v, want] of emailCases) check('EMAIL_OK(' + JSON.stringify(v) + ')=' + want, EMAIL_OK.test(v.trim()) === want)

// ── 3. 展示格式化边界（fmtM / fmtMoney / hours / fmtRemaining 原文） ──
console.log('[3] 格式化边界')
const fmtMsrc = extract('const fmtM = (v) => {', "+ 'M';\n      };")
const fmtMoneySrc = extract('const fmtMoney = (v) => {', "return '¥ ' + n.toFixed(4).replace(/\\.?0+$/, '');\n      };")
const hoursSrc = extract('let hours = \'—\';', "else if (money > 0) hours = '> 999 小时';\n      }")
const fmtRemSrc = extract('function fmtRemaining(v) {', 'return String(v);\n    }')
const fmtLib = new Function('"use strict";\n' + fmtMsrc + '\n' + fmtMoneySrc + '\n' + fmtRemSrc + '\nreturn { fmtM, fmtMoney, hoursCalc(money, cost) { let hours = "—"; ' + hoursSrc.replace('let hours = \'—\';', '').trim() + ' return hours }, fmtRemaining }')()
check('fmtM(77448)=0.077M', fmtLib.fmtM(77448) === '0.077M', fmtLib.fmtM(77448))
check('fmtM(20000000)=20M', fmtLib.fmtM(20000000) === '20M', fmtLib.fmtM(20000000))
check('fmtM(1500000)=1.5M', fmtLib.fmtM(1500000) === '1.5M')
check('fmtM(999999999)=1000M（剥零 bug 回归）', fmtLib.fmtM(999999999) === '1000M', fmtLib.fmtM(999999999))
check('fmtM(250000000)=250M', fmtLib.fmtM(250000000) === '250M', fmtLib.fmtM(250000000))
check('fmtM(100000000)=100M', fmtLib.fmtM(100000000) === '100M', fmtLib.fmtM(100000000))
check('fmtM(0)=0M', fmtLib.fmtM(0) === '0M')
check('fmtM(NaN)=—', fmtLib.fmtM(NaN) === '—')
check('fmtMoney(218.2619)=¥ 218.2619', fmtLib.fmtMoney(218.2619) === '¥ 218.2619', fmtLib.fmtMoney(218.2619))
check('fmtMoney(0)=¥ 0', fmtLib.fmtMoney(0) === '¥ 0', fmtLib.fmtMoney(0))
check('fmtMoney(NaN)=—', fmtLib.fmtMoney(NaN) === '—')
check('hours: 余额218/日耗91=57小时', fmtLib.hoursCalc(218.26, 91.24) === '57 小时', fmtLib.hoursCalc(218.26, 91.24))
check('hours: 有余额无消耗=>999', fmtLib.hoursCalc(100, 0) === '> 999 小时')
check('hours: 零余额零消耗=—', fmtLib.hoursCalc(0, 0) === '—')
check('fmtRemaining(-1)=不限', fmtLib.fmtRemaining(-1) === '不限')
check('fmtRemaining("-1")=不限', fmtLib.fmtRemaining('-1') === '不限')
check('fmtRemaining(12500)=12500', fmtLib.fmtRemaining(12500) === '12500')

// ── 4. 额度百分比钳制表达式（原文；v0.9 提为 quotaPct 共享常量，全宽/紧凑共用） ──
console.log('[4] 进度条钳制')
const clampMatch = src.match(/Math\.min\(100, Math\.max\(0, Number\(user\.quotaUsed\) \/ Number\(user\.quotaTotal\) \* 100\)\)/)
check('钳制表达式存在', !!clampMatch)
if (clampMatch) {
  const clampFn = new Function('user', '"use strict"; return ' + clampMatch[0])
  const u = (used, total) => ({ quotaUsed: used, quotaTotal: total })
  check('used>total → 100%', clampFn(u(300, 200)) === 100)
  check('used<0 → 0%', clampFn(u(-5, 200)) === 0)
  check('正常比例 25%', Math.abs(clampFn(u(50, 200)) - 25) < 1e-9)
}

// ── 5. 关键守卫静态断言 ──
console.log('[5] 守卫静态断言')
check('bootstrap 仅 401 登出', src.includes('err.status === 401 || err.code === 401'))
check('safeSet 覆盖 fetchProfile 写入', (src.match(/safeSet\(/g) || []).length >= 12 && !/localStorage\.setItem\('donnie\./.test(src.split('async function fetchProfile')[1] || ''))
check('keyMissing 全链路（写/读/警告/登出清理）', src.includes("safeSet('donnie.keyMissing'") && src.includes("getItem('donnie.keyMissing')") && src.includes('模型 Key 未获取') && src.includes("'donnie.keyMissing',"))
check('负缓存 30s', src.includes('PROXY_RETRY_AFTER = Date.now() + 30000'))
check('网络错误中文化', src.includes('网络超时，请检查网络后重试') && src.includes('网络异常，请检查网络后重试'))
check('头像 onError 兜底', src.includes('onError: () => setAvatarFailed(true)'))
check('注册自动登录失败文案', src.includes('注册成功，但自动登录失败'))

// ── 6. v0.9 rail 紧凑态（FooterAccountCard 收缩态适配，03 号设计 §九 T1） ──
console.log('[6] v0.9 rail 紧凑态')
check('FooterAccountCard 接收 props（读 slot 注入的 wide）', src.includes('function FooterAccountCard(props)'))
check('wide 门控：undefined/true 均走全宽（回归红线）', src.includes('const wide = !(props && props.wide === false)'))
check('紧凑态 24px 头像 + 首字母降级复用', src.includes("width: 24, height: 24, borderRadius: '50%'") && (src.match(/user\.name\.slice\(0, 1\)\.toUpperCase\(\)/g) || []).length >= 2)
check('色点复用 usageLevel 五档配色', src.includes('const dotLv = quotaPct != null ? usageLevel(quotaPct) : null'))
check('无额度数据/不限量 → 中性灰点', src.includes('dotColor = dotLv ? dotLv.c1 : T.border'))
check('气泡经 createPortal 挂 document.body（sidebarCol 裁切规避）', src.includes('ReactDOM.createPortal') && /ReactDOM\.createPortal\([\s\S]*?document\.body,/.test(src))
check('react-dom 解析失败降级守卫', src.includes("try { return require('react-dom'); } catch { return null; }") && src.includes('const CAN_PORTAL'))
check('portal 不可用时紧凑态不渲染气泡', src.includes('bubbleOpen && CAN_PORTAL'))
check('hover 250ms 延迟浮出（设计 §三）', src.includes('setTimeout(() => setBubbleOpen(true), 250)'))
check('卸载清理悬停定时器', src.includes('clearTimeout(openTimer.current)') && src.includes('clearTimeout(closeTimer.current)'))
check('紧凑态点击 = openPlatform（SSO 进平台）', /id: 'donnie-rail-account'[\s\S]{0,400}?onClick: openPlatform/.test(src))
check('气泡内容零新数据源：余额/消耗/预计可用/套餐复用现有行结构', (src.match(/fmtMoney\(money\)/g) || []).length >= 2 && (src.match(/fmtMoney\(cost\)/g) || []).length >= 2 && (src.match(/'预计可用'/g) || []).length >= 2 && (src.match(/'套餐'/g) || []).length >= 2)
check('进度条全宽卡/气泡共用 quotaBarEl（无重复实现）', (src.match(/quotaBarEl/g) || []).length >= 3)
check('AccountBubble 定义在 FooterAccountCard 之外（类型跨渲染稳定）', src.indexOf('function AccountBubble') >= 0 && src.indexOf('function AccountBubble') < src.indexOf('function FooterAccountCard'))
check('sidebar.footer.action slot 注册不变', src.includes("ctx.slots.register({ name: 'sidebar.footer.action', id: 'donnie-account-card' }, FooterAccountCard)"))
check('气泡贴边翻转 + 垂直夹取定位', src.includes('left = r.left - 8 - b.width') && src.includes('Math.max(8, Math.min(H - b.height - 8, top))'))
check('版本号 v0.17', src.includes('client plugin (v0.17)'))

// ── 8. v0.12 Ctrl+B 一次性引导气泡 ──
console.log('[8] v0.12 Ctrl+B 引导气泡')
check('版本号 v0.17（文件头变更说明完整）', src.includes('client plugin (v0.17)'))
check("localStorage 键 donnie.hint.ctrlb（读 + safeSet 写 '1'）", src.includes("'donnie.hint.ctrlb'") && src.includes("safeSet(HINT_LS_KEY, '1');"))
check('一次性逻辑：缺省才展示 + 挂载即落盘', src.includes("if (seen === '1') return;") && src.includes("localStorage.getItem(HINT_LS_KEY) === '1'"))
check('延迟 2s 等 UI 稳定', src.includes('}, 2000);') && src.includes('等 UI 稳定'))
check('8s 自动淡出 + 300ms 淡出后卸载', src.includes('}, 8000);') && src.includes('setTimeout(() => props.onClose(), 300)'))
check('定时器全量清理（卸载无泄漏）', src.includes('timersRef.current.forEach(clearTimeout); timersRef.current = [];'))
check('reduced-motion 直接消失（无淡出动画）', src.includes("window.matchMedia('(prefers-reduced-motion: reduce)').matches") && src.includes('if (prefersReduced) { props.onClose(); return; }'))
check('CAN_PORTAL 降级：react-dom 不可解析完全不展示', /function mountCtrlBHint\(\) \{[\s\S]*?if \(!CAN_PORTAL\) return;/.test(src))
// v0.13: 根 API 双链（createRoot 只在 react-dom/client 子入口导出，主入口没有 → v0.12 预判恒失败）
check('v0.13 ReactDOMClient 子入口解析降级守卫', src.includes("return require('react-dom/client'); } catch { return null; }"))
check('v0.13 不再预判主入口 createRoot（v0.12 死分支已移除）', !src.includes("typeof ReactDOM.createRoot !== 'function'"))
check('v0.13 mountReactRoot 双链 a：react-dom/client createRoot', src.includes("if (ReactDOMClient && typeof ReactDOMClient.createRoot === 'function') {") && src.includes('root = ReactDOMClient.createRoot(host);'))
check('v0.13 mountReactRoot 双链 b：legacy render + unmountComponentAtNode', src.includes("if (ReactDOM && typeof ReactDOM.render === 'function') {") && src.includes('ReactDOM.render(element, host);') && src.includes('ReactDOM.unmountComponentAtNode(host);'))
check('v0.13 双链均不可用返回 null（调用方放弃）', src.includes('return null; // 双链均不可用'))
check('v0.13 mountCtrlBHint 走 mountReactRoot + 归一 handle.unmount', src.includes('handle = mountReactRoot(host, h(CtrlBHint, { pos, onClose: finish }));') && src.includes('if (handle) handle.unmount();'))
check('v0.13 双链不可用时清理宿主节点并跳过', src.includes('双链均不可用：清理宿主节点，本次跳过'))
check('单实例：root 节点 id 守卫', src.includes("if (document.getElementById('donnie-ctrlb-hint-root')) return;"))
check('z-index 150（< AuthOverlay 200，> 内容）', src.includes('zIndex: 150') && src.includes('zIndex: 200'))
check('定位探测 .z2y6OW_toggle + 降级 12/44', src.includes("document.querySelector('.z2y6OW_toggle')") && src.includes('pos = { left: 12, top: 44 };'))
check('点气泡任意处关闭 + ✕ 关闭钮', src.includes('onClick: close, // 点气泡任意处关闭') && src.includes("'aria-label': '关闭提示'"))
check('结束清理：root.unmount + 移除宿主节点', src.includes('handle.unmount()') && src.includes("host.parentNode.removeChild(host)"))
check('版本号 v0.17', src.includes('client plugin (v0.17)'))
check('apply 内 try/catch 调用 mountCtrlBHint（不影响插件功能）', src.includes('try { mountCtrlBHint(); } catch'))

// ── 7. v0.10 rail 置顶会话彩色图标列（03 号设计 §十一 v3，T5） ──
console.log('[7] v0.10 rail 置顶图标列')
check('inject 扩展 uiWorkspace + layout', src.includes("inject: ['slots', 'uiWorkspace', 'layout']"))
check('list 插槽双实体且置顶列注册在前（rail 内渲染在账户卡上方）', src.indexOf("id: 'donnie-pinned-rail'") >= 0 && src.indexOf("id: 'donnie-pinned-rail'") < src.indexOf("id: 'donnie-account-card'"))
const railColorsSrc = src.match(/const RAIL_COLORS = \[[\s\S]*?\];/)
check('7 色表存在且顺序正确（§11.3）', !!railColorsSrc && (() => {
  const want = ['#0a84ff', '#34c759', '#64d2ff', '#ffcc00', '#bf5af2', '#ff9500', '#ff3b30']
  const got = new Function('"use strict";' + railColorsSrc[0].replace('const RAIL_COLORS', 'var RAIL_COLORS') + '; return RAIL_COLORS')()
  return JSON.stringify(got) === JSON.stringify(want)
})(), railColorsSrc && railColorsSrc[0].slice(0, 120))
check('monogram 对比度分支：黄/青底深字 #3A2A1E', src.includes("const MONO_DARK_BG = { '#ffcc00': true, '#64d2ff': true };") && src.includes("const MONO_DARK_TEXT = '#3A2A1E';") && src.includes("MONO_DARK_BG[bg] ? MONO_DARK_TEXT : '#FFFFFF'"))
check('两组件同款 wide 门控（undefined/true 不进 rail 分支）', (src.match(/const wide = !\(props && props\.wide === false\)/g) || []).length >= 2)
check('展开态零痕迹 / 置顶 0 个渲染 null', src.includes('if (wide || !items.length) return null;'))
check('双 store 订阅（workspaces.list + sessions.list）', src.includes('svc.workspaces.list.subscribe(sync)') && src.includes('svc.sessions.list.subscribe(sync)'))
check('订阅退订 + 卸载守卫（disposed）', src.includes("typeof u1 === 'function'") && src.includes("typeof u2 === 'function'") && src.includes('disposed.current'))
check('>7 截断：只显示前 7 + overflow 判定', src.includes('pinned.slice(0, RAIL_MAX_PINNED)') && src.includes('pinned.length > RAIL_MAX_PINNED'))
check('「⋯」钮点击 layout.toggleSidebar 展开侧边栏', src.includes("if (lay && typeof lay.toggleSidebar === 'function') lay.toggleSidebar();"))
check('点击图标 = uiWorkspace.openSession 直接切换不展开', src.includes("if (svc && typeof svc.openSession === 'function') svc.openSession(id);"))
check('当前会话判定 retainedBy.mainView > 0', src.includes('ses.retainedBy && ses.retainedBy.mainView > 0'))
// v0.11 字段级修复（原生 workspace bundle 实机提取证据）
check('v0.11 items 键名 workspaceId（native L1406 证据）', src.includes('x.workspaceId === ses.workspaceId') && !src.includes('x.id === ses.workspaceId'))
check('v0.11 标题取 displayTitle ?? title 回退', src.includes('ses.displayTitle != null ? ses.displayTitle : ses.title'))
check('v0.11 HOST_SVC 缓存 ctx（懒重试基础）', src.includes('HOST_SVC.ctx = ctx || null;') && src.includes('const HOST_SVC = { uiWorkspace: null, layout: null, ctx: null };'))
check('v0.11 sync 懒重试 resolveSvc + 补挂订阅 attach', src.includes('const resolveSvc = () => {') && src.includes('const attach = () => {') && src.includes('if (!svc) svc = resolveSvc();'))
check('v0.11 resolveSvc 现场重试 ctx.get(uiWorkspace)', src.includes("svc = ctxRef.get('uiWorkspace') || null;"))
check('v0.11 懒重试成功后补齐 layout 缓存', src.includes("HOST_SVC.layout = ctxRef.get('layout') || null;"))
check('v0.11 服务未就绪 500ms 轮询重试直至就绪', src.includes('else retryTimer = setTimeout(retry, 500);') && src.includes('if (retryTimer) clearTimeout(retryTimer);'))
check('v0.11 openSession 懒重试（缓存句柄 || 现场 ctx.get）', src.includes("HOST_SVC.uiWorkspace || (HOST_SVC.ctx ? HOST_SVC.ctx.get('uiWorkspace') : null)"))
check('v0.11 expandSidebar 懒重试（缓存句柄 || 现场 ctx.get）', src.includes("HOST_SVC.layout || (HOST_SVC.ctx ? HOST_SVC.ctx.get('layout') : null)"))
check('aria-current 高亮标记 + 2px brand 高亮环', src.includes("'aria-current': it.current ? 'true' : undefined") && src.includes("boxShadow: it.current ? '0 0 0 2px ' + T.brand : 'none'"))
check('blank 空会话跳过显示', src.includes('ses.blank && !title'))
check('hover 气泡复用 AccountBubble portal（两处调用）', (src.match(/h\(AccountBubble, \{ anchorRef/g) || []).length >= 2)
check('宿主服务防御式消费（ctx.get 套 try/catch）', src.includes("HOST_SVC.uiWorkspace = ctx.get('uiWorkspace') || null;") && src.includes("HOST_SVC.layout = ctx.get('layout') || null;"))
check('rail 态才订阅（展开态零开销）', src.includes('if (wide) return undefined;'))
check('hover 250ms 延迟（rail 图标列同款）', (src.match(/setTimeout\(\(\) => set(BubbleOpen|Bubble)\(.*250\)/g) || []).length >= 2)

// ── 9. v0.14 hero 品牌位光学放大 → v0.16 抬至 55px + v0.15 跳动（仅 hero 一处，其余 DonutMark 零改动） ──
console.log('[9] v0.14 hero 光学放大 → v0.17 55px + v0.15 跳动')
check('版本号 v0.17（文件头 + 光学/跳动/根因论证说明）',
  src.includes('client plugin (v0.17)') && src.includes('v0.14: Hero 品牌位光学放大')
  && src.includes('v0.15: Hero 品牌位（仅 .donnie-hero-mark）由轻柔浮动升级为跳动 donnieHeroBounce')
  && src.includes('v0.16: 按「尺寸放大到 55px」仅把 hero 品牌位从 44px 抬至 55px，跳动参数逐字节保持不变')
  && src.includes('v0.17: 修复「重启后没看到 hero 跳动」'))
check('hero 尺寸常量：宿主旧值 34 → 光学选定 55', src.includes('const HERO_HOST_SIZE = 34;') && src.includes('const HERO_MARK_SIZE = 55;'))
check('DonutMark 默认 size 仍为 28（通用外观不动）', /function DonutMark\(props\) \{\s*const size = \(props && props\.size\) \|\| 28;/.test(src))
check('DonutMark SVG 几何不变（viewBox 64 / 奶油 60×60 rx14 / 环外径 44）',
  src.includes("viewBox: '0 0 64 64'") && src.includes('x: 2, y: 2, width: 60, height: 60, rx: 14')
  && src.includes('M32 10c12.15 0 22 9.85 22 22s-9.85 22-22 22-22-9.85-22-22 9.85-22 22-22zm0 14a8 8 0 100 16 8 8 0 000-16z'))
check('hero slot 注册 HeroDonutMark，sidebar.brand.mark 仍注册 DonutMark',
  src.includes("ctx.slots.register({ name: 'conversation.hero.brand.mark' }, HeroDonutMark)")
  && src.includes("ctx.slots.register({ name: 'sidebar.brand.mark' }, DonutMark)"))
check('定量光学依据：环 37.81=1.42×字面高、方块 51.56=1.61×行高',
  55 * 44 / 64 / 26.6 > 1.41 && 55 * 44 / 64 / 26.6 < 1.43
  && 55 * 60 / 64 / 32 > 1.60 && 55 * 60 / 64 / 32 < 1.62)

// ── 10. v0.15 hero 跳动动画（v0.17 仅删 hero reduced-motion 规则，其余逐字节保持；实际执行注入块） ──
console.log('[10] v0.15 donnieHeroBounce 跳动动画（v0.17 逐字节保持）')
const animA = src.indexOf('    // donnie-shell v0.15: hero 甜甜圈跳动')
const animB = src.indexOf('    // Donnie 品牌色', animA)
check('注入块位于源码中且幂等守卫 #donnie-anim-style 存在',
  animA > 0 && animB > animA
  && src.includes("if (typeof document !== 'undefined' && !document.getElementById('donnie-anim-style')) {")
  && src.includes("st.id = 'donnie-anim-style';"))
const animBlock = src.slice(animA, animB)
const V16_ANIM_CSS = '.donnie-hero-mark { transform-origin: 50% 85%; animation: donnieHeroBounce 2.4s infinite; } @keyframes donnieHeroBounce { 0% { transform: translateY(0) scale(1, 1); animation-timing-function: ease-in; } 8% { transform: translateY(2px) scale(1.06, 0.92); animation-timing-function: cubic-bezier(0.22, 0.85, 0.32, 1); } 22% { transform: translateY(-10px) scale(0.94, 1.08); animation-timing-function: ease-out; } 33% { transform: translateY(-10px) scale(0.98, 1.02); animation-timing-function: ease-in; } 45% { transform: translateY(1.5px) scale(1.08, 0.90); animation-timing-function: cubic-bezier(0.2, 0.85, 0.3, 1); } 55% { transform: translateY(-3px) scale(0.98, 1.03); animation-timing-function: ease-out; } 66%, 100% { transform: translateY(0) scale(1, 1); } }'
const fakeStyles = []
const lsState = { value: null, throwOnGet: false }
const fakeLocalStorage = {
  getItem(k) {
    if (lsState.throwOnGet) throw new Error('storage disabled');
    return k === 'donnie.hero.motion' ? lsState.value : null;
  },
}
const fakeDoc = {
  getElementById(id) { return fakeStyles.find((s) => s.id === id) || null; },
  createElement() { return { id: '', textContent: '' }; },
  head: { appendChild(el) { fakeStyles.push(el); } },
}
const injectFn = new Function('document', 'localStorage', '"use strict";\n' + animBlock
  + '\nreturn { syncHeroMotionOverride, HERO_MOTION_LS_KEY };')
const injected = injectFn(fakeDoc, fakeLocalStorage)
injectFn(fakeDoc, fakeLocalStorage) // 重复 apply：不得叠加 style 标签
check('实际执行注入块两次：恰 1 个 #donnie-anim-style + 1 个 #donnie-hero-motion-style（幂等）',
  fakeStyles.filter((s) => s.id === 'donnie-anim-style').length === 1
  && fakeStyles.filter((s) => s.id === 'donnie-hero-motion-style').length === 1
  && fakeStyles.length === 2)
const animCss = (fakeStyles.find((s) => s.id === 'donnie-anim-style') || {}).textContent || ''
const getMotionCss = () => (fakeDoc.getElementById('donnie-hero-motion-style') || {}).textContent
check('仅作用于 .donnie-hero-mark，transform-origin 50% 85%，周期 2.4s',
  animCss.includes('.donnie-hero-mark { transform-origin: 50% 85%; animation: donnieHeroBounce 2.4s infinite; }')
  && (animCss.match(/donnieHeroBounce/g) || []).length === 2)
check('旧浮动 donnieFloat / -4px / 3s 在 CSS 中已完全移除',
  !animCss.includes('donnieFloat') && !animCss.includes('translateY(-4px)') && !animCss.includes('3s ease-in-out')
  && !src.includes('animation: donnieFloat'))
check('v0.16 → v0.17：#donnie-anim-style 仅删除 hero reduced-motion 规则，其余逐字节不变',
  animCss === V16_ANIM_CSS && animCss.length === 764
  && (animCss.match(/\{/g) || []).length === 9 && (animCss.match(/\}/g) || []).length === 9
  && !animCss.includes('prefers-reduced-motion') && !animCss.includes('animation: none'))
check('hero 无 reduced-motion 关闭规则：系统 reduce 下跳动仍生效（其余 reduced-motion 规则仍在）',
  !animCss.includes('@media (prefers-reduced-motion: reduce) { .donnie-hero-mark { animation: none; } }')
  && src.includes('@media (prefers-reduced-motion: reduce) { .donnie-acct-bubble { animation: none; } }')
  && src.includes("window.matchMedia('(prefers-reduced-motion: reduce)').matches")
  && src.includes('if (prefersReduced) { props.onClose(); return; }'))
const kfBlocks = animCss.match(/((?:\d+%)(?:,\s*\d+%)*) \{ transform: ([^;]+);(?: animation-timing-function: ([^;]+);)? \}/g) || []
check('关键帧 7 段：0/8/22/33/45/55/66%,100% 与 @keyframes donnieHeroBounce 一致',
  animCss.includes('@keyframes donnieHeroBounce {') && kfBlocks.length === 7
  && kfBlocks.map((s) => s.match(/^((?:\d+%)(?:,\s*\d+%)*)/)[1]).join('|') === '0%|8%|22%|33%|45%|55%|66%, 100%')
check('蓄力下蹲 8%：+2px + scale(1.06, 0.92)',
  kfBlocks[1] && kfBlocks[1].includes('translateY(2px) scale(1.06, 0.92)'))
check('起跳拉长 22%：峰值 -10px + scale(0.94, 1.08)',
  kfBlocks[2] && kfBlocks[2].includes('translateY(-10px) scale(0.94, 1.08)'))
check('顶点悬停 33%：-10px + scale(0.98, 1.02)',
  kfBlocks[3] && kfBlocks[3].includes('translateY(-10px) scale(0.98, 1.02)'))
check('落地压扁 45%：+1.5px + scale(1.08, 0.90)',
  kfBlocks[4] && kfBlocks[4].includes('translateY(1.5px) scale(1.08, 0.90)'))
check('小回弹 55%：-3px + scale(0.98, 1.03)；66%,100% 静止回位',
  kfBlocks[5] && kfBlocks[5].includes('translateY(-3px) scale(0.98, 1.03)')
  && kfBlocks[6] && kfBlocks[6].includes('66%, 100%') && kfBlocks[6].includes('translateY(0) scale(1, 1)'))
check('分段 timing-function 模拟蓄力/起跳/下落/回弹物理节奏',
  animCss.includes('animation-timing-function: ease-in;')
  && animCss.includes('animation-timing-function: cubic-bezier(0.22, 0.85, 0.32, 1);')
  && animCss.includes('animation-timing-function: ease-out;')
  && animCss.includes('animation-timing-function: cubic-bezier(0.2, 0.85, 0.3, 1);'))
check('动画不引入外部图片资源（无 url()/background-image）',
  !animCss.includes('url(') && !animCss.includes('background-image'))
check('其他槽位动画不受影响：账户卡气泡 donnieBubbleIn 140ms ease-out 与 reduced-motion 仍独立存在',
  src.includes('.donnie-acct-bubble { animation: donnieBubbleIn 140ms ease-out; }')
  && src.includes('@keyframes donnieBubbleIn { from { opacity: 0; transform: translateY(2px); } to { opacity: 1; transform: none; } }')
  && src.includes('@media (prefers-reduced-motion: reduce) { .donnie-acct-bubble { animation: none; } }')
  && !animCss.includes('.donnie-acct-bubble'))
check('跳动定量合理性：峰值 -10px = 18.2%×55px，落地奶油块 55.69px，10px 间距下视觉间距 ≈9.66px',
  Math.abs(10 / 55 - 0.182) < 0.001
  && Math.abs(55 * 60 / 64 * 1.08 - 55.69) < 0.01
  && Math.abs(10 + (55 - 55 * 60 / 64 * 1.08) / 2 - 9.66) < 0.01)

// ── 11. v0.17 显式关闭开关 + 根因注释（实际执行 override 同步与 storage 监听） ──
console.log('[11] v0.17 hero 动效优先与显式 off 开关')
check('文件头如实记录根因（Windows SPI_GETCLIENTAREAANIMATION / Chromium reduce / animation:none）',
  src.includes('SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION=0x1042) 返回 False')
  && src.includes('Chromium 据此把')
  && src.includes('prefers-reduced-motion 判为 reduce')
  && src.includes('@media (prefers-reduced-motion: reduce) { .donnie-hero-mark { animation: none; } }')
  && src.includes('用户明确要求 hero 位跳动优先于系统减少动态开关'))
check('显式开关键与关闭规则：donnie.hero.motion=off → animation: none !important',
  injected.HERO_MOTION_LS_KEY === 'donnie.hero.motion'
  && src.includes("const HERO_MOTION_LS_KEY = 'donnie.hero.motion';")
  && src.includes("localStorage.getItem(HERO_MOTION_LS_KEY) === 'off'")
  && src.includes("'.donnie-hero-mark { animation: none !important; }'")
  && src.includes("st.id = 'donnie-hero-motion-style';"))
check('localStorage 访问 try/catch 降级为默认开启，且无 document 场景安全返回',
  /try \{\s*off = typeof localStorage !== 'undefined'\s*&& localStorage\.getItem\(HERO_MOTION_LS_KEY\) === 'off';\s*\} catch \(_\) \{ off = false; \}/.test(src)
  && src.includes("if (typeof document === 'undefined') return;"))
check('缺省状态：#donnie-hero-motion-style 无规则（跳动生效）', getMotionCss() === '')
lsState.value = 'on'; injected.syncHeroMotionOverride()
check("'on' 状态：无规则（跳动生效）", getMotionCss() === '')
lsState.value = 'off'; injected.syncHeroMotionOverride()
check("'off' 状态：写入 .donnie-hero-mark { animation: none !important; }",
  getMotionCss() === '.donnie-hero-mark { animation: none !important; }')
lsState.value = null; injected.syncHeroMotionOverride()
check('从 off 恢复缺省：清空关闭规则（跳动恢复）', getMotionCss() === '')
lsState.throwOnGet = true; injected.syncHeroMotionOverride()
check('存储抛异常（隐私模式/禁用）：不抛错且默认开启', getMotionCss() === '')
lsState.throwOnGet = false

// 从源码原文提取 DonutMark + HeroDonutMark 实际执行，验证渲染树与覆盖行为
const donutA = src.indexOf('function DonutMark(props) {')
const heroA = src.indexOf('    // donnie-shell v0.14: hero 品牌位光学尺寸', donutA)
const heroB = src.indexOf('    function BrandName()', heroA)
const hStub = (type, props, ...children) => ({ type, props: props || {}, children })
const effectFns = []
const reactStub = { useEffect: (fn, deps) => { effectFns.push({ fn, deps }); } }
const winListeners = {}
const fakeWindow = {
  addEventListener(ev, fn) { winListeners[ev] = fn; },
  removeEventListener(ev) { delete winListeners[ev]; },
}
const { DonutMark, HeroDonutMark } = new Function('h', 'CHOCO', 'CREAM', 'React',
  'syncHeroMotionOverride', 'HERO_MOTION_LS_KEY', 'window', '"use strict";\n'
  + src.slice(donutA, heroA) + '\n' + src.slice(heroA, heroB)
  + '\nreturn { DonutMark, HeroDonutMark };')(hStub, '#6E4526', '#F2E8D9',
  reactStub, injected.syncHeroMotionOverride, injected.HERO_MOTION_LS_KEY, fakeWindow)
check('HeroDonutMark 用 React.useEffect 挂载同步 + 监听 storage 事件（源码与实际调用）',
  src.includes('React.useEffect(() => {') && src.includes("window.addEventListener('storage', onStorage);")
  && src.includes('return () => window.removeEventListener(\'storage\', onStorage);')
  && effectFns.length === 0)
HeroDonutMark({ size: 34 })
check('实际执行 HeroDonutMark：注册 1 个 useEffect（依赖 []）',
  effectFns.length === 1 && Array.isArray(effectFns[0].deps) && effectFns[0].deps.length === 0)
lsState.value = 'off'
const cleanup = effectFns[0].fn()
check('挂载 useEffect 立即同步一次（读取 off → 关闭规则生效）',
  !!winListeners.storage && getMotionCss() === '.donnie-hero-mark { animation: none !important; }')
lsState.value = null; winListeners.storage({ key: 'donnie.hero.motion' })
check('storage 事件（目标键）跨标签同步：恢复跳动', getMotionCss() === '')
lsState.value = 'off'; winListeners.storage({ key: null })
check('storage 事件（localStorage.clear，key=null）同步：关闭生效',
  getMotionCss() === '.donnie-hero-mark { animation: none !important; }')
lsState.value = 'on'; winListeners.storage({ key: 'donnie.other' })
check('storage 事件（无关键）不触发重算',
  getMotionCss() === '.donnie-hero-mark { animation: none !important; }')
cleanup()
check('useEffect 卸载清理：移除 storage 监听', !winListeners.storage)
lsState.value = null; injected.syncHeroMotionOverride()

const innerSvg = (tree) => {
  const child = tree.type === 'svg' ? tree : tree.children[0];
  return typeof child.type === 'function' ? child.type(child.props) : child;
}

check('实际执行：DonutMark() 默认 28px', innerSvg(DonutMark()).props.width === 28)
check('实际执行：DonutMark({size:22}) 侧栏品牌位仍 22px', innerSvg(DonutMark({ size: 22 })).props.width === 22)
check('实际执行：HeroDonutMark({size:34}) → 55px（宿主旧值升级）', innerSvg(HeroDonutMark({ size: 34 })).props.width === 55)
check('实际执行：HeroDonutMark({}) → 55px（无 props 兜底）', innerSvg(HeroDonutMark({})).props.height === 55)
check('实际执行：HeroDonutMark({size:48}) 尊重宿主未来显式覆盖', innerSvg(HeroDonutMark({ size: 48 })).props.width === 48)
check('实际执行：HeroDonutMark({size:28}) 尊重显式小尺寸覆盖', innerSvg(HeroDonutMark({ size: 28 })).props.width === 28)
check('实际执行：HeroDonutMark 保留 donnie-hero-mark / inline-block 容器',
  (() => { const t = HeroDonutMark({ size: 34 }); return t.props.className === 'donnie-hero-mark' && t.props.style.display === 'inline-block'; })())
check('HeroDonutMark 用 Object.assign 透传 props 并覆盖 size',
  src.includes('h(DonutMark, Object.assign({}, props, { size: heroSize }))'))
check('实际执行：宿主附加 props（className）不改变 hero 几何与尺寸',
  JSON.stringify(innerSvg(HeroDonutMark({ size: 34, className: 'host-fish' })).props)
  === JSON.stringify(innerSvg(HeroDonutMark({ size: 34 })).props))

console.log('\n结果: ' + pass + ' passed, ' + fail + ' failed')
process.exit(fail ? 1 : 0)
