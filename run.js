#!/usr/bin/env node
/**
 * US CSS Daily Report Generator
 *
 * Usage:
 *   DATA_COOKIE="uIdToken=...; uIdToken.sig=..." \
 *   USCM_COOKIE="EGG_SESS=...; csrfToken=TOKEN; staff_id=7328; staff_id.sig=..." \
 *   USCM_CSRF="TOKEN" \
 *   node run.js [--date YYYY-MM-DD] [--out /path/to/report.html] [--discover]
 *
 * --discover  prints all fields for every card (no report generated)
 * --date      override report date (default: today in US Eastern)
 */

const https = require('https');
const fs    = require('fs');
const path  = require('path');

// ──────────────────────────────────────────────────────────────
// CLI ARGS
// ──────────────────────────────────────────────────────────────
const args    = process.argv.slice(2);
const DISCOVER = args.includes('--discover');
const dateArg  = args.includes('--date') ? args[args.indexOf('--date') + 1] : null;
const outArg   = args.includes('--out')  ? args[args.indexOf('--out')  + 1] : null;

// ──────────────────────────────────────────────────────────────
// ENV / AUTH
// ──────────────────────────────────────────────────────────────
const DATA_COOKIE = process.env.DATA_COOKIE || '';
const USCM_COOKIE = process.env.USCM_COOKIE || '';
const USCM_CSRF   = process.env.USCM_CSRF   || '';

if (!DATA_COOKIE) { console.error('Missing DATA_COOKIE'); process.exit(1); }
if (!DISCOVER) {
  if (!USCM_COOKIE) { console.error('Missing USCM_COOKIE'); process.exit(1); }
  if (!USCM_CSRF)   { console.error('Missing USCM_CSRF');   process.exit(1); }
}

// ──────────────────────────────────────────────────────────────
// CARD / FIELD IDs
// ──────────────────────────────────────────────────────────────
const CARDS = {
  LC_QUEUE: 'n897ad21677424c66af5aad8',
  LC_UTIL:  'u6b720a2a07f246b8ba5ed1c',
  PHONE:    'p387a9f31ddc842f89a058eb',
  EMAIL:    'j4e69d8b9111b4f0a86bfb93',
  SLA:      'i962341c6f44c422f8eb998e',
};

const F = {
  // ── Live Chat Queue (n897ad21677424c66af5aad8) ──────────────
  LC_DS_ID:        'nf8f5724ebd214f34acee5b9',
  LC_DATE:         'mc52e5dd1696f423fb044d75',  // 进入排队日期 (top-level filter)
  LC_DATE_SRC:     'ca5946493505349b2affa651',  // sourceCdId for date filter
  LC_AGENT:        'h72cb4ce7e104450f91d1e5e',  // 接待客服名字-英
  LC_SKILL:        'u0e8c717ad0c84c788d304e4',  // 实际接待技能 — conversion team filter
  LC_TICKETS:      'x50bcef02b3094ef5a4ca0ea',  // 创建的工单量
  LC_SATISFACTION: 'sb3b0e1bd578a4e4988755db',  // 满意度
  LC_FCR:          'c6b9180b9f9124ba188422d1',  // 工单一次解决率
  LC_AVG_HANDLE:   'w7343a0c716d74713a3a2405',  // 平均处理时长(分钟)
  LC_QUEUE_TOTAL:  'ce72e0f5551584319afecdd2',  // 总排队次数
  LC_WAIT_LT10S:   'g31afcde8d37f4d89ad6a431',  // 等待时长10s以下
  LC_WAIT_10_30S:  'n3d8d83a692774ce183d115d',  // 等待时长10-30s
  LC_HANDLED:      'j79364566a12d401bb07c051',  // 有接待次数

  // ── Live Chat Utilization (u6b720a2a07f246b8ba5ed1c) ────────
  UTIL_DS_ID:      'uf6c3c53584b241159e036d0',
  UTIL_DATE:       'n8416996cadd04d679b47a7b',  // 统计日期
  UTIL_DATE_SRC:   'v05ceb66a37ef4981954bd3a',
  UTIL_AGENT:      'gbb695246ac7e4225bdcb196',  // 客服飞书姓名
  UTIL_TEAM:       null,  // no team field found in card — filter by agent name match instead
  UTIL_AVG_RATE:   'jbc122fe25c7345faa03e604',  // 平均工时利用率
  UTIL_TICKETS:    'j1947fb6277a94aff88cdcd1',  // 工单总数
  UTIL_SATISFACTION: 'sfd577585d5aa45eb92a9992', // 满意度
  UTIL_FCR:        'ka6172d2698a14be687508f5',  // 一次性解决率（SUM聚合版，isAggregated: true）
  UTIL_AVG_HANDLE: 'h9e28362638df4b52a567c9f',  // 平均工单处理时长（分钟）

  // ── Phone (p387a9f31ddc842f89a058eb) ────────────────────────
  PH_DS_ID:        'i3c6fe114d95f4ccc880a844',
  PH_DATE:         'qfae26c41f2964547871e5ba',  // 呼叫日
  PH_DATE_SRC:     'ieacb98abc3fc4de8ae08f34',
  PH_AGENT:        'p7d3c93d1eb174d4f96bc76e',  // 工单当前处理人 (Agent)
  PH_TEAM:         'ff8cb357f0deb43d0859a12d',  // 当前处理人客服组名称
  PH_TEAM_SRC:     'r997dac1f3ce444979ac5c33',
  PH_INBOUND:      'p2ce6a8b8539841eba1f84ba',  // 呼入次数
  PH_INBOUND_ANS:  'p2433451518d946fa8d225eb',  // 呼入接通次数
  PH_ANS_RATE:     'k84d8e5b7de3f4517bc1a6fa',  // 接通率
  PH_ANS_20S:      'r40befee07d7e40cc8e5c7e1',  // 20秒接通率
  PH_AVG_DURATION: 'oeea9eb407aac479e800b2db',  // 平均通话时长(秒)
  PH_SATISFACTION: 'p707c367d6d764d11ad80ba8',  // 满意度
  PH_FCR:          'vda0f4bd895494a3f98f3eea',  // 一次性解决率

  // ── Email (j4e69d8b9111b4f0a86bfb93) ─────────────────────
  EM_DS_ID:        'j4dbefb8670a149afbd8a960',
  EM_DATE:         'ibf197b7482b3471a9d30074',  // consult_time_date (fdId)
  EM_DATE_KEY:     'kLBKZbzGDhkvhCPMHpkaRSOH',  // card-view UUID for date dim
  EM_MAIL_FDID:    'g678165f34aa0418b89dbb92',  // account_mail filter fdId
  EM_MAIL_SRC:     'o9e26b4da81cf441cac822d2',  // account_mail sourceCdId
  EM_AGENT:        'sd76cc38f77ca4c1eb7bcf76',  // reply_sid_nick
  EM_USER_EMAILS:  'xa5915843201d46f88ae30c1',  // 用户邮件咨询量
  EM_REPLIED:      'kb139048426f1492ea0c428f',  // 已回复邮件量
  EM_AVG_RESPONSE: 'v801bc3c2e3304ae297fd0c6',  // 邮件平均回复时长
  EM_SLA_30MIN:    'qe5c68f1d93d54660a277994',  // 30min回复率

  // ── SLA Report (i962341c6f44c422f8eb998e) ────────────────
  SLA_DS_ID:       'd2174168a8dea45f4888422b',
  SLA_DATE:        'u12f2f9a7df6a47ed8314eb1',  // 工单创建日期
  SLA_DATE_SRC:    'h0e923271e46f410c9590761',
  SLA_GROUP:       'lb96dba1dbe1d46b1960137d',  // 客服组
  SLA_GROUP_SRC:   'i86fbbd22171c40c38de2429',
  SLA_RATE:        'cc8baa4eed88946dea404893',  // SLA总体达标率
};

// ──────────────────────────────────────────────────────────────
// DATE HELPERS
// ──────────────────────────────────────────────────────────────
function getEasternDate(offsetDays = 0) {
  if (dateArg && offsetDays === 0) return dateArg;
  const base = dateArg ? new Date(dateArg + 'T12:00:00+08:00') : new Date();
  // Use Beijing time (UTC+8) to determine the report date
  const bjTime = new Date(base.getTime() + 8 * 3600000);
  bjTime.setUTCDate(bjTime.getUTCDate() + offsetDays);
  return [bjTime.getUTCFullYear(), String(bjTime.getUTCMonth()+1).padStart(2,'0'), String(bjTime.getUTCDate()).padStart(2,'0')].join('-');
}

