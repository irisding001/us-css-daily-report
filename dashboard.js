#!/usr/bin/env node
'use strict';
/**
 * US CSS Daily Dashboard Server
 *
 * Usage:
 *   node dashboard.js [--port 3001]
 *
 * Reads DATA_COOKIE, USCM_COOKIE, USCM_CSRF from .env in same directory.
 * Opens http://localhost:3001 in your browser.
 */

const http  = require('http');
const https = require('https');
const path  = require('path');
const fs    = require('fs');

// ── Load .env (tries local dir, then weekly-report sibling dir) ─
(function loadEnv() {
  const candidates = [
    path.join(__dirname, '.env'),
    path.join(__dirname, '..', 'US-CCS-weekly-report', '.env'),
  ];
  for (const p of candidates) {
    try {
      const raw = fs.readFileSync(p, 'utf8');
      for (const line of raw.split('\n')) {
        const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*?)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
      }
      console.log(`[dashboard] Loaded credentials from ${p}`);
      break;
    } catch {}
  }
})();

const DATA_COOKIE = process.env.DATA_COOKIE || '';
const USCM_COOKIE = process.env.USCM_COOKIE || '';
const USCM_CSRF   = process.env.USCM_CSRF   || '';
const portArg = process.argv.find(a => a.startsWith('--port'));
const PORT = process.env.PORT ||
  (portArg
    ? parseInt(portArg.includes('=') ? portArg.split('=')[1] : process.argv[process.argv.indexOf(portArg) + 1])
    : 3001);

if (!DATA_COOKIE) { console.error('[dashboard] Missing DATA_COOKIE in .env'); process.exit(1); }
if (!USCM_COOKIE) { console.error('[dashboard] Missing USCM_COOKIE in .env'); process.exit(1); }
if (!USCM_CSRF)   { console.error('[dashboard] Missing USCM_CSRF in .env');   process.exit(1); }

// ── Card IDs / Field IDs (mirrored from run.js) ────────────────
const CARDS = {
  LC_QUEUE: 'n897ad21677424c66af5aad8',
  LC_UTIL:  'u6b720a2a07f246b8ba5ed1c',
  PHONE:    'p387a9f31ddc842f89a058eb',
  EMAIL:    'j4e69d8b9111b4f0a86bfb93',
  SLA:      'i962341c6f44c422f8eb998e',
};
const CARD_VPARAMS = {
  [CARDS.LC_QUEUE]: 'TFUsDZAqXcxCwqCzQlvZIQRT',
  [CARDS.LC_UTIL]:  'SYRdxWeqRlzviTWngneskcEk',
  [CARDS.PHONE]:    'LoZeFSbcPCYrMOEKfCEenGqH',
  [CARDS.EMAIL]:    'rwBQAsirGzsCMpndPwUVKhzL',
  [CARDS.SLA]:      'ZedMDVjfQRBbjcfVycpPIPMU',
};
const F = {
  LC_DS_ID:'nf8f5724ebd214f34acee5b9', LC_DATE:'mc52e5dd1696f423fb044d75', LC_DATE_SRC:'ca5946493505349b2affa651',
  LC_AGENT:'h72cb4ce7e104450f91d1e5e', LC_TICKETS:'x50bcef02b3094ef5a4ca0ea',
  LC_SATISFACTION:'sb3b0e1bd578a4e4988755db', LC_FCR:'c6b9180b9f9124ba188422d1',
  LC_AVG_HANDLE:'w7343a0c716d74713a3a2405', LC_WAIT_LT10S:'g31afcde8d37f4d89ad6a431',
  LC_WAIT_10_30S:'n3d8d83a692774ce183d115d', LC_HANDLED:'j79364566a12d401bb07c051',
  UTIL_DS_ID:'uf6c3c53584b241159e036d0', UTIL_DATE:'n8416996cadd04d679b47a7b',
  UTIL_DATE_SRC:'v05ceb66a37ef4981954bd3a', UTIL_AGENT:'gbb695246ac7e4225bdcb196',
  UTIL_AVG_RATE:'jbc122fe25c7345faa03e604', UTIL_TICKETS:'j1947fb6277a94aff88cdcd1',
  UTIL_SATISFACTION:'sfd577585d5aa45eb92a9992', UTIL_FCR:'ka6172d2698a14be687508f5',
  UTIL_AVG_HANDLE:'h9e28362638df4b52a567c9f',
  PH_DS_ID:'i3c6fe114d95f4ccc880a844', PH_DATE:'qfae26c41f2964547871e5ba',
  PH_DATE_SRC:'ieacb98abc3fc4de8ae08f34', PH_AGENT:'p7d3c93d1eb174d4f96bc76e',
  PH_TEAM:'ff8cb357f0deb43d0859a12d', PH_TEAM_SRC:'r997dac1f3ce444979ac5c33',
  PH_INBOUND:'p2ce6a8b8539841eba1f84ba', PH_INBOUND_ANS:'p2433451518d946fa8d225eb',
  PH_ANS_RATE:'k84d8e5b7de3f4517bc1a6fa', PH_ANS_20S:'r40befee07d7e40cc8e5c7e1',
  PH_AVG_DURATION:'oeea9eb407aac479e800b2db', PH_SATISFACTION:'p707c367d6d764d11ad80ba8', PH_FCR:'vda0f4bd895494a3f98f3eea',
  EM_DS_ID:'j4dbefb8670a149afbd8a960', EM_DATE:'ibf197b7482b3471a9d30074',
  EM_DATE_KEY:'kLBKZbzGDhkvhCPMHpkaRSOH', EM_MAIL_FDID:'g678165f34aa0418b89dbb92',
  EM_MAIL_SRC:'o9e26b4da81cf441cac822d2', EM_AGENT:'sd76cc38f77ca4c1eb7bcf76',
  EM_USER_EMAILS:'xa5915843201d46f88ae30c1', EM_REPLIED:'kb139048426f1492ea0c428f',
  EM_AVG_RESPONSE:'v801bc3c2e3304ae297fd0c6', EM_SLA_30MIN:'qe5c68f1d93d54660a277994',
  SLA_DS_ID:'d2174168a8dea45f4888422b', SLA_DATE:'u12f2f9a7df6a47ed8314eb1',
  SLA_DATE_SRC:'h0e923271e46f410c9590761', SLA_GROUP:'lb96dba1dbe1d46b1960137d',
  SLA_GROUP_SRC:'i86fbbd22171c40c38de2429', SLA_RATE:'cc8baa4eed88946dea404893',
};
const CONVERSION_TEAM = new Set([
  'jacelynlim','alvinsim','vincentyew','zaydentan','wilsonwong',
  'muhamadfaisal','azamuddin','calventan','jeanliew','whitneylee','terrychen','zyonnleong',
]);
const TEAM = 'conversion CS team';

