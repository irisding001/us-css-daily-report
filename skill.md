---
name: us-ccs-daily-report
description: US CSS 四模块日报生成器。自动抓取在线客服、电话、邮件、外呼数据，生成 HTML 日报文件。当用户说"生成日报"、"拉日报"、"daily report"时使用此 skill。
---

# US CSS Daily Report

每天生成 HTML 日报，包含四个模块：在线客服（Live Chat）、电话（Phone）、邮件（Email）、外呼（Outbound）。

## 脚本路径

```
C:\Users\irisding\.claude\skills\us-ccs-daily-report\run.js
```

## 使用方式

### Step 1 — 收集 Cookies

每次运行前需要用户提供两套 Cookie（均会过期，每次手动获取）：

**A. `DATA_COOKIE`**（来自 `us.data.futuoa.com`）
- 打开 https://us.data.futuoa.com，F12 → Network → 任意请求 → Request Headers → Cookie
- 需要包含 `uIdToken=...` 和 `uIdToken.sig=...`

**B. `USCM_COOKIE` + `USCM_CSRF`**（来自 `uscm.futuoa.com`）
- 打开 https://uscm.futuoa.com，F12 → Network → 任意请求
- Cookie 中取 `EGG_SESS=...; csrfToken=TOKEN; staff_id=7328; staff_id.sig=...`
- `USCM_CSRF` = `csrfToken` 的值（单独提取）

### Step 2 — 运行脚本

```bash
DATA_COOKIE="uIdToken=...; uIdToken.sig=..." \
USCM_COOKIE="EGG_SESS=...; csrfToken=TOKEN; staff_id=7328; staff_id.sig=..." \
USCM_CSRF="TOKEN" \
node "C:\Users\irisding\.claude\skills\us-ccs-daily-report\run.js"
```

可选参数：
- `--date YYYY-MM-DD`：指定报告日期（默认今天 US Eastern）
- `--out /path/to/report.html`：指定输出路径（默认 `%USERPROFILE%\daily_report_YYYY-MM-DD.html`）
- `--discover`：打印所有 Card 的字段列表（用于排查 TBD 字段）

### Step 3 — 补全缺失字段（首次运行前）

以下字段尚未确认，需先运行 `--discover` 模式获取：

| 变量 | 含义 | Card |
|------|------|------|
| `F.UTIL_DATE` | 工时利用率卡片的日期字段 | u6b720a2a07f246b8ba5ed1c |
| `F.UTIL_AGENT` | 工时利用率卡片的客服名字字段 | 同上 |
| `F.PH_AGENT` | 电话卡片的客服名字字段 | p387a9f31ddc842f89a058eb |

运行 discover 后，用实际 fdId 替换 `run.js` 中对应的 `null` 值。

## 报告内容

| 模块 | Team Summary | Individual |
|------|-------------|-----------|
| 在线客服 | 总工单、工时利用率、满意度、一次性解决率、30s接通率 | 工单量、工时利用率、平均处理时长、满意度、一次性解决率 |
| 电话 | 呼入量、接通率、20s接通率、满意度、一次性解决率、平均通话时长 | 呼入量、通话时长、满意度 |
| 邮件 | 总工单量、用户邮件量、已回复量、Overall SLA (conversion CS team) | 工单量、SLA达标率 |
| 外呼 | Total PC | Leads分配量、跟进量、有效跟进量 |

## 数据来源

| 模块 | 平台 | 说明 |
|------|------|------|
| 在线客服 queue | Guandata | card n897ad21677424c66af5aad8 |
| 在线客服 utilization | Guandata | card u6b720a2a07f246b8ba5ed1c |
| 电话 | Guandata | card p387a9f31ddc842f89a058eb |
| 邮件 | Guandata | card j4e69d8b9111b4f0a86bfb93 |
| 邮件 SLA | Guandata | card i962341c6f44c422f8eb998e（仅 conversion CS team） |
| 外呼 leads | uscm | GET /api/am/us/statistics/marketing-details |
| 外呼 PC | uscm | GET /api/am/us/overseas-performance/total-stats |

## 外呼时间窗口

Leads 数据对应 T日 19:00 → T+1日 15:00（US Eastern）。
PC 数据日期范围为 T日 ~ T+1日（YYYYMMDD 格式）。

## 认证说明

**Guandata (us.data.futuoa.com)**
- Auth: `uIdToken` JWT Cookie
- Headers: `raw-backend-response: TRUE`, `user-id: aXJpc2Rpbmc=`, `x-dom-id: Z3VhbmJp`

**uscm (uscm.futuoa.com)**
- Auth: `EGG_SESS` + `csrfToken` Cookie
- Headers: `futu-csrf-token`, `x-csrf-token`, `x-requested-with: XMLHttpRequest`
- Auth 过期 retcode: 140001000

## Claude 执行方式

当用户提供 Cookies 并请求生成日报时：

1. 让用户确认已提供两套 Cookie
2. 用 Bash 工具执行上述命令（在 bash 中，Windows 路径用引号）
3. 脚本输出 HTML 文件路径后，告知用户文件位置
4. 如有 `[WARN]` 或 `[ERROR]`，提示用户需要先运行 `--discover` 补全缺失字段
