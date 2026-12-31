// Donnie host half (v0.7.1): local CORS proxy for the imatrix integration API.
//
// Why: ai.imatrix.cc allows cross-origin calls only for public endpoints
// (/api/auth/*); authenticated endpoints (/api/user/me etc.) return no CORS
// headers, so browser fetches fail preflight. The client therefore routes all
// imatrix API calls through this host-side proxy — the Node host process has
// no CORS restrictions. This also keeps Donnie working in the Electron build,
// where the host half runs in the main process.
//
// Security posture:
//   - binds 127.0.0.1 only, never exposed to the network;
//   - forwards to the fixed allowlisted base (https://ai.imatrix.cc) and
//     only for /api/* and /v1/* paths;
//   - stateless: passes the client-held JWT through, stores nothing.
import http from 'node:http';

const UPSTREAM = 'https://ai.imatrix.cc';
const PATH_OK = /^\/(api|v1)\//;
const PORTS = [33177, 33178, 33179, 33180, 33181];
const MAGIC = { donnie: true, proxy: 'imatrix', v: 1 };

async function callUpstream(path, method, payload, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(UPSTREAM + path, {
    method,
    headers,
    body: method === 'POST' && payload !== undefined ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body };
}

export function apply(ctx) {
  // 登录后客户端把 imatrix Key 推送到宿主凭据服务（与设置页 credentials/set
  // 同一管道、同一引用名），模型适配器随即可用，用户不经手 Key。
  async function storeKey(key) {
    const credentials = ctx.get('credentials')
    if (!credentials) throw new Error('credentials service unavailable')
    if (key) await credentials.set('DONNIE_API_KEY', String(key))
    else await credentials.unset('DONNIE_API_KEY')
  }

  const server = http.createServer((req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    };
    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    if (req.method === 'GET' && req.url === '/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(MAGIC));
      return;
    }

    if (req.method === 'POST' && req.url === '/setkey') {
      let raw = ''
      req.on('data', (c) => { raw += c; if (raw.length > 1e5) req.destroy() })
      req.on('end', async () => {
        let job
        try { job = JSON.parse(raw) } catch { res.writeHead(400); res.end(JSON.stringify({ error: 'bad json' })); return }
        try {
          await storeKey(String((job && job.key) || ''))
          console.error('[donnie-proxy] credentials DONNIE_API_KEY', job && job.key ? 'stored' : 'unset')
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
        } catch (err) {
          console.error('[donnie-proxy] setkey ERROR', String((err && err.message) || err))
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: String((err && err.message) || err) }))
        }
      })
      return
    }

    if (req.method !== 'POST' || req.url !== '/forward') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
      return;
    }

    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      let job;
      try { job = JSON.parse(raw); } catch { res.writeHead(400); res.end(JSON.stringify({ error: 'bad json' })); return; }
      const { path, method, payload, token } = job || {};
      if (!PATH_OK.test(String(path || ''))) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'path not allowed' }));
        return;
      }
      try {
        const out = await callUpstream(String(path), method === 'POST' ? 'POST' : 'GET', payload, token);
        // 诊断日志：进宿主进程 stdout（web 模式落 /tmp/dsh-web*.log）
        const biz = out.body && typeof out.body === 'object' ? out.body.code : undefined;
        console.error('[donnie-proxy]', String(path), '->', out.status, 'code=' + biz);
        // 注册失败诊断：记录提交字段（敏感值打码），定位业务码含义
        if (String(path).includes('/api/auth/register') && out.status >= 400 && payload && typeof payload === 'object') {
          const p = payload;
          console.error('[donnie-proxy][register-payload]', JSON.stringify({
            email: p.email,
            nickname: p.nickname,
            orgName: p.orgName === undefined ? undefined : p.orgName,
            referralCode: p.referralCode === undefined ? undefined : p.referralCode,
            code_len: p.code === undefined ? undefined : String(p.code).length,
            code_head: p.code === undefined ? undefined : String(p.code).slice(0, 2) + '****',
            password_len: p.password === undefined ? undefined : String(p.password).length,
          }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      } catch (err) {
        console.error('[donnie-proxy]', String(path), '-> ERROR', String((err && err.message) || err));
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String((err && err.message) || err) }));
      }
    });
  });

  let portIdx = 0;
  function tryListen() {
    if (portIdx >= PORTS.length) return; // all busy: client surfaces a clear error
    const port = PORTS[portIdx++];
    server.once('error', tryListen);
    server.listen(port, '127.0.0.1');
  }
  tryListen();
}