function etDateToYYYYMMDD(d) { return d.replace(/-/g, ''); }

// Outbound time window: T day 19:00 MYT → T+1 15:00 MYT (in Unix seconds)
// Leads window uses MYT (UTC+8, no DST); PC uses calendar date only
function getOutboundWindow(dateStr) {
  const MYT_OFFSET = 8; // UTC+8, no DST
  const toUnix = (d, h) => {
    const [y, m, day] = d.split('-');
    return Math.floor(new Date(`${y}-${m}-${day}T${String(h).padStart(2,'0')}:00:00Z`).getTime() / 1000) - MYT_OFFSET * 3600;
  };
  const t1 = dateStr; // "T" date
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(y, m-1, d+1);
  const t2 = [next.getFullYear(), String(next.getMonth()+1).padStart(2,'0'), String(next.getDate()).padStart(2,'0')].join('-');
  return { start_at: toUnix(t1, 19), end_at: toUnix(t2, 15), t2 };
}

// ──────────────────────────────────────────────────────────────
// HTTP HELPERS
// ──────────────────────────────────────────────────────────────
function httpRequest(options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString();
        try { resolve({ status: res.statusCode, body: JSON.parse(raw), raw }); }
        catch { resolve({ status: res.statusCode, body: raw, raw }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

// Per-card v_params — update when a card is edited (v changes each time config is saved)
const CARD_VPARAMS = {
  [CARDS.LC_QUEUE]: 'TFUsDZAqXcxCwqCzQlvZIQRT',
  [CARDS.LC_UTIL]:  'SYRdxWeqRlzviTWngneskcEk',
  [CARDS.PHONE]:    'LoZeFSbcPCYrMOEKfCEenGqH',
  [CARDS.EMAIL]:    'rwBQAsirGzsCMpndPwUVKhzL',
  [CARDS.SLA]:      'ZedMDVjfQRBbjcfVycpPIPMU',
};

// v_param cache for auto-detection via GET /api/card/{id}
const vParamCache = {};

async function resolveVParam(cardId) {
  if (CARD_VPARAMS[cardId]) return CARD_VPARAMS[cardId];
  if (vParamCache[cardId]) return vParamCache[cardId];
  try {
    const cfg = await guandataGet(`/api/card/${cardId}`);
    const candidate = findVParam(cfg, 0);
    if (candidate) { vParamCache[cardId] = candidate; return candidate; }
  } catch {}
  return 'kQdbjGiERwJqhUiwlPPIjNPc'; // legacy fallback
}

function findVParam(obj, depth) {
  if (depth > 4 || !obj || typeof obj !== 'object') return null;
  for (const k of ['version', 'hash', 'v', 'vid', 'configHash']) {
    if (typeof obj[k] === 'string' && /^[a-zA-Z0-9]{20,30}$/.test(obj[k])) return obj[k];
  }
  for (const val of Object.values(obj)) {
    const found = findVParam(val, depth + 1);
    if (found) return found;
  }
  return null;
}

async function guandataPost(cardId, bodyObj) {
  const v = await resolveVParam(cardId);
  const bodyStr = JSON.stringify(bodyObj);
  const res = await httpRequest({
    hostname: 'us.data.futuoa.com',
    path: `/api/card/${cardId}/data?v=${v}`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'raw-backend-response': 'TRUE',
      'user-id': 'aXJpc2Rpbmc=',
      'x-dom-id': 'Z3VhbmJp',
      'Cookie': DATA_COOKIE,
      'Content-Length': Buffer.byteLength(bodyStr),
    },
  }, bodyStr);
  if (res.status !== 200) throw new Error(`Card ${cardId}: HTTP ${res.status} — ${res.raw.slice(0,200)}`);
  const body = res.body;
  if (process.env.DEBUG_GUANDATA) {
    console.error(`[DEBUG] Card ${cardId} v=${v} response: ${JSON.stringify(body).slice(0, 300)}`);
  }
  if (body?.response?.chartMain && !body.response.chartMain.data) {
    console.warn(`[WARN] Card ${cardId} returned empty chartMain (v=${v}) — check v_param or data availability`);
  }
  return body;
}

async function guandataGet(path) {
  const res = await httpRequest({
    hostname: 'us.data.futuoa.com',
    path,
    method: 'GET',
    headers: {
      'raw-backend-response': 'TRUE',
      'user-id': 'aXJpc2Rpbmc=',
      'x-dom-id': 'Z3VhbmJp',
      'Cookie': DATA_COOKIE,
    },
  });
  if (res.status !== 200) throw new Error(`GET ${path}: HTTP ${res.status}`);
  return res.body;
}

async function uscmGet(urlPath, params) {
  const qs = new URLSearchParams(params).toString();
  const fullPath = `${urlPath}?${qs}`;
  const res = await httpRequest({
    hostname: 'uscm.futuoa.com',
    path: fullPath,
    method: 'GET',
    headers: {
      'futu-csrf-token': USCM_CSRF,
      'x-csrf-token':    USCM_CSRF,
      'x-requested-with': 'XMLHttpRequest',
      'Cookie': USCM_COOKIE,
    },
  });
  if (res.status !== 200) throw new Error(`uscm ${urlPath}: HTTP ${res.status}`);
  const body = res.body;
  const errCode = body?.code ?? body?.retcode;
  const errMsg  = body?.message ?? body?.retmsg ?? body?.msg ?? '';
  if (errCode && errCode !== 0) {
    if (errMsg.includes('未登录') || errMsg.includes('过期') || errCode === 140001000) {
      throw new Error(`USCM_AUTH_EXPIRED: ${errMsg}`);
    }
    throw new Error(`uscm error ${errCode}: ${errMsg}`);
  }
  return body;
}

// ──────────────────────────────────────────────────────────────
// QUERY BUILDERS
// ──────────────────────────────────────────────────────────────
const COL = [{ name: '度量名', metaType: 'MPH', key: 'aWxMeJMiFiCjdaGrpBLNOyjG', nameTranslated: '度量名', alias: '度量名' }];

function randId() {
  const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({length: 24}, () => c[Math.floor(Math.random() * c.length)]).join('');
}

function mkMetric(fdId, name, extra = {}) {
  return { fdId, name, fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', level: 'dataset', key: fdId, ...extra };
}

function mkDim(fdId, name, fdType = 'STRING') {
  return { fdId, key: fdId, name, fdType, metaType: 'DIM' };
}

function mkDateFilter(fdId, dateStr, dsId, cdId, sourceCdId) {
  const f = { name: 'date', fdId, key: fdId, fdType: 'STRING',
    filterType: 'BT', originFilterType: 'BT',
    filterValue: [dateStr, dateStr], displayValue: [dateStr, dateStr] };
  if (dsId)       f.dsId = dsId;
  if (cdId)       f.cdId = cdId;
  if (sourceCdId) f.sourceCdId = sourceCdId;
  return f;
}

const TEAM = 'conversion CS team';
// Conversion CS team — used to filter agent rows in all four modules
const CONVERSION_TEAM = new Set([
  'jacelynlim', 'alvinsim', 'vincentyew',
  'zaydentan', 'wilsonwong', 'muhamadfaisal',
  'azamuddin', 'calventan', 'jeanliew', 'whitneylee', 'terrychen',
  'zyonnleong',
]);
const OUTBOUND_STAFF = CONVERSION_TEAM; // alias kept for outbound logic
// Top-level team name filter (goes in top-level filters array)
function mkTeamFilter(fdId, dsId, cdId, sourceCdId) {
  if (!fdId) return null;
  const f = { name: '客服组', fdId, key: fdId, fdType: 'STRING', filterType: 'IN',
    filterValue: [TEAM], level: 'dataset', filterLevel: 'DETAIL' };
  if (dsId)       f.dsId = dsId;
  if (cdId)       f.cdId = cdId;
  if (sourceCdId) f.sourceCdId = sourceCdId;
  return f;
}

function withTeam(filters, teamFilter, label) {
  if (!teamFilter) {
    console.warn(`[WARN] ${label} team filter unknown — run --discover. Data NOT filtered to ${TEAM}.`);
    return filters;
  }
  return [...filters, teamFilter];
}

// zoneFilters: filters placed inside zoneFilter.zoneData (chart-level, e.g. skill filter)
// col: card-specific column array (defaults to LC_QUEUE's COL if omitted)
function buildBody(row, metrics, filters, zoneFilters = [], limit = 500, name = '', col = null) {
  const column = col || COL;
  const zoneData = { row, column, metric: metrics, sorting: [] };
  if (zoneFilters.length) zoneData.filters = zoneFilters;
  return {
    offset: 0, limit, filters, zoneFilter: { zoneData },
    treeFilters: [], dynamicParams: [], dynamicFieldFilters: [],
    combinationFilters: [], layerTreeFilters: [],
    headerSortings: null, rowExpand: null, sorting: [],
    name, taskRequestId: randId(),
  };
}

// ──────────────────────────────────────────────────────────────
// RESPONSE PARSERS
// ──────────────────────────────────────────────────────────────
function parseRows(resp) {
  return resp?.response?.chartMain?.data || [];
}

// For team-level queries (no row dim): returns first row as array of values
function teamValues(resp) {
  const rows = parseRows(resp);
  if (!rows.length) return [];
  return rows[0].map(c => c?.v ?? null);
}

// For individual queries (DIM in row): agent names are in chartMain.row.values,
// metric values are in chartMain.data (DIM is NOT mixed into data rows).
function agentRows(resp) {
  const data = resp?.response?.chartMain?.data || [];
  const rowVals = resp?.response?.chartMain?.row?.values || [];
  return data.map((row, i) => ({
    name: rowVals[i]?.[0]?.title ?? rowVals[i]?.[0]?.dvt ?? '',
    vals: row.map(c => c?.v ?? null),
  }));
}

function pct(v) {
  if (v == null) return '-';
  return (parseFloat(v) * 100).toFixed(1) + '%';
}

function num(v, dec = 0) {
  if (v == null) return '-';
  const n = parseFloat(v);
  if (isNaN(n)) return '-';
  return dec > 0 ? n.toFixed(dec) : Math.round(n);
}

function toInt(v) { return typeof v === 'number' ? v : (parseInt(v) || 0); }

function secs(v) {
  if (v == null) return '-';
  const s = Math.round(v);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

// ──────────────────────────────────────────────────────────────
// DISCOVER MODE
// ──────────────────────────────────────────────────────────────
async function discoverCard(cardId, label) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`CARD: ${label} (${cardId})`);
  console.log('='.repeat(60));
  const cfg = await guandataGet(`/api/card/${cardId}`);
  const ds = cfg?.data?.dataSetInfo || cfg?.dataSetInfo || {};
  const fields = ds?.fieldList || ds?.fields || [];
  if (!fields.length) {
    // Try alternate paths
    const raw = JSON.stringify(cfg, null, 2);
    const fieldMatches = [...raw.matchAll(/"fdId"\s*:\s*"([^"]+)"[^}]*"name"\s*:\s*"([^"]+)"/g)];
    if (fieldMatches.length) {
      fieldMatches.forEach(m => console.log(`  ${m[1]}  ${m[2]}`));
    } else {
      console.log('  (could not parse fields — raw config below)');
      console.log(raw.slice(0, 2000));
    }
    return;
  }
  fields.forEach(f => console.log(`  ${f.fdId}  ${f.name}  [${f.fdType || '?'}]`));
  const dimFields = fields.filter(f => f.metaType === 'DIM' || f.fdType === 'DATE' || f.name?.includes('日期') || f.name?.includes('date'));
  if (dimFields.length) {
    console.log('\n  ── Likely DATE/DIM fields:');
    dimFields.forEach(f => console.log(`     ${f.fdId}  ${f.name}`));
  }
}

async function runDiscover() {
  for (const [label, id] of Object.entries(CARDS)) {
    try { await discoverCard(id, label); }
    catch (e) { console.error(`  ERROR: ${e.message}`); }
  }
}

// ──────────────────────────────────────────────────────────────
// DATA FETCHERS
// ──────────────────────────────────────────────────────────────

// ── 在线客服 ──────────────────────────────────────────────────

// LC_QUEUE metrics — exact keys and formulas from browser cURL
const LC_METRICS = [
  { fdId: F.LC_TICKETS,      name: '工单总数',        fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'uSnzSWmrcKEACbnkFiruihTG', level: 'dataset', formula: 'count(distinct [工单号])' },
  { fdId: F.LC_AVG_HANDLE,   name: '平均处理时长(分钟)', fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'FTpDNwLIbnUnBEUNekqockre', level: 'dataset', formula: 'sum([工单处理时长]) / count(distinct [工单号])' },
  { fdId: F.LC_SATISFACTION, name: '满意度',          fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'fYmoBOBuySUEyprwTzYIcBuf', formula: '([有满意度评价的工单数]-[不满意的工单数])/[有满意度评价的工单数]' },
  { fdId: F.LC_WAIT_LT10S,   name: '等待时长10s以下', fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'GRoTaWulFUwFhMjyIFAzTNuX', level: 'dataset', formula: 'sum(case when [排队时长] <10 then 1 else 0 end)' },
  { fdId: F.LC_WAIT_10_30S,  name: '等待时长10-30s',  fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'cUFIdczQJkPXSqHaGzsrHUJm', level: 'dataset', formula: 'sum(case when [排队时长] >= 10 and [排队时长] < 30 then 1 else 0 end) ' },
  { fdId: F.LC_FCR, name: '工单一次解决率', alias: '一次解决率', fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'kttbSFAuVLufGtbItCijyWfh', level: 'dataset', formula: 'sum(case when [是否一次解决] = 1 then 1 else 0 end) / count(distinct [工单号])' },
];

// LC_QUEUE agent row dim — exact key from browser cURL
const LC_AGENT_DIM = {
  fdId: F.LC_AGENT, name: '接待客服名字-英', fdType: 'STRING', metaType: 'DIM',
  isAggregated: false, calculationType: 'normal', key: 'ixmnrrBevwuFxxsLStkcEqIv',
  level: 'dataset', nameTranslated: '接待客服名字-英', alias: '接待客服名字-英', zoneId: 'row',
};

// Agent IN filter — restricts LC queue queries to the 11 conversion team members
function mkLcAgentFilter() {
  return {
    name: '接待客服名字-英', fdId: F.LC_AGENT, key: F.LC_AGENT,
    fdType: 'STRING', filterType: 'IN',
    filterValue: [...CONVERSION_TEAM],
    dsId: F.LC_DS_ID, cdId: CARDS.LC_QUEUE,
  };
}

async function fetchLiveChatQueue(dateStr) {
  const dateFilter = mkDateFilter(F.LC_DATE, dateStr, F.LC_DS_ID, CARDS.LC_QUEUE, F.LC_DATE_SRC);
  const agentFilter = mkLcAgentFilter();
  const topFilters = [dateFilter, agentFilter];

  const [teamResp, agentResp] = await Promise.all([
    guandataPost(CARDS.LC_QUEUE, buildBody([], LC_METRICS, topFilters, [], 500, '在线咨询数据')),
    guandataPost(CARDS.LC_QUEUE, buildBody([LC_AGENT_DIM], LC_METRICS, topFilters, [], 500, '在线咨询数据')),
  ]);

  const tv = teamValues(teamResp);
  // metric order: tickets(0), avgHandle(1), satisfaction(2), waitLt10(3), wait1030(4), fcr(5)
  const [tickets, avgHandle, satisfaction, waitLt10, wait1030, lcFcr] = tv;
  const thirtySecRate = (tickets > 0) ? ((waitLt10 + wait1030) / tickets) : null;

  return {
    team: { tickets: num(tickets), satisfaction: pct(satisfaction), fcr: pct(lcFcr), thirtySecRate: pct(thirtySecRate) },
    agents: agentRows(agentResp)
      .map(({ name, vals }) => ({
        name,
        tickets:      num(vals[0]),
        avgHandle:    num(vals[1], 1) + 'm',
        satisfaction: pct(vals[2]),
        fcr:          pct(vals[5]),
      })),
  };
}

// Exact keys from browser cURL (card u6b720a2a07f246b8ba5ed1c)
const UTIL_COL = [{ name: '度量名', metaType: 'MPH', key: 'vlNIWVyinehsaEqmJfRCDELe', nameTranslated: '度量名', alias: '度量名' }];
const UTIL_METRICS = [
  { fdId: F.UTIL_AVG_RATE, name: '平均工时利用率', alias: '在线工时利用率', fdType: 'DOUBLE', metaType: 'METRIC',
    isAggregated: true, calculationType: 'aggregation', level: 'dataset',
    formula: '(sum([进线总时长-秒])+sum([仅转接时长-秒]))/sum([签入时长-秒])',
    key: 'ibffrLdxrVFLtKAiZtTxvSQq' },
];
const UTIL_AGENT_DIM = {
  fdId: F.UTIL_AGENT, name: '客服飞书姓名', fdType: 'STRING', metaType: 'DIM',
  isAggregated: false, calculationType: 'normal',
  formula: '[客服英文名字]（[客服名字]）',
  key: 'TrgbQJmmbOViDfZrRlyiHZdk', nameTranslated: '客服飞书姓名', alias: '客服飞书姓名',
};

async function fetchLiveChatUtil(dateStr) {
  const filters = [
    mkDateFilter(F.UTIL_DATE, dateStr, F.UTIL_DS_ID, CARDS.LC_UTIL, F.UTIL_DATE_SRC),
  ];
  const agentResp = await guandataPost(CARDS.LC_UTIL,
    buildBody([UTIL_AGENT_DIM], UTIL_METRICS, filters, [], 200, '报表', UTIL_COL));

  const rawAgents = agentRows(agentResp)
    .map(({ name, vals }) => ({
      name: name.split('（')[0].trim(),
      rawUtil: vals[0] != null ? parseFloat(vals[0]) : null,
    }))
    .filter(a => CONVERSION_TEAM.has(a.name));

  const validRates = rawAgents.filter(a => a.rawUtil != null).map(a => a.rawUtil);
  const teamUtilRate = validRates.length > 0
    ? validRates.reduce((s, v) => s + v, 0) / validRates.length
    : null;

  return {
    team: { utilRate: pct(teamUtilRate) },
    agents: rawAgents.map(a => ({ name: a.name, utilRate: pct(a.rawUtil) })),
  };
}

// ── 电话 ──────────────────────────────────────────────────────

// Exact keys from browser cURL (card p387a9f31ddc842f89a058eb)
const PH_COL = [{ name: 'Metric Name', metaType: 'MPH', key: 'mLXLaiHOLIjNBXSnfhTWjCLH', nameTranslated: 'Metric Name', alias: 'Metric Name' }];
const PH_METRICS = [
  { fdId: F.PH_INBOUND,      name: '呼入次数',       alias: 'Inbound',             fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'PwgzucMKxoMepllEapqRdkPf', level: 'dataset', formula: 'COUNT(DISTINCT(IF([通话类型]=2,[Call ID],null)))' },
  { fdId: F.PH_INBOUND_ANS,  name: '呼入接通次数',    alias: 'Inbound Handled',     fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'OkeTTQouVpmhfpHwRrUkFPcs', level: 'dataset', formula: 'COUNT(DISTINCT(IF([通话类型]=2 and [通话应答时间]!=0,[Call ID],null)))' },
  { fdId: F.PH_ANS_RATE,     name: '接通率',         alias: 'Answer Rate',         fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'LQmMlDGZOkFCvQGILoXaKIJH', formula: 'IF([呼入次数]=0,0,[呼入接通次数]/[呼入次数])' },
  { fdId: F.PH_ANS_20S,      name: '20秒接通率',     alias: '20 second Answer Rate', fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'AWKYHAkGNBfQuZWyiWQhuvHF', formula: 'IF([呼入接通次数]=0,0,[20秒接通次数]/[呼入接通次数])' },
  { fdId: F.PH_AVG_DURATION, name: '平均通话时长(秒)', alias: 'Avg Call Duration',   fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'fTJfYofoWoUXqegDzMnupyxV', formula: 'if([通话接通次数]=0,0,[通话时长]/[通话接通次数])   ' },
  { fdId: F.PH_SATISFACTION, name: '满意度',         alias: 'Satisfaction Rate',   fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: 'sEVUFmGKrhPwTPexENVuFhUg', formula: 'if([参评工单数]=0,0,[满意评价数]/[参评工单数])' },
  { fdId: F.PH_FCR,         name: '一次性解决率',    alias: 'FCR',                  fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', key: F.PH_FCR, level: 'dataset' },
];
const PH_AGENT_DIM = {
  fdId: F.PH_AGENT, name: '工单当前处理人', alias: 'Agent', fdType: 'STRING', metaType: 'DIM',
  isAggregated: false, calculationType: 'normal', key: 'KRMnUVGvnqVbdEffKhpGiRys',
  level: 'dataset', nameTranslated: 'Agent', zoneId: 'row',
};

async function fetchPhone(dateStr) {
  const filters = [
    mkDateFilter(F.PH_DATE, dateStr, F.PH_DS_ID, CARDS.PHONE, F.PH_DATE_SRC),
    mkTeamFilter(F.PH_TEAM, F.PH_DS_ID, CARDS.PHONE, F.PH_TEAM_SRC),
  ];
  const teamResp = await guandataPost(CARDS.PHONE,
    buildBody([], PH_METRICS, filters, [], 200, '报表', PH_COL));
  const tv = teamValues(teamResp);
  // indices: 0=inbound, 1=inboundAns, 2=ansRate, 3=ans20s, 4=avgDuration, 5=satisfaction, 6=fcr
  const [inbound, , ansRate, ans20s, avgDuration, satisfaction, fcr] = tv;

  const agentResp = await guandataPost(CARDS.PHONE,
    buildBody([PH_AGENT_DIM], PH_METRICS, filters, [], 200, '报表', PH_COL));
  const agents = agentRows(agentResp)
    .filter(({ name }) => CONVERSION_TEAM.has(name))
    .map(({ name, vals }) => ({
      name,
      inbound:      num(vals[0]),
      avgDuration:  secs(vals[4]),
      satisfaction: pct(vals[5]),
    }));

  return {
    team: {
      inbound:      num(inbound),
      ansRate:      pct(ansRate),
      ans20s:       pct(ans20s),
      avgDuration:  secs(avgDuration),
      satisfaction: pct(satisfaction),
      fcr:          pct(fcr),
    },
    agents,
  };
}

// ── 邮件 ──────────────────────────────────────────────────────

// Exact keys from browser cURL (card j4e69d8b9111b4f0a86bfb93)
const EM_COL = [{ name: '度量名', metaType: 'MPH', key: 'VmZwSehqdXATpitHKQGYKjBW', nameTranslated: '度量名', alias: '度量名' }];
const EM_METRICS = [
  { fdId: F.EM_USER_EMAILS,  name: '用户邮件咨询量',   fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', level: 'dataset', formula: 'COUNT([mail_id])',       key: 'dKUBPzQoBJFWYRXZczXIpTKc' },
  { fdId: F.EM_REPLIED,      name: '已回复邮件量',     fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation', level: 'dataset', formula: 'SUM([是否已回复])',    key: 'KCqWmysCPfcXOvuQPIssAdjh' },
  { fdId: F.EM_AVG_RESPONSE, name: '邮件平均回复时长', fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation',                                                     key: 'eOiGtwNJhsJJkzgBkCwoYMCM' },
  { fdId: F.EM_SLA_30MIN,    name: '30min回复率',     fdType: 'DOUBLE', metaType: 'METRIC', isAggregated: true, calculationType: 'aggregation',                                                     key: 'OEiGvisdqsIwaKkFwiMUIDEk' },
];
const EM_AGENT_DIM = {
  fdId: F.EM_AGENT, name: 'reply_sid_nick', fdType: 'STRING', metaType: 'DIM',
  isAggregated: false, calculationType: 'normal',
  key: 'YfzfXuShhSiMJXDQASvgDOSB', nameTranslated: 'reply_sid_nick', alias: 'reply_sid_nick',
};

async function fetchEmail(dateStr) {
  // Browser uses account_mail IN filter (not team name), plus date as top-level BT filter
  const filters = [
    {
      name: 'account_mail', fdId: F.EM_MAIL_FDID, key: F.EM_MAIL_FDID, fdType: 'STRING',
      filterType: 'IN', filterValue: ['ca@us.moomoo.com', 'cs@us.moomoo.com', 'pcs@us.moomoo.com', 'support@moomoocrypto.com'],
      dsId: F.EM_DS_ID, cdId: CARDS.EMAIL, sourceCdId: F.EM_MAIL_SRC,
    },
    {
      name: 'consult_time_date', fdId: F.EM_DATE, key: F.EM_DATE_KEY, fdType: 'STRING',
      filterType: 'BT', filterValue: [dateStr, dateStr], displayValue: [dateStr, dateStr],
      dsId: F.EM_DS_ID, cdId: CARDS.EMAIL,
    },
    {
      name: 'reply_sid_nick', fdId: F.EM_AGENT, key: F.EM_AGENT, fdType: 'STRING',
      filterType: 'IN', filterValue: [...CONVERSION_TEAM],
      dsId: F.EM_DS_ID, cdId: CARDS.EMAIL,
    },
  ];

  const teamResp  = await guandataPost(CARDS.EMAIL,
    buildBody([], EM_METRICS, filters, [], 200, '报表', EM_COL));
  const agentResp = await guandataPost(CARDS.EMAIL,
    buildBody([EM_AGENT_DIM], EM_METRICS, filters, [], 200, '报表', EM_COL));

  const tv = teamValues(teamResp);
  // indices: 0=userEmails, 1=replied, 2=avgResponse, 3=sla30min

  return {
    team: {
      userEmails: num(tv[0]),
      replied:    num(tv[1]),
      sla30min:   pct(tv[3]),
    },
    agents: agentRows(agentResp)
      .filter(({ name }) => CONVERSION_TEAM.has(name))
      .map(({ name, vals }) => ({
        name,
        tickets:  num(vals[1]),
        sla30min: pct(vals[3]),
      })),
  };
}

// Exact keys from browser cURL (card i962341c6f44c422f8eb998e)
// Browser puts group in ROW (not as filter) and date as top-level BT filter
const SLA_COL = [{ name: '度量名', metaType: 'MPH', key: 'FnxPGCkCZRyXHnArJZKFOXqm' }];
const SLA_METRICS = [
  { fdId: F.SLA_RATE, name: 'SLA总体达标率', alias: 'Overall SLA Completion Rate', fdType: 'DOUBLE',
    metaType: 'METRIC', formula: '[总体达标工单数]/[总工单数]', isAggregated: true,
    calculationType: 'aggregation', key: 'FsbIuFAhnTmpURgSYvbTzPJz' },
];
const SLA_GROUP_DIM = {
  fdId: F.SLA_GROUP, name: '客服组', alias: 'Group', fdType: 'STRING', metaType: 'DIM',
  isAggregated: false, calculationType: 'normal',
  key: 'KvalRvwUsqCbZyitvByOcYYc', level: 'dataset', nameTranslated: 'Group',
};

async function fetchSLA(dateStr) {
  const filters = [
    { name: '工单创建日期', fdId: F.SLA_DATE, dsId: F.SLA_DS_ID, cdId: CARDS.SLA,
      fdType: 'STRING', filterType: 'BT', originFilterType: 'BT',
      sourceCdId: F.SLA_DATE_SRC,
      filterValue: [dateStr, dateStr], displayValue: [dateStr, dateStr] },
  ];
  const resp = await guandataPost(CARDS.SLA,
    buildBody([SLA_GROUP_DIM], SLA_METRICS, filters, [], 200, 'SLA Report (ET)', SLA_COL));
  // Response has one row per group — find "conversion CS team"
  const rows = agentRows(resp);
  const csRow = rows.find(r => r.name === 'conversion CS team');
  return { overallSLA: csRow ? pct(csRow.vals[0]) : '-' };
}

// ── 外呼 ──────────────────────────────────────────────────────

async function fetchOutbound(dateStr) {
  const { start_at, end_at, t2 } = getOutboundWindow(dateStr);
  const d0 = etDateToYYYYMMDD(dateStr);
  const d1 = etDateToYYYYMMDD(t2);

  // Leads (individual breakdown)
  const leadsResp = await uscmGet('/api/am/us/statistics/marketing-details', {
    start_at: String(start_at),
    end_at:   String(end_at),
  });

  // PC — team total, per-staff, and month-to-date
  const monthStart = d0.slice(0, 6) + '01';
  const [pcResp, pcStaffResp, pcMonthResp] = await Promise.all([
    uscmGet('/api/am/us/overseas-performance/total-stats', { start_date: d0, end_date: d1, area: 'US' }),
    uscmGet('/api/am/us/overseas-performance/staff-stats',  { start_date: d0, end_date: d1, area: 'US', role: '1' }),
    monthStart !== d0
      ? uscmGet('/api/am/us/overseas-performance/total-stats', { start_date: monthStart, end_date: d0, area: 'US' })
      : null,
  ]);

  // Parse leads — aggregate across dates, build staff_id → name lookup
  const leadsArr = leadsResp?.data || [];
  const staffIdMap = new Map();
  const byStaff = new Map();
  for (const row of leadsArr) {
    if (row.staff_id) staffIdMap.set(row.staff_id, { staff_name: row.staff_name, display_name: row.display_name || row.staff_name });
    if (!OUTBOUND_STAFF.has(row.staff_name)) continue;
    const key = row.staff_name;
    if (!byStaff.has(key)) {
      byStaff.set(key, { name: row.display_name || row.staff_name,
        clue_distributed: 0, clue_followed: 0, clue_effective_called: 0, pc: 0 });
    }
    const s = byStaff.get(key);
    s.clue_distributed    += row.clue_distributed    || 0;
    s.clue_followed       += row.clue_followed       || 0;
    s.clue_effective_called += row.clue_effective_called || 0;
  }

  // Merge per-staff PC — calendar date d0 only
  const d0Int = parseInt(d0);
  for (const row of (pcStaffResp?.data?.list || [])) {
    if (!row.staff_id || row.date !== d0Int) continue;
    const info = staffIdMap.get(row.staff_id);
    if (!info || !OUTBOUND_STAFF.has(info.staff_name)) continue;
    if (!byStaff.has(info.staff_name)) {
      byStaff.set(info.staff_name, { name: info.display_name,
        clue_distributed: 0, clue_followed: 0, clue_effective_called: 0, pc: 0 });
    }
    byStaff.get(info.staff_name).pc += row.total_pc || 0;
  }

  const agents = [...byStaff.values()].map(s => ({
    name:           s.name,
    leadsAssigned:  num(s.clue_distributed),
    followCount:    num(s.clue_followed),
    effectiveFollow:num(s.clue_effective_called),
    pc:             num(s.pc),
  }));

  // Parse PC total — calendar date d0 only
  const pcDayRow = (pcResp?.data?.list || []).find(r => r.date === d0Int);
  const pcTotal = pcDayRow?.total_pc ?? 0;

  // Month-to-date PC — sum all days in month response (or reuse daily if 1st of month)
  const monthList = (pcMonthResp ?? pcResp)?.data?.list || [];
  const monthPC = monthList
    .filter(r => r.date > 0 && r.date <= d0Int)
    .reduce((sum, r) => sum + (parseInt(r.total_pc) || 0), 0);

  return {
    team: { totalPC: num(pcTotal), monthPC: num(monthPC) },
    agents,
    activeStaffNames: new Set([...byStaff.entries()].filter(([,v]) => v.clue_followed > 0).map(([k]) => k)),
    _raw: { leadsResp, pcResp },
  };
}

// ──────────────────────────────────────────────────────────────
// HTML GENERATION
// ──────────────────────────────────────────────────────────────
function th(...cols) {
  return '<tr>' + cols.map(c => `<th>${c}</th>`).join('') + '</tr>';
}
function tr(...cells) {
  return '<tr>' + cells.map(c => `<td>${c}</td>`).join('') + '</tr>';
}
function trHighlight(...cells) {
  return '<tr class="team-row">' + cells.map(c => `<td><strong>${c}</strong></td>`).join('') + '</tr>';
}
// Team summary row: label cell normal, value cell bold
function trTeam(label, value, delta = '') {
  return `<tr><td>${label}</td><td><strong style="color:#0a3d62">${value}</strong>${delta}</td></tr>`;
}

// Bilingual label: Chinese on top, English in smaller grey below
function b(zh, en) { return `${zh}<br><span class="en">${en}</span>`; }

// Render a % value with a colored dot and target hint. Green ≥ target, red otherwise.
function withTarget(value, targetPct) {
  if (!value || value === '-') return '-';
  const n = parseFloat(String(value).replace('%', ''));
  if (isNaN(n)) return value;
  const met = n >= targetPct;
  const dot = `<span style="color:${met ? '#4caf50' : '#f44336'};font-size:15px;margin-left:4px;vertical-align:middle">●</span>`;
  const hint = `<span style="font-size:11px;color:#888;display:block;margin-top:2px">目标 ≥${targetPct}%</span>`;
  return `${value}${dot}${hint}`;
}

function table(header, rows) {
  return `<table><thead>${header}</thead><tbody>${rows.join('')}</tbody></table>`;
}

function section(title, content) {
  return `<div class="section"><h2>${title}</h2>${content}</div>`;
}

// ── T-1 comparison helpers ────────────────────────────────────
function getPrevDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const prev = new Date(y, m - 1, d - 1);
  return [prev.getFullYear(), String(prev.getMonth()+1).padStart(2,'0'), String(prev.getDate()).padStart(2,'0')].join('-');
}

function parsePrevDayStats(dateStr) {
  const prevDate = getPrevDate(dateStr);
  const prevFile = path.join(process.env.USERPROFILE || process.env.HOME || '.', `daily_report_${prevDate}.html`);
  try {
    const html = fs.readFileSync(prevFile, 'utf8');
    const vals = [...html.matchAll(/<div class="stat-value">(\d+)<\/div>/g)].map(m => parseInt(m[1]));
    const agentsMatch = html.match(/在岗\s*(\d+)\s*人/);
    return {
      totalT:      vals[0] ?? null,
      avgTickets:  vals[1] ?? null,
      dailyPC:     vals[2] ?? null,
      activeCount: agentsMatch ? parseInt(agentsMatch[1]) : null,
    };
  } catch { return null; }
}

function saveSidecar(dateStr, data) {
  const f = v => { const n = parseFloat(String(v ?? '').replace('%', '')); return isNaN(n) ? null : n; };
  const sidecar = {
    lc: { tickets: f(data.util?.team?.tickets ?? data.liveChat?.team?.tickets), csat: f(data.util?.team?.satisfaction ?? data.liveChat?.team?.satisfaction), fcr: f(data.util?.team?.fcr ?? data.liveChat?.team?.fcr), ans30s: f(data.liveChat?.team?.thirtySecRate) },
    ph: { inbound: f(data.phone?.team?.inbound), ans20s: f(data.phone?.team?.ans20s), csat: f(data.phone?.team?.satisfaction) },
    em: { tickets: f(data.email?.team?.replied), sla: f(data.sla?.overallSLA) },
    ob: { dailyPC: f(data.outbound?.team?.totalPC) },
  };
  try { fs.writeFileSync(path.join(process.env.USERPROFILE || process.env.HOME || '.', `daily_report_${dateStr}.json`), JSON.stringify(sidecar)); } catch {}
}

function loadPrevDayData(dateStr) {
  try { return JSON.parse(fs.readFileSync(path.join(process.env.USERPROFILE || process.env.HOME || '.', `daily_report_${getPrevDate(dateStr)}.json`), 'utf8')); }
  catch { return null; }
}

function smallDelta(currStr, prevNum) {
  if (prevNum == null) return '';
  const curr = parseFloat(String(currStr ?? '').replace('%', ''));
  if (isNaN(curr) || isNaN(prevNum)) return '';
  const diff = curr - prevNum;
  if (Math.abs(diff) < 0.05) return '';
  const color = diff > 0 ? '#4caf50' : '#f44336';
  const arrow = diff > 0 ? '▲' : '▼';
  const abs = Math.abs(diff);
  const fmt = abs < 1 ? abs.toFixed(1) : Math.round(abs);
  return ` <span style="font-size:11px;color:${color};font-weight:400">${arrow}${fmt}</span>`;
}

function formatDelta(curr, prev) {
  if (prev == null || curr == null) return '';
  const diff = curr - prev;
  if (diff === 0) return '<div style="font-size:11px;color:#aaa;margin-top:3px">— vs T-1</div>';
  const color = diff > 0 ? '#4caf50' : '#f44336';
  const arrow = diff > 0 ? '▲' : '▼';
  return `<div style="font-size:11px;color:${color};margin-top:3px">${arrow} ${Math.abs(diff)} vs T-1</div>`;
}

function generateAlerts(data, prevData, totalT, prevStats) {
  const { liveChat, util, phone, email, sla, outbound } = data;
  const f = v => { const n = parseFloat(String(v ?? '').replace('%', '')); return isNaN(n) ? null : n; };

  const teamIssues = [];
  const checkT = (ch, label, val, target) => {
    const n = f(val);
    if (n != null && n < target) teamIssues.push(`<li><span class="alert-ch">${ch}</span> ${label} <strong>${val}</strong> <span style="color:#f44336">目标 ≥${target}%</span></li>`);
  };
  checkT('在线客服', 'CSAT', util.team.satisfaction ?? liveChat.team.satisfaction, 84);
  checkT('在线客服', 'FCR', util.team.fcr ?? liveChat.team.fcr, 95);
  checkT('在线客服', '30s接通率', liveChat.team.thirtySecRate, 90);
  if (toInt(phone.team.inbound) > 0) {
    checkT('电话', '20s接通率', phone.team.ans20s, 95);
    checkT('电话', 'CSAT', phone.team.satisfaction, 84);
  }
  checkT('邮件', 'Overall SLA', sla.overallSLA, 90);

  const agentIssues = [];
  const checkA = (ch, name, label, val, target) => {
    const n = f(val);
    if (n != null && n < target) agentIssues.push(`<li><span class="alert-ch">${ch}</span> ${name} ${label} <strong>${val}</strong></li>`);
  };
  const utilMap = {}; (util.agents || []).forEach(a => { utilMap[a.name] = a; });
  const lcMap  = {}; (liveChat.agents || []).forEach(a => { lcMap[a.name] = a; });
  [...new Set([...(util.agents||[]).map(a=>a.name), ...(liveChat.agents||[]).map(a=>a.name)])].forEach(name => {
    const u = utilMap[name] || {}; const lc = lcMap[name] || {};
    checkA('LC', name, 'CSAT', u.satisfaction || lc.satisfaction, 84);
    checkA('LC', name, 'FCR',  u.fcr || lc.fcr, 95);
  });
  (email.agents || []).forEach(a => checkA('Email', a.name, 'SLA', a.sla30min, 90));

  const dayChanges = [];
  if (prevData || prevStats) {
    const mkChange = (label, curr, prev) => {
      const c = f(curr); const p = prev;
      if (c == null || p == null || p === 0) return;
      const diff = c - p; const relPct = Math.round(Math.abs(diff / p) * 100);
      if (relPct < 10) return;
      const color = diff > 0 ? '#4caf50' : '#f44336';
      const arrow = diff > 0 ? '▲' : '▼';
      const fmt = Math.abs(diff) < 1 ? Math.abs(diff).toFixed(1) : Math.round(Math.abs(diff));
      dayChanges.push(`<li>${label}: ${p} → ${c} <span style="color:${color}">${arrow}${fmt} (${relPct}%)</span></li>`);
    };
    if (prevStats) mkChange('总工单', totalT, prevStats.totalT);
    if (prevData) {
      mkChange('在线客服 CSAT',  util.team.satisfaction ?? liveChat.team.satisfaction, prevData.lc?.csat);
      mkChange('在线客服 FCR',   util.team.fcr ?? liveChat.team.fcr,                  prevData.lc?.fcr);
      if (toInt(phone.team.inbound) > 0) mkChange('电话 CSAT', phone.team.satisfaction, prevData.ph?.csat);
      mkChange('邮件 SLA',       sla.overallSLA,                                       prevData.em?.sla);
      mkChange('日PC',           outbound.team.totalPC,                                prevData.ob?.dailyPC);
    }
  }

  const ok = (items, emptyMsg) => items.length
    ? `<ul>${items.join('')}</ul>`
    : `<p style="color:#888;font-size:12px;margin:0">${emptyMsg}</p>`;

  return `<div class="alert-grid">
  <div class="alert-block">
    <h3>⚠️ 低于目标指标</h3>
    ${ok(teamIssues, '✅ 团队指标均达标')}
  </div>
  <div class="alert-block">
    <h3>📊 环比变化 (vs T-1)</h3>
    ${ok(dayChanges, prevData ? '— 无显著变化 (±10%以内)' : '（暂无T-1数据）')}
  </div>
  <div class="alert-block">
    <h3>👥 个人关注</h3>
    ${ok(agentIssues, '✅ 个人指标均达标')}
  </div>
</div>`;
}

function generateHTML(data, dateStr, prevStats = null, prevData = null) {
  const { liveChat, util, phone, email, sla, outbound } = data;

  // ── Overview ──────────────────────────────────────────────
  const lcT  = toInt(liveChat.team.tickets);
  const emT  = toInt(email.team.replied);
  const phT  = toInt(phone.team.inbound);
  const totalT = lcT + emT + phT;

  // Active agents = union of Guandata channels (T-day date filter) + outbound leads
  // window (T 19:00 → T+1 16:00 MYT). The leads window captures early-shift agents
  // who only appear in T+1 Guandata data but are in-scope for this day's report.
  // Active = handled at least one inbound ticket (LC/phone/email) OR made outbound calls (clue_followed > 0)
  const activeAgentSet = new Set([
    ...(liveChat.agents || []).map(a => a.name),
    ...(phone.agents || []).map(a => a.name),
    ...(email.agents || []).map(a => a.name),
    ...(outbound.activeStaffNames || []),
  ]);
  const activeCount = activeAgentSet.size;
  const avgTickets = activeCount > 0 ? Math.round(totalT / activeCount) : '-';

  const overviewContent = `
  <div class="stats-grid">
    <div class="stat-card">
      <div class="stat-label">总工单合计<span class="en">Total Tickets</span></div>
      <div class="stat-value">${totalT}</div>
      ${formatDelta(totalT, prevStats?.totalT)}
      <div class="stat-detail">在线客服 ${lcT} &nbsp;·&nbsp; 邮件 ${emT} &nbsp;·&nbsp; 电话 ${phT}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">人均工单<span class="en">Tickets per Agent</span></div>
      <div class="stat-value">${avgTickets}</div>
      ${formatDelta(typeof avgTickets === 'number' ? avgTickets : parseInt(avgTickets), prevStats?.avgTickets)}
      <div class="stat-detail">在岗 ${activeCount} 人${prevStats?.activeCount != null && prevStats.activeCount !== activeCount ? ` <span style="font-size:11px;color:${activeCount > prevStats.activeCount ? '#4caf50' : '#f44336'}">(${activeCount > prevStats.activeCount ? '+' : ''}${activeCount - prevStats.activeCount})</span>` : ''}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">日PC<span class="en">Daily PC</span></div>
      <div class="stat-value">${outbound.team.totalPC}</div>
      ${formatDelta(toInt(outbound.team.totalPC), prevStats?.dailyPC)}
    </div>
    <div class="stat-card">
      <div class="stat-label">月PC合计<span class="en">Month-to-Date PC</span></div>
      <div class="stat-value">${outbound.team.monthPC}</div>
    </div>
  </div>`;

  // ── Live Chat ──────────────────────────────────────────────
  const lcTeamTable = table(
    th(b('指标','Metric'), b('数值','Value')),
    [
      trTeam(b('总工单','Total Tickets'),         util.team.tickets ?? liveChat.team.tickets,       smallDelta(util.team.tickets ?? liveChat.team.tickets, prevData?.lc?.tickets)),
      trTeam(b('工时利用率','Utilization Rate'),   util.team.utilRate),
      trTeam(b('满意度','CSAT'),                  withTarget(util.team.satisfaction ?? liveChat.team.satisfaction, 84), smallDelta(util.team.satisfaction ?? liveChat.team.satisfaction, prevData?.lc?.csat)),
      trTeam(b('一次性解决率','FCR'),              withTarget(util.team.fcr ?? liveChat.team.fcr, 95),                  smallDelta(util.team.fcr ?? liveChat.team.fcr, prevData?.lc?.fcr)),
      trTeam(b('30s接通率','30s Answer Rate'),    withTarget(liveChat.team.thirtySecRate, 90),                         smallDelta(liveChat.team.thirtySecRate, prevData?.lc?.ans30s)),
    ]
  );

  // Build per-agent util map (util card has utilRate, avgHandle)
  const utilMap = {};
  (util.agents || []).forEach(a => { utilMap[a.name] = a; });

  // Merge: util card is primary for utilRate/avgHandle; LC_QUEUE provides tickets + fcr
  const lcTicketsMap = {};
  (liveChat.agents || []).forEach(a => { lcTicketsMap[a.name] = a; });

  // Union of all agent names
  const allAgentNames = [...new Set([
    ...(util.agents || []).map(a => a.name),
    ...(liveChat.agents || []).map(a => a.name),
  ])];

  const lcAgentRows = allAgentNames.flatMap(name => {
    const u = utilMap[name] || {};
    const lc = lcTicketsMap[name] || {};
    const tickets = lc.tickets ?? u.tickets ?? '-';
    if (tickets === '-' || tickets === 0 || tickets === '0') return [];
    return [tr(
      name,
      tickets,
      u.utilRate    || '-',
      u.avgHandle   || lc.avgHandle || '-',
      withTarget(u.satisfaction || lc.satisfaction || '-', 84),
      withTarget(u.fcr         || lc.fcr         || '-', 95),
    )];
  });
  const lcAgentTable = table(
    th(b('客服','Agent'), b('工单量','Tickets'), b('工时利用率','Utilization'), b('平均处理时长','Avg Handle Time'), b('满意度','CSAT'), b('一次性解决率','FCR')),
    lcAgentRows.length ? lcAgentRows : ['<tr><td colspan="6">暂无数据 / No data</td></tr>']
  );

  // ── Phone ──────────────────────────────────────────────────
  const phInbound = toInt(phone.team.inbound);
  const phTeamTable = table(
    th(b('指标','Metric'), b('数值','Value')),
    [
      trTeam(b('呼入量','Inbound Calls'),         phone.team.inbound,                              smallDelta(phone.team.inbound, prevData?.ph?.inbound)),
      trTeam(b('接通率','Answer Rate'),           phone.team.ansRate),
      trTeam(b('20s接通率','20s Answer Rate'),    phInbound > 0 ? withTarget(phone.team.ans20s, 95) : '-',         phInbound > 0 ? smallDelta(phone.team.ans20s, prevData?.ph?.ans20s) : ''),
      trTeam(b('满意度','CSAT'),                  phInbound > 0 ? withTarget(phone.team.satisfaction, 84) : '-',   phInbound > 0 ? smallDelta(phone.team.satisfaction, prevData?.ph?.csat) : ''),
      trTeam(b('一次性解决率','FCR'),              withTarget(phone.team.fcr, 95)),
      trTeam(b('平均通话时长','Avg Call Duration'), phone.team.avgDuration),
    ]
  );
  const phAgentRows = phone.agents.map(a =>
    tr(a.name, a.inbound, a.avgDuration, withTarget(a.satisfaction, 84))
  );
  const phAgentTable = table(
    th(b('客服','Agent'), b('呼入量','Inbound'), b('通话时长','Call Duration'), b('满意度','CSAT')),
    phAgentRows.length ? phAgentRows : ['<tr><td colspan="4">暂无数据 / No data</td></tr>']
  );

  // ── Email ──────────────────────────────────────────────────
  const emTeamTable = table(
    th(b('指标','Metric'), b('数值','Value')),
    [
      trTeam(b('总工单量','Total Tickets'),       email.team.replied,                smallDelta(email.team.replied, prevData?.em?.tickets)),
      trTeam(b('用户邮件量','User Emails'),       email.team.userEmails),
      trTeam(b('已回复量','Replied'),             email.team.replied),
      trTeam('Overall SLA (conversion CS team)', withTarget(sla.overallSLA, 90),   smallDelta(sla.overallSLA, prevData?.em?.sla)),
    ]
  );
  const emAgentRows = email.agents.map(a =>
    tr(a.name, a.tickets, withTarget(a.sla30min, 90))
  );
  const emAgentTable = table(
    th(b('客服','Agent'), b('工单量','Tickets'), b('SLA达标率','SLA Rate')),
    emAgentRows.length ? emAgentRows : ['<tr><td colspan="3">暂无数据 / No data</td></tr>']
  );

  // ── Outbound ───────────────────────────────────────────────
  const obTeamTable = table(
    th(b('指标','Metric'), b('数值','Value')),
    [trTeam('Total PC', outbound.team.totalPC)]
  );
  const obAgentRows = outbound.agents.map(a =>
    tr(a.name, a.leadsAssigned, a.followCount, a.effectiveFollow, a.pc)
  );
  const obAgentTable = table(
    th(b('客服','Agent'), b('Leads分配量','Leads Assigned'), b('跟进量','Follow-ups'), b('有效跟进量','Eff. Follow-ups'), b('Total PC','Total PC')),
    obAgentRows.length ? obAgentRows : ['<tr><td colspan="5">暂无数据 / No data</td></tr>']
  );

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>US CSS Daily Report — ${dateStr}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, "Segoe UI", Arial, sans-serif; background: #f5f7fa; color: #1a1a2e; padding: 24px; }
  h1 { font-size: 22px; font-weight: 700; color: #0a3d62; margin-bottom: 24px; border-bottom: 3px solid #0a3d62; padding-bottom: 10px; }
  h2 { font-size: 16px; font-weight: 700; color: #fff; margin-bottom: 14px; padding: 10px 16px; background: linear-gradient(135deg, #1565c0, #1e88e5); border-radius: 8px; letter-spacing: 0.3px; }
  h3 { font-size: 13px; font-weight: 600; color: #555; margin: 12px 0 6px; text-transform: uppercase; letter-spacing: 0.5px; }
  .section { background: white; border-radius: 10px; padding: 20px; margin-bottom: 20px; box-shadow: 0 1px 4px rgba(0,0,0,.08); }
  .cols { display: grid; grid-template-columns: 260px 1fr; gap: 20px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { background: #f0f4ff; color: #0a3d62; text-align: left; padding: 8px 12px; border-bottom: 2px solid #c0d0f0; white-space: nowrap; }
  td { padding: 7px 12px; border-bottom: 1px solid #eef0f5; }
  tr:hover td { background: #f8f9ff; }
  .team-row td { font-weight: 600; background: #f0f4ff; }
  .meta { font-size: 11px; color: #888; margin-top: 4px; }
  .en { font-size: 11px; color: #888; font-weight: 400; }
  .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }
  .stat-card { background: #fff; border: 1px solid #e0e8f5; border-radius: 10px; padding: 20px 22px 16px; display: flex; flex-direction: column; gap: 6px; box-shadow: 0 2px 8px rgba(21,101,192,.08); position: relative; overflow: hidden; }
  .stat-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 4px; background: linear-gradient(90deg, #1565c0, #42a5f5); }
  .stat-label { font-size: 13px; font-weight: 600; color: #0a3d62; line-height: 1.3; }
  .stat-label .en { display: block; font-size: 11px; font-weight: 400; color: #7a90b0; margin-top: 1px; }
  .stat-value { font-size: 38px; font-weight: 700; color: #1565c0; line-height: 1.1; margin-top: 2px; }
  .stat-detail { font-size: 11.5px; color: #6a80a0; margin-top: 4px; padding-top: 8px; border-top: 1px solid #eef2f8; }
  .team-panel { background: #f0f4ff; border-radius: 10px; padding: 14px 16px; }
  .team-panel h3 { color: #0a3d62; }
  .alert-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
  .alert-block { background: #f8f9ff; border-radius: 8px; padding: 14px 16px; border: 1px solid #e0e8f5; }
  .alert-block h3 { font-size: 13px; font-weight: 600; color: #0a3d62; margin-bottom: 10px; text-transform: none; letter-spacing: 0; }
  .alert-block ul { list-style: none; margin: 0; padding: 0; }
  .alert-block li { font-size: 13px; padding: 5px 0; border-bottom: 1px solid #eef0f5; line-height: 1.4; }
  .alert-block li:last-child { border-bottom: none; }
  .alert-ch { display: inline-block; font-size: 10px; color: #fff; background: #1565c0; border-radius: 3px; padding: 1px 5px; margin-right: 4px; vertical-align: middle; }
  @media (max-width: 700px) { .cols { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<h1>US CSS Daily Report &nbsp;—&nbsp; ${dateStr}</h1>

${section('总览 Overview', overviewContent)}

${section('分析与提醒 Analysis & Alerts', generateAlerts(data, prevData, totalT, prevStats))}

${section('在线客服 Live Chat', `
  <div class="cols">
    <div class="team-panel"><h3>Team Summary</h3>${lcTeamTable}</div>
    <div><h3>Individual Breakdown</h3>${lcAgentTable}</div>
  </div>
`)}

${phInbound > 0 ? section('电话 Phone', `
  <div class="cols">
    <div class="team-panel"><h3>Team Summary</h3>${phTeamTable}</div>
    <div><h3>Individual Breakdown</h3>${phAgentTable}</div>
  </div>
`) : ''}

${section('邮件 Email', `
  <div class="cols">
    <div class="team-panel"><h3>Team Summary</h3>${emTeamTable}</div>
    <div><h3>Individual Breakdown</h3>${emAgentTable}</div>
  </div>
`)}

${section('外呼 Outbound', `
  <div class="cols">
    <div class="team-panel"><h3>Team Summary</h3>${obTeamTable}</div>
    <div><h3>Individual Breakdown</h3>${obAgentTable}</div>
  </div>
`)}

<p class="meta">Generated ${new Date().toISOString()} &nbsp;|&nbsp; Date: ${dateStr} (US Eastern)</p>
</body>
</html>`;
}

// ──────────────────────────────────────────────────────────────
// MAIN
// ──────────────────────────────────────────────────────────────
async function main() {
  if (DISCOVER) {
    await runDiscover();
    return;
  }

  const dateStr = getEasternDate(0);
  console.log(`Generating report for ${dateStr} …`);

  const [liveChat, util, phone, email, sla, outbound] = await Promise.allSettled([
    fetchLiveChatQueue(dateStr),
    fetchLiveChatUtil(dateStr),
    fetchPhone(dateStr),
    fetchEmail(dateStr),
    fetchSLA(dateStr),
    fetchOutbound(dateStr),
  ]);

  function unwrap(result, label) {
    if (result.status === 'fulfilled') return result.value;
    console.error(`[ERROR] ${label}: ${result.reason?.message || result.reason}`);
    return null;
  }

  const data = {
    liveChat: unwrap(liveChat, '在线客服') || { team: {}, agents: [] },
    util:     unwrap(util,     '工时利用率') || { team: { utilRate: '-' }, agents: [] },
    phone:    unwrap(phone,    '电话') || { team: {}, agents: [] },
    email:    unwrap(email,    '邮件') || { team: {}, agents: [] },
    sla:      unwrap(sla,      'SLA') || { overallSLA: '-' },
    outbound: unwrap(outbound, '外呼') || { team: { totalPC: '-' }, agents: [] },
  };

  const prevStats = parsePrevDayStats(dateStr);
  const prevData  = loadPrevDayData(dateStr);
  const html    = generateHTML(data, dateStr, prevStats, prevData);
  const outFile = outArg || path.join(
    process.env.USERPROFILE || process.env.HOME || '.',
    `daily_report_${dateStr}.html`
  );
  fs.writeFileSync(outFile, html, 'utf8');
  saveSidecar(dateStr, data);
  console.log(`Report saved: ${outFile}`);

  // Print any raw outbound response for debugging the unknown structure
  if (data.outbound?._raw) {
    console.log('\n[DEBUG] Outbound raw responses:');
    console.log('  leads:', JSON.stringify(data.outbound._raw.leadsResp).slice(0, 500));
    console.log('  pc:   ', JSON.stringify(data.outbound._raw.pcResp).slice(0, 500));
  }
}

main().catch(e => { console.error(e); process.exit(1); });