// ── HTTP helpers ───────────────────────────────────────────────
function httpsReq(options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString();
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function guandataPost(cardId, bodyObj) {
  const v = CARD_VPARAMS[cardId] || 'kQdbjGiERwJqhUiwlPPIjNPc';
  const bodyStr = JSON.stringify(bodyObj);
  const res = await httpsReq({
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
  if (res.status !== 200) throw new Error(`Card ${cardId}: HTTP ${res.status}`);
  return res.body;
}

async function uscmGet(urlPath, params) {
  const qs = new URLSearchParams(params).toString();
  const res = await httpsReq({
    hostname: 'uscm.futuoa.com',
    path: `${urlPath}?${qs}`,
    method: 'GET',
    headers: {
      'futu-csrf-token': USCM_CSRF,
      'x-csrf-token': USCM_CSRF,
      'x-requested-with': 'XMLHttpRequest',
      'Cookie': USCM_COOKIE,
    },
  });
  if (res.status !== 200) throw new Error(`uscm ${urlPath}: HTTP ${res.status}`);
  const body = res.body;
  const code = body?.code ?? body?.retcode;
  if (code && code !== 0) throw new Error(`uscm error ${code}: ${body?.message ?? body?.retmsg ?? ''}`);
  return body;
}

// ── Query builders ─────────────────────────────────────────────
const COL      = [{ name:'度量名',  metaType:'MPH', key:'aWxMeJMiFiCjdaGrpBLNOyjG', nameTranslated:'度量名',  alias:'度量名'  }];
const UTIL_COL = [{ name:'度量名',  metaType:'MPH', key:'vlNIWVyinehsaEqmJfRCDELe', nameTranslated:'度量名',  alias:'度量名'  }];
const PH_COL   = [{ name:'Metric Name', metaType:'MPH', key:'mLXLaiHOLIjNBXSnfhTWjCLH', nameTranslated:'Metric Name', alias:'Metric Name' }];
const EM_COL   = [{ name:'度量名',  metaType:'MPH', key:'VmZwSehqdXATpitHKQGYKjBW', nameTranslated:'度量名',  alias:'度量名'  }];
const SLA_COL  = [{ name:'度量名',  metaType:'MPH', key:'FnxPGCkCZRyXHnArJZKFOXqm', nameTranslated:'度量名',  alias:'度量名'  }];

function randId() {
  const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({length:24}, () => c[Math.floor(Math.random()*c.length)]).join('');
}
function mkMetric(fdId, name, extra={}) {
  return { fdId, name, fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', level:'dataset', key:fdId, ...extra };
}
function mkDateFilter(fdId, dateStr, dsId, cdId, sourceCdId) {
  const f = { name:'date', fdId, key:fdId, fdType:'STRING', filterType:'BT', originFilterType:'BT',
    filterValue:[dateStr,dateStr], displayValue:[dateStr,dateStr] };
  if (dsId)       f.dsId = dsId;
  if (cdId)       f.cdId = cdId;
  if (sourceCdId) f.sourceCdId = sourceCdId;
  return f;
}
function mkTeamFilter(fdId, dsId, cdId, sourceCdId) {
  const f = { name:'客服组', fdId, key:fdId, fdType:'STRING', filterType:'IN', filterValue:[TEAM], level:'dataset', filterLevel:'DETAIL' };
  if (dsId)       f.dsId = dsId;
  if (cdId)       f.cdId = cdId;
  if (sourceCdId) f.sourceCdId = sourceCdId;
  return f;
}
function buildBody(row, metrics, filters, col=null, limit=500, name='') {
  const column = col || COL;
  return {
    offset:0, limit, filters,
    zoneFilter:{ zoneData:{ row, column, metric:metrics, sorting:[] } },
    treeFilters:[], dynamicParams:[], dynamicFieldFilters:[],
    combinationFilters:[], layerTreeFilters:[],
    headerSortings:null, rowExpand:null, sorting:[],
    name, taskRequestId:randId(),
  };
}

// ── Response parsers ───────────────────────────────────────────
function teamValues(resp) {
  const rows = resp?.response?.chartMain?.data || [];
  if (!rows.length) return [];
  return rows[0].map(c => c?.v ?? null);
}
function agentRows(resp) {
  const data    = resp?.response?.chartMain?.data || [];
  const rowVals = resp?.response?.chartMain?.row?.values || [];
  return data.map((row, i) => ({
    name: rowVals[i]?.[0]?.title ?? rowVals[i]?.[0]?.dvt ?? '',
    vals: row.map(c => c?.v ?? null),
  }));
}
function pct(v)    { if (v == null) return null; const n = parseFloat(v); return isNaN(n) ? null : +(n * 100).toFixed(1); }
function pctSat(v) { if (v == null || v === 0) return null; return pct(v); }
function num(v, dec=0) {
  if (v == null) return null;
  const n = parseFloat(v);
  if (isNaN(n)) return null;
  return dec > 0 ? +n.toFixed(dec) : Math.round(n);
}
function secsToStr(v) {
  if (v == null) return null;
  const s = Math.round(v); const m = Math.floor(s/60); const sec = s%60;
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

// ── Data fetchers ──────────────────────────────────────────────

const LC_METRICS = [
  { fdId:F.LC_TICKETS,      name:'工单总数',  fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'uSnzSWmrcKEACbnkFiruihTG', level:'dataset', formula:'count(distinct [工单号])' },
  { fdId:F.LC_AVG_HANDLE,   name:'平均处理时长', fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'FTpDNwLIbnUnBEUNekqockre', level:'dataset', formula:'sum([工单处理时长]) / count(distinct [工单号])' },
  { fdId:F.LC_SATISFACTION, name:'满意度',    fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'fYmoBOBuySUEyprwTzYIcBuf', formula:'([有满意度评价的工单数]-[不满意的工单数])/[有满意度评价的工单数]' },
  { fdId:F.LC_WAIT_LT10S,   name:'等待<10s', fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'GRoTaWulFUwFhMjyIFAzTNuX', level:'dataset', formula:'sum(case when [排队时长] <10 then 1 else 0 end)' },
  { fdId:F.LC_WAIT_10_30S,  name:'等待10-30s',fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'cUFIdczQJkPXSqHaGzsrHUJm', level:'dataset', formula:'sum(case when [排队时长] >= 10 and [排队时长] < 30 then 1 else 0 end)' },
  { fdId:F.LC_FCR, name:'FCR', fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'kttbSFAuVLufGtbItCijyWfh', level:'dataset', formula:'sum(case when [是否一次解决] = 1 then 1 else 0 end) / count(distinct [工单号])' },
];
const LC_AGENT_DIM = { fdId:F.LC_AGENT, name:'接待客服名字-英', fdType:'STRING', metaType:'DIM',
  isAggregated:false, calculationType:'normal', key:'ixmnrrBevwuFxxsLStkcEqIv', level:'dataset',
  nameTranslated:'接待客服名字-英', alias:'接待客服名字-英', zoneId:'row' };
const UTIL_METRICS = [
  mkMetric(F.UTIL_TICKETS, '工单总数'),
  { fdId:F.UTIL_AVG_RATE, name:'平均工时利用率', fdType:'DOUBLE', metaType:'METRIC', isAggregated:true,
    calculationType:'aggregation', level:'dataset',
    formula:'(sum([进线总时长-秒])+sum([仅转接时长-秒]))/sum([签入时长-秒])', key:'ibffrLdxrVFLtKAiZtTxvSQq' },
  mkMetric(F.UTIL_SATISFACTION, '满意度'),
  mkMetric(F.UTIL_FCR, '一次性解决率'),
  mkMetric(F.UTIL_AVG_HANDLE, '平均工单处理时长'),
];
const UTIL_AGENT_DIM = { fdId:F.UTIL_AGENT, name:'客服飞书姓名', fdType:'STRING', metaType:'DIM',
  isAggregated:false, calculationType:'normal',
  formula:'[客服英文名字]（[客服名字]）', key:'TrgbQJmmbOViDfZrRlyiHZdk',
  nameTranslated:'客服飞书姓名', alias:'客服飞书姓名' };

async function fetchLC(dateStr) {
  const dateFilter  = mkDateFilter(F.LC_DATE, dateStr, F.LC_DS_ID, CARDS.LC_QUEUE, F.LC_DATE_SRC);
  const agentFilter = { name:'接待客服名字-英', fdId:F.LC_AGENT, key:F.LC_AGENT, fdType:'STRING',
    filterType:'IN', filterValue:[...CONVERSION_TEAM], dsId:F.LC_DS_ID, cdId:CARDS.LC_QUEUE };

  const [teamResp, utilAgentResp] = await Promise.all([
    guandataPost(CARDS.LC_QUEUE, buildBody([], LC_METRICS, [dateFilter, agentFilter], null, 500, '在线咨询数据')),
    guandataPost(CARDS.LC_UTIL,  buildBody([UTIL_AGENT_DIM], UTIL_METRICS, [mkDateFilter(F.UTIL_DATE, dateStr, F.UTIL_DS_ID, CARDS.LC_UTIL, F.UTIL_DATE_SRC)], UTIL_COL, 200, '报表')),
  ]);

  const tv = teamValues(teamResp);
  const [tickets,,satisfaction,waitLt10,wait1030,fcr] = tv;
  const thirtySecRate = (tickets > 0) ? (waitLt10 + wait1030) / tickets : null;

  const rawAgents = agentRows(utilAgentResp)
    .map(({name, vals}) => ({
      name: name.split('（')[0].trim(),
      tickets: vals[0], utilRate: vals[1] != null ? parseFloat(vals[1]) : null,
      satisfaction: vals[2], fcr: vals[3], avgHandle: vals[4],
    }))
    .filter(a => CONVERSION_TEAM.has(a.name));

  const utilRates = rawAgents.filter(a => a.utilRate != null).map(a => a.utilRate);
  const teamUtil  = utilRates.length ? utilRates.reduce((s,v) => s+v, 0) / utilRates.length : null;

  return {
    team: { tickets:num(tickets), satisfaction:pctSat(satisfaction), fcr:pct(fcr), thirtySecRate:pct(thirtySecRate), utilRate:pct(teamUtil) },
    agents: rawAgents.map(a => ({
      name: a.name,
      tickets: num(a.tickets), utilRate: pct(a.utilRate),
      satisfaction: pctSat(a.satisfaction), fcr: pct(a.fcr), avgHandle: num(a.avgHandle, 1),
    })),
  };
}

const PH_METRICS = [
  { fdId:F.PH_INBOUND,     name:'呼入次数',   fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'PwgzucMKxoMepllEapqRdkPf', level:'dataset', formula:'COUNT(DISTINCT(IF([通话类型]=2,[Call ID],null)))' },
  { fdId:F.PH_INBOUND_ANS, name:'呼入接通次数', fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'OkeTTQouVpmhfpHwRrUkFPcs', level:'dataset', formula:'COUNT(DISTINCT(IF([通话类型]=2 and [通话应答时间]!=0,[Call ID],null)))' },
  { fdId:F.PH_ANS_RATE,    name:'接通率',      fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'LQmMlDGZOkFCvQGILoXaKIJH', formula:'IF([呼入次数]=0,0,[呼入接通次数]/[呼入次数])' },
  { fdId:F.PH_ANS_20S,     name:'20秒接通率',  fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'AWKYHAkGNBfQuZWyiWQhuvHF', formula:'IF([呼入接通次数]=0,0,[20秒接通次数]/[呼入接通次数])' },
  { fdId:F.PH_AVG_DURATION,name:'平均通话时长', fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'fTJfYofoWoUXqegDzMnupyxV', formula:'if([通话接通次数]=0,0,[通话时长]/[通话接通次数])' },
  { fdId:F.PH_SATISFACTION,name:'满意度',      fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'sEVUFmGKrhPwTPexENVuFhUg', formula:'if([参评工单数]=0,0,[满意评价数]/[参评工单数])' },
  { fdId:F.PH_FCR,         name:'FCR',        fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:F.PH_FCR, level:'dataset' },
];
const PH_AGENT_DIM = { fdId:F.PH_AGENT, name:'工单当前处理人', alias:'Agent', fdType:'STRING', metaType:'DIM',
  isAggregated:false, calculationType:'normal', key:'KRMnUVGvnqVbdEffKhpGiRys', level:'dataset',
  nameTranslated:'Agent', zoneId:'row' };

async function fetchPhone(dateStr) {
  const filters = [
    mkDateFilter(F.PH_DATE, dateStr, F.PH_DS_ID, CARDS.PHONE, F.PH_DATE_SRC),
    mkTeamFilter(F.PH_TEAM, F.PH_DS_ID, CARDS.PHONE, F.PH_TEAM_SRC),
  ];
  const [teamResp, agentResp] = await Promise.all([
    guandataPost(CARDS.PHONE, buildBody([], PH_METRICS, filters, PH_COL)),
    guandataPost(CARDS.PHONE, buildBody([PH_AGENT_DIM], PH_METRICS, filters, PH_COL)),
  ]);
  const tv = teamValues(teamResp);
  const [inbound,,ansRate,ans20s,avgDuration,satisfaction,fcr] = tv;
  return {
    team: { inbound:num(inbound), ansRate:pct(ansRate), ans20s:pct(ans20s), avgDuration:secsToStr(avgDuration), satisfaction:pctSat(satisfaction), fcr:pct(fcr) },
    agents: agentRows(agentResp)
      .filter(({name}) => CONVERSION_TEAM.has(name))
      .filter(({vals}) => (vals[0] ?? 0) > 0)
      .map(({name, vals}) => ({ name, inbound:num(vals[0]), avgDuration:secsToStr(vals[4]), satisfaction:pctSat(vals[5]), fcr:pct(vals[6]) })),
  };
}

const EM_METRICS = [
  { fdId:F.EM_USER_EMAILS, name:'用户邮件咨询量', fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', level:'dataset', formula:'COUNT([mail_id])', key:'dKUBPzQoBJFWYRXZczXIpTKc' },
  { fdId:F.EM_REPLIED,     name:'已回复邮件量',   fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', level:'dataset', formula:'SUM([是否已回复])', key:'KCqWmysCPfcXOvuQPIssAdjh' },
  { fdId:F.EM_SLA_30MIN,   name:'30min回复率',   fdType:'DOUBLE', metaType:'METRIC', isAggregated:true, calculationType:'aggregation', key:'OEiGvisdqsIwaKkFwiMUIDEk' },
];
const EM_AGENT_DIM = { fdId:F.EM_AGENT, name:'reply_sid_nick', fdType:'STRING', metaType:'DIM',
  isAggregated:false, calculationType:'normal', key:'YfzfXuShhSiMJXDQASvgDOSB',
  nameTranslated:'reply_sid_nick', alias:'reply_sid_nick' };

async function fetchEmail(dateStr) {
  const filters = [
    { name:'account_mail', fdId:F.EM_MAIL_FDID, key:F.EM_MAIL_FDID, fdType:'STRING', filterType:'IN',
      filterValue:['ca@us.moomoo.com','cs@us.moomoo.com','pcs@us.moomoo.com','support@moomoocrypto.com'],
      dsId:F.EM_DS_ID, cdId:CARDS.EMAIL, sourceCdId:F.EM_MAIL_SRC },
    { name:'consult_time_date', fdId:F.EM_DATE, key:F.EM_DATE_KEY, fdType:'STRING', filterType:'BT',
      filterValue:[dateStr,dateStr], displayValue:[dateStr,dateStr], dsId:F.EM_DS_ID, cdId:CARDS.EMAIL },
    { name:'reply_sid_nick', fdId:F.EM_AGENT, key:F.EM_AGENT, fdType:'STRING', filterType:'IN',
      filterValue:[...CONVERSION_TEAM], dsId:F.EM_DS_ID, cdId:CARDS.EMAIL },
  ];
  const [teamResp, agentResp] = await Promise.all([
    guandataPost(CARDS.EMAIL, buildBody([], EM_METRICS, filters, EM_COL)),
    guandataPost(CARDS.EMAIL, buildBody([EM_AGENT_DIM], EM_METRICS, filters, EM_COL)),
  ]);
  const tv = teamValues(teamResp);
  return {
    team: { userEmails:num(tv[0]), replied:num(tv[1]), sla30min:pct(tv[2]) },
    agents: agentRows(agentResp)
      .filter(({name}) => CONVERSION_TEAM.has(name))
      .filter(({vals}) => (vals[1] ?? 0) > 0)
      .map(({name, vals}) => ({ name, tickets:num(vals[1]), sla30min:pct(vals[2]) })),
  };
}

const SLA_METRICS = [
  { fdId:F.SLA_RATE, name:'SLA总体达标率', fdType:'DOUBLE', metaType:'METRIC',
    formula:'[总体达标工单数]/[总工单数]', isAggregated:true, calculationType:'aggregation', key:'FsbIuFAhnTmpURgSYvbTzPJz' },
];
const SLA_GROUP_DIM = { fdId:F.SLA_GROUP, name:'客服组', alias:'Group', fdType:'STRING', metaType:'DIM',
  isAggregated:false, calculationType:'normal', key:'KvalRvwUsqCbZyitvByOcYYc', level:'dataset', nameTranslated:'Group' };

async function fetchSLA(dateStr) {
  const filters = [{ name:'工单创建日期', fdId:F.SLA_DATE, dsId:F.SLA_DS_ID, cdId:CARDS.SLA,
    fdType:'STRING', filterType:'BT', originFilterType:'BT', sourceCdId:F.SLA_DATE_SRC,
    filterValue:[dateStr,dateStr], displayValue:[dateStr,dateStr] }];
  const resp = await guandataPost(CARDS.SLA, buildBody([SLA_GROUP_DIM], SLA_METRICS, filters, SLA_COL));
  const csRow = agentRows(resp).find(r => r.name === TEAM);
  return { overallSLA: csRow ? pct(csRow.vals[0]) : null };
}

function getOutboundWindow(dateStr) {
  const MYT = 8;
  const toUnix = (d, h) => {
    const [y,m,day] = d.split('-');
    return Math.floor(new Date(`${y}-${m}-${day}T${String(h).padStart(2,'0')}:00:00Z`).getTime()/1000) - MYT*3600;
  };
  const [y,m,d] = dateStr.split('-').map(Number);
  const next = new Date(y,m-1,d+1);
  const t2 = [next.getFullYear(),String(next.getMonth()+1).padStart(2,'0'),String(next.getDate()).padStart(2,'0')].join('-');
  return { start_at:toUnix(dateStr,19), end_at:toUnix(t2,16), t2 };
}

async function fetchOutbound(dateStr) {
  const { start_at, end_at, t2 } = getOutboundWindow(dateStr);
  const d0 = dateStr.replace(/-/g,'');
  const d1 = t2.replace(/-/g,'');
  const [leadsResp, pcResp, pcStaffResp] = await Promise.all([
    uscmGet('/api/am/us/statistics/marketing-details', { start_at:String(start_at), end_at:String(end_at) }),
    uscmGet('/api/am/us/overseas-performance/total-stats', { start_date:d0, end_date:d1, area:'US' }),
    uscmGet('/api/am/us/overseas-performance/staff-stats',  { start_date:d0, end_date:d1, area:'US', role:'1' }),
  ]);

  const staffIdMap = new Map();
  const byStaff = new Map();
  for (const row of (leadsResp?.data || [])) {
    if (row.staff_id) staffIdMap.set(row.staff_id, { staff_name:row.staff_name, display_name:row.display_name||row.staff_name });
    if (!CONVERSION_TEAM.has(row.staff_name)) continue;
    if (!byStaff.has(row.staff_name))
      byStaff.set(row.staff_name, { name:row.display_name||row.staff_name, distributed:0, followed:0, effectiveCalled:0, pc:0 });
    const s = byStaff.get(row.staff_name);
    s.distributed    += row.clue_distributed     || 0;
    s.followed       += row.clue_followed        || 0;
    s.effectiveCalled+= row.clue_effective_called|| 0;
  }
  const d0Int = parseInt(d0);
  for (const row of (pcStaffResp?.data?.list || [])) {
    if (!row.staff_id || row.date !== d0Int) continue;
    const info = staffIdMap.get(row.staff_id);
    if (!info || !CONVERSION_TEAM.has(info.staff_name)) continue;
    if (!byStaff.has(info.staff_name))
      byStaff.set(info.staff_name, { name:info.display_name, distributed:0, followed:0, effectiveCalled:0, pc:0 });
    byStaff.get(info.staff_name).pc += row.total_pc || 0;
  }

  const pcDayRow = (pcResp?.data?.list || []).find(r => r.date === d0Int);
  const totalPC  = pcDayRow?.total_pc ?? 0;

  return {
    team: { totalPC:num(totalPC) },
    agents: [...byStaff.values()].map(s => ({
      name:s.name, distributed:num(s.distributed), followed:num(s.followed),
      effectiveCalled:num(s.effectiveCalled), pc:num(s.pc),
    })),
  };
}

// ── Fetch all data for a date ──────────────────────────────────
async function fetchAll(dateStr) {
  const [lcResult, phoneResult, emailResult, slaResult, obResult] = await Promise.allSettled([
    fetchLC(dateStr),
    fetchPhone(dateStr),
    fetchEmail(dateStr),
    fetchSLA(dateStr),
    fetchOutbound(dateStr),
  ]);
  const unwrap = r => r.status === 'fulfilled' ? r.value : { error: r.reason?.message || 'failed' };
  return {
    date: dateStr,
    lc:       unwrap(lcResult),
    phone:    unwrap(phoneResult),
    email:    unwrap(emailResult),
    sla:      unwrap(slaResult),
    outbound: unwrap(obResult),
  };
}

// ── In-memory cache (per date, TTL 10 min) ─────────────────────
const cache = new Map();
async function getCached(dateStr) {
  const now = Date.now();
  if (cache.has(dateStr)) {
    const { ts, data } = cache.get(dateStr);
    if (now - ts < 10 * 60 * 1000) return data;
  }
  const data = await fetchAll(dateStr);
  cache.set(dateStr, { ts: now, data });
  return data;
}

// ── Date helpers ───────────────────────────────────────────────
function todayBT() {
  const now = new Date();
  const bt  = new Date(now.getTime() + 8 * 3600000);
  return [bt.getUTCFullYear(), String(bt.getUTCMonth()+1).padStart(2,'0'), String(bt.getUTCDate()).padStart(2,'0')].join('-');
}
function prevDate(d) {
  const [y,m,day] = d.split('-').map(Number);
  const p = new Date(y,m-1,day-1);
  return [p.getFullYear(),String(p.getMonth()+1).padStart(2,'0'),String(p.getDate()).padStart(2,'0')].join('-');
}
function nextDate(d) {
  const [y,m,day] = d.split('-').map(Number);
  const n = new Date(y,m-1,day+1);
  return [n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-');
}
function isValidDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }

// ── HTTP server ────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://localhost:${PORT}`);

  if (parsed.pathname === '/api/data') {
    const date = parsed.searchParams.get('date') || todayBT();
    if (!isValidDate(date)) {
      res.writeHead(400, {'Content-Type':'application/json'});
      return res.end(JSON.stringify({error:'invalid date'}));
    }
    res.writeHead(200, {'Content-Type':'application/json','Access-Control-Allow-Origin':'*'});
    try {
      const data = await getCached(date);
      res.end(JSON.stringify(data));
    } catch (e) {
      res.end(JSON.stringify({error: e.message}));
    }
    return;
  }

  // Serve SPA
  res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
  res.end(HTML);
});

server.listen(PORT, () => {
  console.log(`[dashboard] Server running at http://localhost:${PORT}`);
  console.log('[dashboard] Press Ctrl+C to stop.');
  // Try to open browser
  const { exec } = require('child_process');
  const openCmd  = process.platform === 'win32' ? `start http://localhost:${PORT}` : `open http://localhost:${PORT}`;
  exec(openCmd, () => {});
});

// ── Embedded SPA ───────────────────────────────────────────────
const HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>US CSS Daily Dashboard</title>
<style>
:root {
  --blue:   #1456F0;
  --green:  #16a34a;
  --red:    #dc2626;
  --orange: #ea580c;
  --bg:     #f3f6fb;
  --card:   #ffffff;
  --border: #e2e8f0;
  --text:   #1e293b;
  --muted:  #64748b;
  --radius: 10px;
  --shadow: 0 1px 6px rgba(0,0,0,.08);
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: var(--bg); color: var(--text); font-size: 14px; }

/* ── Header ── */
.header { background: #fff; border-bottom: 1px solid var(--border); padding: 0 24px; display: flex; align-items: center; justify-content: space-between; height: 56px; position: sticky; top: 0; z-index: 100; }
.header-title { font-size: 16px; font-weight: 700; color: var(--blue); display: flex; align-items: center; gap: 8px; }
.header-title svg { width: 20px; height: 20px; }
.date-nav { display: flex; align-items: center; gap: 12px; }
.date-nav button { background: none; border: 1px solid var(--border); border-radius: 6px; padding: 5px 12px; cursor: pointer; font-size: 13px; color: var(--text); transition: all .15s; display: flex; align-items: center; gap: 4px; }
.date-nav button:hover { background: var(--bg); border-color: var(--blue); color: var(--blue); }
.date-display { font-weight: 600; font-size: 14px; min-width: 130px; text-align: center; }
.date-input { border: 1px solid var(--border); border-radius: 6px; padding: 5px 8px; font-size: 13px; cursor: pointer; }
.date-input:focus { outline: none; border-color: var(--blue); }
.refresh-btn { background: var(--blue); color: #fff; border: none; border-radius: 6px; padding: 6px 14px; cursor: pointer; font-size: 13px; font-weight: 500; }
.refresh-btn:hover { background: #1246cc; }

/* ── Main layout ── */
.main { max-width: 1280px; margin: 0 auto; padding: 20px 24px; }

/* ── Loading / Error ── */
.overlay { display: flex; align-items: center; justify-content: center; min-height: 400px; flex-direction: column; gap: 12px; color: var(--muted); font-size: 15px; }
.spinner { width: 32px; height: 32px; border: 3px solid var(--border); border-top-color: var(--blue); border-radius: 50%; animation: spin .7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.error-box { background: #fef2f2; border: 1px solid #fca5a5; border-radius: var(--radius); padding: 16px 20px; color: var(--red); }

/* ── KPI Cards ── */
.kpi-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; margin-bottom: 16px; }
.kpi-card { background: var(--card); border-radius: var(--radius); box-shadow: var(--shadow); padding: 16px 18px; border-top: 3px solid var(--border); }
.kpi-card.green { border-top-color: var(--green); }
.kpi-card.red   { border-top-color: var(--red); }
.kpi-card.orange{ border-top-color: var(--orange); }
.kpi-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .5px; margin-bottom: 6px; }
.kpi-value { font-size: 26px; font-weight: 700; line-height: 1.1; }
.kpi-value.green { color: var(--green); }
.kpi-value.red   { color: var(--red); }
.kpi-value.orange{ color: var(--orange); }
.kpi-sub  { font-size: 11px; color: var(--muted); margin-top: 4px; }
.kpi-tag  { display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 999px; margin-top: 6px; }
.kpi-tag.green  { background: #dcfce7; color: var(--green); }
.kpi-tag.red    { background: #fee2e2; color: var(--red); }
.kpi-tag.orange { background: #ffedd5; color: var(--orange); }

/* ── Alert bar ── */
.alert-bar { background: #fffbeb; border: 1px solid #fcd34d; border-radius: var(--radius); padding: 10px 16px; margin-bottom: 16px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.alert-bar.hidden { display: none; }
.alert-title { font-weight: 600; font-size: 12px; color: #92400e; }
.alert-tag { font-size: 12px; background: #fef3c7; color: #92400e; padding: 2px 10px; border-radius: 999px; border: 1px solid #fcd34d; }
.alert-tag.critical { background: #fee2e2; color: var(--red); border-color: #fca5a5; }

/* ── Channel grid ── */
.channel-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; margin-bottom: 16px; }
.channel-card { background: var(--card); border-radius: var(--radius); box-shadow: var(--shadow); overflow: hidden; }
.channel-header { padding: 12px 16px; font-weight: 700; font-size: 13px; display: flex; align-items: center; gap: 6px; border-bottom: 1px solid var(--border); }
.channel-header.lc    { background: #eff6ff; color: #1d4ed8; }
.channel-header.phone { background: #f0fdf4; color: #166534; }
.channel-header.email { background: #fdf4ff; color: #7e22ce; }
.channel-header.ob    { background: #fff7ed; color: #9a3412; }
.channel-body { padding: 12px 16px; }
.metric-row { display: flex; justify-content: space-between; align-items: center; padding: 5px 0; border-bottom: 1px solid #f1f5f9; }
.metric-row:last-child { border-bottom: none; }
.metric-name  { color: var(--muted); font-size: 12px; }
.metric-value { font-weight: 600; font-size: 13px; display: flex; align-items: center; gap: 4px; }
.dot-green { color: var(--green); font-size: 9px; }
.dot-red   { color: var(--red);   font-size: 9px; }
.dot-orange{ color: var(--orange);font-size: 9px; }

/* ── Section / Table ── */
.section { background: var(--card); border-radius: var(--radius); box-shadow: var(--shadow); margin-bottom: 16px; overflow: hidden; }
.section-header { padding: 14px 18px; font-weight: 700; font-size: 14px; border-bottom: 1px solid var(--border); display: flex; align-items: center; gap: 6px; background: #f8fafc; }
.section-body { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { background: #f8fafc; color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .3px; padding: 8px 12px; text-align: center; border-bottom: 1px solid var(--border); white-space: nowrap; }
th.left { text-align: left; }
td { padding: 8px 12px; text-align: center; border-bottom: 1px solid #f1f5f9; }
td.left { text-align: left; }
td.name { font-weight: 500; }
tr:last-child td { border-bottom: none; }
tr.team-total td { background: #f8fafc; font-weight: 700; border-top: 2px solid var(--border); }
td.green { color: var(--green); font-weight: 600; }
td.red   { color: var(--red);   font-weight: 600; }
td.orange{ color: var(--orange);font-weight: 600; }
.en { font-size: 11px; color: var(--muted); font-weight: 400; display: block; }
.na { color: #c0c0c0; }

/* ── Footer ── */
.footer { text-align: center; font-size: 12px; color: var(--muted); padding: 20px 0 32px; }
</style>
</head>
<body>

<div class="header">
  <div class="header-title">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
    US CSS Daily Dashboard
  </div>
  <div class="date-nav">
    <button id="btnPrev">&#8592;</button>
    <input type="date" id="dateInput" class="date-input">
    <button id="btnNext">&#8594;</button>
    <button class="refresh-btn" id="btnRefresh">刷新</button>
  </div>
</div>

<div class="main" id="app">
  <div class="overlay"><div class="spinner"></div><span>Loading...</span></div>
</div>

<script>
const TARGETS = {
  lcUtil:   { warn: 90, fail: 85, label: '在线工时利用率' },
  lcCsat:   { warn: 87, fail: 84, label: '在线满意度 CSAT' },
  lcFcr:    { warn: 97, fail: 95, label: '在线 FCR' },
  lc30s:    { warn: 92, fail: 90, label: '在线30s接通率' },
  phAns:    { warn: 92, fail: 80, label: '电话接通率' },
  phCsat:   { warn: 87, fail: 84, label: '电话满意度' },
  emSla:    { warn: 92, fail: 85, label: '邮件SLA' },
};

function status(val, target) {
  if (val == null || !target) return 'neutral';
  if (val >= target.warn) return 'green';
  if (val >= target.fail) return 'orange';
  return 'red';
}

function fmt(v, suffix='%') {
  if (v == null) return '<span class="na">—</span>';
  return v + suffix;
}
function fmtNum(v) { if (v == null) return '<span class="na">—</span>'; return v; }

function dotClass(val, warn, fail) {
  if (val == null) return '';
  if (val >= warn) return 'dot-green';
  if (val >= fail) return 'dot-orange';
  return 'dot-red';
}
function tdClass(val, warn, fail) {
  if (val == null) return 'na';
  if (val >= warn) return 'green';
  if (val >= fail) return 'orange';
  return 'red';
}

function metricRow(label, valueHtml) {
  return \`<div class="metric-row"><span class="metric-name">\${label}</span><span class="metric-value">\${valueHtml}</span></div>\`;
}

function dot(val, warn, fail) {
  const cls = dotClass(val, warn, fail);
  return cls ? \`<span class="\${cls}">●</span>\` : '';
}

function renderKpiCards(d) {
  const lc = d.lc || {}, ph = d.phone || {}, ob = d.outbound || {};
  const lcT = lc.team || {}, phT = ph.team || {}, obT = ob.team || {};
  const totalTickets = (lcT.tickets||0) + (phT.inbound||0) + (lc.email?.replied||0);

  const cards = [
    {
      label: '总工单<br><span class="en">Total Tickets</span>',
      value: fmtNum((lcT.tickets||0) + (phT.inbound||0)),
      sub: \`在线 \${lcT.tickets||0} · 电话 \${phT.inbound||0}\`,
      cls: 'neutral',
    },
    {
      label: '在线工时利用率<br><span class="en">LC Util Rate</span>',
      value: fmt(lcT.utilRate),
      tag: lcT.utilRate != null ? (lcT.utilRate >= 90 ? '达标' : lcT.utilRate >= 85 ? '偏低' : '未达标') : null,
      cls: status(lcT.utilRate, TARGETS.lcUtil),
    },
    {
      label: '满意度 CSAT<br><span class="en">Team CSAT</span>',
      value: fmt(lcT.satisfaction),
      tag: lcT.satisfaction != null ? (lcT.satisfaction >= 87 ? '达标' : lcT.satisfaction >= 84 ? '偏低' : '未达标') : null,
      cls: status(lcT.satisfaction, TARGETS.lcCsat),
    },
    {
      label: '30s接通率<br><span class="en">30s Answer Rate</span>',
      value: fmt(lcT.thirtySecRate),
      tag: lcT.thirtySecRate != null ? (lcT.thirtySecRate >= 92 ? '达标' : '偏低') : null,
      cls: status(lcT.thirtySecRate, TARGETS.lc30s),
    },
    {
      label: '电话接通率<br><span class="en">Phone Ans. Rate</span>',
      value: fmt(phT.ansRate),
      sub: \`呼入 \${phT.inbound||'—'} 通\`,
      cls: status(phT.ansRate, TARGETS.phAns),
    },
    {
      label: '日度 PC<br><span class="en">Daily PC</span>',
      value: fmtNum(obT.totalPC),
      sub: '外呼转化',
      cls: 'neutral',
    },
  ];
  return \`<div class="kpi-row">\${cards.map(c => \`
    <div class="kpi-card \${c.cls}">
      <div class="kpi-label">\${c.label}</div>
      <div class="kpi-value \${c.cls}">\${c.value}</div>
      \${c.sub ? \`<div class="kpi-sub">\${c.sub}</div>\` : ''}
      \${c.tag ? \`<span class="kpi-tag \${c.cls}">\${c.tag}</span>\` : ''}
    </div>\`).join('')}</div>\`;
}

function renderAlerts(d) {
  const lc = (d.lc||{}).team||{}, ph = (d.phone||{}).team||{};
  const alerts = [];
  if (lc.utilRate   != null && lc.utilRate   < TARGETS.lcUtil.warn) alerts.push({ label:\`在线工时利用率 \${lc.utilRate}% (目标≥\${TARGETS.lcUtil.warn}%)\`, crit: lc.utilRate < TARGETS.lcUtil.fail });
  if (lc.satisfaction!=null && lc.satisfaction< TARGETS.lcCsat.warn) alerts.push({ label:\`在线CSAT \${lc.satisfaction}% (目标≥\${TARGETS.lcCsat.warn}%)\`, crit: lc.satisfaction < TARGETS.lcCsat.fail });
  if (lc.fcr        != null && lc.fcr        < TARGETS.lcFcr.warn)  alerts.push({ label:\`在线FCR \${lc.fcr}% (目标≥\${TARGETS.lcFcr.warn}%)\`, crit: lc.fcr < TARGETS.lcFcr.fail });
  if (lc.thirtySecRate!=null&& lc.thirtySecRate<TARGETS.lc30s.warn) alerts.push({ label:\`30s接通率 \${lc.thirtySecRate}% (目标≥\${TARGETS.lc30s.warn}%)\`, crit: lc.thirtySecRate < TARGETS.lc30s.fail });
  if (ph.ansRate    != null && ph.ansRate     < TARGETS.phAns.warn)  alerts.push({ label:\`电话接通率 \${ph.ansRate}% (目标≥\${TARGETS.phAns.warn}%)\`, crit: ph.ansRate < TARGETS.phAns.fail });
  if (!alerts.length) return \`<div class="alert-bar" style="background:#f0fdf4;border-color:#86efac"><span class="alert-title" style="color:#166534">✅ 全部指标正常 All metrics on track</span></div>\`;
  return \`<div class="alert-bar">
    <span class="alert-title">⚠️ 关注指标 Needs Attention</span>
    \${alerts.map(a => \`<span class="alert-tag\${a.crit?' critical':''}">\${a.crit?'🔴':'⚠️'} \${a.label}</span>\`).join('')}
  </div>\`;
}

function renderChannels(d) {
  const lc = (d.lc||{}).team||{}, ph=(d.phone||{}).team||{}, em=(d.email||{}).team||{}, ob=(d.outbound||{}).team||{}, sla=(d.sla||{});
  return \`<div class="channel-grid">
    <div class="channel-card">
      <div class="channel-header lc">💬 在线客服 Live Chat</div>
      <div class="channel-body">
        \${metricRow('工单量', \`<b>\${fmtNum(lc.tickets)}</b>\`)}
        \${metricRow('工时利用率', \`<b>\${fmt(lc.utilRate)}</b> \${dot(lc.utilRate,90,85)}\`)}
        \${metricRow('30s接通率', \`<b>\${fmt(lc.thirtySecRate)}</b> \${dot(lc.thirtySecRate,92,90)}\`)}
        \${metricRow('满意度', \`<b>\${fmt(lc.satisfaction)}</b> \${dot(lc.satisfaction,87,84)}\`)}
        \${metricRow('FCR', \`<b>\${fmt(lc.fcr)}</b> \${dot(lc.fcr,97,95)}\`)}
      </div>
    </div>
    <div class="channel-card">
      <div class="channel-header phone">📞 电话 Phone</div>
      <div class="channel-body">
        \${metricRow('呼入量', \`<b>\${fmtNum(ph.inbound)}</b>\`)}
        \${metricRow('接通率', \`<b>\${fmt(ph.ansRate)}</b> \${dot(ph.ansRate,92,80)}\`)}
        \${metricRow('20s接通率', \`<b>\${fmt(ph.ans20s)}</b>\`)}
        \${metricRow('满意度', \`<b>\${fmt(ph.satisfaction)}</b> \${dot(ph.satisfaction,87,84)}\`)}
        \${metricRow('FCR', \`<b>\${fmt(ph.fcr)}</b>\`)}
        \${metricRow('平均时长', \`<b>\${ph.avgDuration||'—'}</b>\`)}
      </div>
    </div>
    <div class="channel-card">
      <div class="channel-header email">📧 邮件 Email</div>
      <div class="channel-body">
        \${metricRow('用户邮件量', \`<b>\${fmtNum(em.userEmails)}</b>\`)}
        \${metricRow('已回复', \`<b>\${fmtNum(em.replied)}</b>\`)}
        \${metricRow('30min SLA', \`<b>\${fmt(em.sla30min)}</b> \${dot(em.sla30min,92,85)}\`)}
        \${metricRow('Overall SLA', \`<b>\${fmt(sla.overallSLA)}</b> \${dot(sla.overallSLA,92,85)}\`)}
      </div>
    </div>
    <div class="channel-card">
      <div class="channel-header ob">📱 外呼 Outbound</div>
      <div class="channel-body">
        \${metricRow('日度 PC', \`<b>\${fmtNum(ob.totalPC)}</b>\`)}
        \${(d.outbound||{}).agents ? metricRow('跟进人数', \`<b>\${(d.outbound.agents||[]).filter(a=>a.followed>0).length}</b>\`) : ''}
        \${(d.outbound||{}).agents ? metricRow('有效跟进合计', \`<b>\${(d.outbound.agents||[]).reduce((s,a)=>s+(a.effectiveCalled||0),0)}</b>\`) : ''}
      </div>
    </div>
  </div>\`;
}

function renderIndividualTable(d) {
  const agents = {};
  const addAgent = (name, key, val) => {
    if (!agents[name]) agents[name] = { name };
    agents[name][key] = val;
  };

  // LC from util card
  for (const a of ((d.lc||{}).agents||[])) {
    addAgent(a.name, 'lcTickets', a.tickets);
    addAgent(a.name, 'lcUtil',    a.utilRate);
    addAgent(a.name, 'lcCsat',    a.satisfaction);
    addAgent(a.name, 'lcFcr',     a.fcr);
  }
  // Phone
  for (const a of ((d.phone||{}).agents||[])) {
    addAgent(a.name, 'phInbound', a.inbound);
    addAgent(a.name, 'phCsat',    a.satisfaction);
  }
  // Email
  for (const a of ((d.email||{}).agents||[])) {
    addAgent(a.name, 'emTickets', a.tickets);
    addAgent(a.name, 'emSla',     a.sla30min);
  }
  // Outbound
  for (const a of ((d.outbound||{}).agents||[])) {
    addAgent(a.name, 'obFollowed',  a.followed);
    addAgent(a.name, 'obEffective', a.effectiveCalled);
    addAgent(a.name, 'obPc',        a.pc);
  }

  const rows = Object.values(agents).sort((a,b) => (b.lcTickets||0) - (a.lcTickets||0));

  const tdV = (v) => v != null ? v : '<span class="na">—</span>';
  const tdPct = (v, warn, fail) => v != null
    ? \`<td class="\${tdClass(v,warn,fail)}">\${v}%</td>\`
    : '<td class="na">—</td>';

  return \`<div class="section">
    <div class="section-header">👥 个人明细 Individual Summary</div>
    <div class="section-body">
    <table>
      <thead>
        <tr>
          <th class="left">客服<span class="en">Agent</span></th>
          <th>在线工单<span class="en">LC Tickets</span></th>
          <th>工时利用<span class="en">Util %</span></th>
          <th>在线满意度<span class="en">LC CSAT</span></th>
          <th>电话呼入<span class="en">Ph. In.</span></th>
          <th>电话满意度<span class="en">Ph. CSAT</span></th>
          <th>邮件回复<span class="en">Em. Rep.</span></th>
          <th>邮件SLA<span class="en">Em. SLA</span></th>
          <th>跟进<span class="en">Follows</span></th>
          <th>有效外呼<span class="en">Eff.Calls</span></th>
          <th>外呼PC<span class="en">OB PC</span></th>
        </tr>
      </thead>
      <tbody>
        \${rows.map(a => \`<tr>
          <td class="left name">\${a.name}</td>
          <td>\${tdV(a.lcTickets)}</td>
          \${tdPct(a.lcUtil,90,85)}
          \${tdPct(a.lcCsat,87,84)}
          <td>\${tdV(a.phInbound)}</td>
          \${tdPct(a.phCsat,87,84)}
          <td>\${tdV(a.emTickets)}</td>
          \${tdPct(a.emSla,92,85)}
          <td>\${tdV(a.obFollowed)}</td>
          <td>\${tdV(a.obEffective)}</td>
          <td>\${a.obPc > 0 ? \`<b style="color:var(--blue)">\${a.obPc}</b>\` : tdV(a.obPc)}</td>
        </tr>\`).join('')}
      </tbody>
    </table>
    </div>
  </div>\`;
}

function renderPage(d) {
  if (d.error) return \`<div class="error-box">❌ Failed to load data: \${d.error}</div>\`;
  return renderKpiCards(d) + renderAlerts(d) + renderChannels(d) + renderIndividualTable(d);
}

// ── Date navigation logic ──────────────────────────────────────
function todayLocal() {
  const now = new Date();
  const bt  = new Date(now.getTime() + 8*3600000);
  return bt.toISOString().slice(0,10);
}
function prevDay(d) {
  const t = new Date(d+'T12:00:00Z');
  t.setUTCDate(t.getUTCDate()-1);
  return t.toISOString().slice(0,10);
}
function nextDay(d) {
  const t = new Date(d+'T12:00:00Z');
  t.setUTCDate(t.getUTCDate()+1);
  return t.toISOString().slice(0,10);
}
const DAY_NAMES = ['周日','周一','周二','周三','周四','周五','周六'];

const app = document.getElementById('app');
const dateInput = document.getElementById('dateInput');
let currentDate = todayLocal();
dateInput.value = currentDate;
dateInput.max   = todayLocal();

async function load(date, forceRefresh=false) {
  currentDate = date;
  dateInput.value = date;
  app.innerHTML = '<div class="overlay"><div class="spinner"></div><span>正在加载数据…</span></div>';
  try {
    const url = '/api/data?date=' + date + (forceRefresh ? '&_t=' + Date.now() : '');
    const r = await fetch(url);
    const data = await r.json();
    const dow = DAY_NAMES[new Date(date+'T12:00:00Z').getUTCDay()];
    document.title = \`\${date} \${dow} — US CSS Daily\`;
    app.innerHTML = renderPage(data);
  } catch (e) {
    app.innerHTML = \`<div class="error-box">❌ \${e.message}</div>\`;
  }
}

document.getElementById('btnPrev').onclick    = () => load(prevDay(currentDate));
document.getElementById('btnNext').onclick    = () => { const n = nextDay(currentDate); if (n <= todayLocal()) load(n); };
document.getElementById('btnRefresh').onclick = () => load(currentDate, true);
dateInput.addEventListener('change', () => { if (dateInput.value) load(dateInput.value); });

load(currentDate);
</script>
</body>
</html>`;

