import { useMemo, useState } from 'react'
import { calc, r2, OFF, DEF_OPTS, KEYS, A } from './calc.js'
import { PRICES as P, unverified } from './pricing.js'

const FIELDS = [
  ['dau', 'Daily active users', 'users', 0, 1e8, 50000], ['requests', 'API requests / month', 'req', 0, 1e11, 15000000],
  ['instances', 'Web servers (t3.xlarge)', 'servers', 2, 500, 4], ['cpu', 'Average CPU', '%', 1, 100, 18],
  ['dbGB', 'Database storage', 'GB', 20, 65536, 500], ['iops', 'Provisioned IOPS', 'IOPS', 0, 256000, 2000],
  ['natGB', 'NAT Gateway data', 'GB/mo', 0, 1e7, 3072], ['egressGB', 'Internet egress', 'GB/mo', 0, 1e7, 2048],
  ['crossGB', 'Cross-AZ traffic (assumed)', 'GB/mo', 0, 1e7, 1000], ['s3GB', 'S3 Standard data', 'GB', 0, 1e7, 5120],
  ['puts', 'S3 PUT requests', '/mo', 0, 1e11, 500000], ['gets', 'S3 GET requests', '/mo', 0, 1e11, 2000000],
].map(([k, label, unit, min, max, def]) => ({ k, label, unit, min, max, def }))
const RAW0 = Object.fromEntries(FIELDS.map(f => [f.k, String(f.def)]))

function parse(raw, f) {
  const t = String(raw).trim(), n = Number(t)
  if (t === '' || !Number.isFinite(n)) return { v: f.def, msg: `"${f.label}" needs a number. Using the default (${f.def.toLocaleString()}).` }
  if (n < f.min) return { v: f.min, msg: `"${f.label}" can't be below ${f.min.toLocaleString()}. Using ${f.min.toLocaleString()}.` }
  if (n > f.max) return { v: f.max, msg: `"${f.label}" is capped at ${f.max.toLocaleString()}. Using the cap.` }
  return { v: n }
}
const money = n => !Number.isFinite(n) ? '—' : Math.abs(n) >= 1e9
  ? '$' + n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })
  : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const unit = n => Number.isFinite(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 }) : 'n/a'

const Slider = ({ label, value, min, max, step = 1, suffix = '%', onChange }) => (
  <label>{label}: <b>{value}{suffix}</b>
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} /></label>)
const Select = ({ label, value, opts, onChange }) => (
  <label>{label} <select value={value} onChange={e => onChange(e.target.value)}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>)

export default function App() {
  const [raw, setRaw] = useState(RAW0), [on, setOn] = useState(OFF), [o, setO] = useState(DEF_OPTS)
  const set = (k, v) => setO(s => ({ ...s, [k]: v }))
  const parsed = useMemo(() => Object.fromEntries(FIELDS.map(f => [f.k, parse(raw[f.k], f)])), [raw])
  const inp = useMemo(() => Object.fromEntries(FIELDS.map(f => [f.k, parsed[f.k].v])), [parsed])
  const base = useMemo(() => calc(inp, DEF_OPTS, OFF), [inp])
  const opt = useMemo(() => calc(inp, o, on), [inp, o, on])
  const alone = useMemo(() => Object.fromEntries(KEYS.map(k => [k, r2(base.total - calc(inp, o, { ...OFF, [k]: true }).total)])), [inp, o, base])
  const savings = r2(base.total - opt.total), pct = base.total > 0 ? savings / base.total * 100 : 0
  const per = x => (inp.dau > 0 ? x / inp.dau : NaN), per10k = x => (inp.requests > 0 ? x / (inp.requests / 1e4) : NaN)
  const reset = () => { setRaw(RAW0); setOn(OFF); setO(DEF_OPTS) }
  const max = Math.max(1, ...Object.keys(base.cats).flatMap(c => [base.cats[c], opt.cats[c]]))
  const pr = P.s3[o.tier]

  const cards = [
    ['rightSize', 'Right-size compute', 'Your servers sit at ~18% CPU, so you pay for capacity you rarely use. We pick the smallest fleet that still handles peak traffic. (t3 prices scale with size, so savings come from needing fewer vCPUs, not from smaller boxes.)',
      `Peak traffic = ${o.peakMult}× average, servers ≤ ${o.targetUtil}% busy at peak, ≥ 2 servers (2 AZs), ${A.memNeededGB} GB RAM total.`, 'Too tight = slowdowns in spikes. Keep peak headroom.',
      <>
        <Select label="Server size" value={o.instType} onChange={v => set('instType', v)} opts={[['t3.xlarge', 't3.xlarge'], ['t3.large', 't3.large'], ['t3.medium', 't3.medium']]} />
        <Slider label="Peak vs average traffic" value={o.peakMult} min={1} max={5} step={0.5} suffix="×" onChange={v => set('peakMult', v)} />
        <Slider label="Peak busy target" value={o.targetUtil} min={30} max={95} onChange={v => set('targetUtil', v)} /></>],
    ['plan', '1-year Savings Plan', 'You promise AWS steady usage for a year and get a lower hourly price. Applied after right-sizing, so the two discounts multiply rather than add.',
      'The servers keep running all year, 24/7. No upfront payment.', 'You pay the commitment even if you shrink later. EC2 Instance plan also locks the server family.',
      <Select label="Plan" value={o.planType} onChange={v => set('planType', v)} opts={[['compute', 'Compute (−27.9%, flexible)'], ['ec2', 'EC2 Instance (−37.3%, locked)']]} />],
    ['cache', 'Add Redis cache + downsize DB', 'A cache answers repeated reads from memory, so the database does less work and can be a smaller (cheaper) size. It costs 2 nodes, so it only pays off if the DB shrinks enough. The DB stays Multi-AZ.',
      `Cache hit rate ${o.hitRate}% (share of reads served by cache).`, 'Stale data, cache invalidation bugs, one more system to run. db.t3 can throttle under sustained load.',
      <>
        <Slider label="Cache hit rate" value={o.hitRate} min={30} max={95} onChange={v => set('hitRate', v)} />
        <Select label="Downsize DB to" value={o.dbClass} onChange={v => set('dbClass', v)} opts={[['db.t3.large', 'db.t3.large'], ['db.t3.medium', 'db.t3.medium']]} /></>],
    ['cdn', 'Add a CDN (CloudFront)', 'A CDN caches files near users. The first 1 TB/month is free and later GB are cheaper than direct internet egress.',
      `${o.cdnShare}% of outbound traffic is cacheable (images, JS, CSS, downloads).`, 'Personalised API responses can\'t be cached; cache invalidations take care.',
      <Slider label="Traffic served via CDN" value={o.cdnShare} min={0} max={100} onChange={v => set('cdnShare', v)} />],
    ['vpce', 'VPC endpoints', 'NAT charges per GB. Traffic to S3 through the free "gateway endpoint" skips NAT entirely. Interface endpoints cost less per GB but add an hourly fee.',
      `${o.s3Share}% of NAT traffic is S3, ${o.ifaceShare}% goes to AWS services via ${A.endpoints} interface endpoints × ${A.azs} AZs.`, 'Route/policy setup; interface endpoints can cost more than they save at low traffic. NAT hourly fee remains.',
      <>
        <Slider label="NAT traffic that is S3" value={o.s3Share} min={0} max={100} onChange={v => set('s3Share', v)} />
        <Slider label="NAT traffic to interface endpoints" value={o.ifaceShare} min={0} max={100} onChange={v => set('ifaceShare', v)} /></>],
    ['life', 'S3 lifecycle policy', 'Rarely-read objects move automatically to a cheaper storage class.',
      `${o.coldPct}% of data is cold; ${o.coldReads}% of reads hit it. GET price: Standard $${P.s3.std.get.v} → $${pr.get.v} per 1,000.`, 'Cold reads cost more, plus retrieval fees and minimum storage days (placeholders, unverified).',
      <>
        <Select label="Cold tier" value={o.tier} onChange={v => set('tier', v)} opts={[['ia', 'Standard-IA'], ['gir', 'Glacier Instant Retrieval']]} />
        <Slider label="Data that is cold" value={o.coldPct} min={0} max={95} onChange={v => set('coldPct', v)} />
        <Slider label="Reads hitting cold data" value={o.coldReads} min={0} max={50} onChange={v => set('coldReads', v)} /></>],
  ]
  const msgs = [...FIELDS.filter(f => parsed[f.k].msg).map(f => ({ level: 'warn', msg: parsed[f.k].msg })), ...opt.warnings]
  if (inp.dbGB >= P.rds.freeIopsMinGB) msgs.push({ level: 'info', msg: `Provisioned IOPS cost $0 here: databases with ${P.rds.freeIopsMinGB} GB+ storage include a ${P.rds.freeIops.toLocaleString()} IOPS baseline, and you provision ${inp.iops.toLocaleString()}.` })

  return (<div className="wrap">
    <header><h1>AWS Cost Calculator (us-east-1)</h1><button onClick={reset}>Reset</button></header>
    <div className="kpis" style={{ marginTop: 14 }}>
      <div className="kpi"><small>Baseline cost / month</small><b>{money(base.total)}</b></div>
      <div className="kpi"><small>Optimized cost / month</small><b>{money(opt.total)}</b></div>
      <div className="kpi"><small>Dollar savings</small><b className={savings >= 0 ? 'pos' : 'neg'}>{money(savings)}</b></div>
      <div className="kpi"><small>% saved</small><b className={savings >= 0 ? 'pos' : 'neg'}>{pct.toFixed(1)}%</b></div></div>
    <div className="layout"><div>
      <div className="card"><h2>Traffic & sizes</h2>
        {FIELDS.map(f => <div className="field" key={f.k}><label htmlFor={f.k}>{f.label} <span className="legend">({f.unit})</span></label>
          <input id={f.k} inputMode="decimal" value={raw[f.k]} onChange={e => setRaw(r => ({ ...r, [f.k]: e.target.value }))} />
          {parsed[f.k].msg && <small>{parsed[f.k].msg}</small>}</div>)}</div>
      <div className="card"><h2>Optimizations</h2>
        <div className="msg">🔒 Always on: database stays Multi-AZ · never on Spot · compute sized for peak.</div>
        {cards.map(([k, title, why, assume, risk, ctl]) => <div className="opt" key={k}>
          <label className="t"><input type="checkbox" checked={on[k]} onChange={e => setOn(s => ({ ...s, [k]: e.target.checked }))} />{title}
            <span className="alone">&nbsp;alone: {money(alone[k])}/mo</span></label>
          <p><b>Why it saves:</b> {why}</p><p><b>Assumption:</b> {assume}</p><p><b>Tradeoff:</b> {risk}</p>
          {on[k] && <div>{ctl}</div>}</div>)}</div></div>
    <div>
      {msgs.length > 0 && <div className="card"><h2>Notes & warnings</h2>{msgs.map((m, i) => <div key={i} className={'msg ' + m.level}>{m.level === 'danger' ? '⛔ ' : m.level === 'warn' ? '⚠️ ' : 'ℹ️ '}{m.msg}</div>)}</div>}
      <div className="card"><h2>Monthly cost by category</h2>
        <div className="chart" role="img" aria-label="Baseline versus optimized cost by category">
          {Object.keys(base.cats).map(c => <div className="grp" key={c}>
            <div className="bars"><div className="bar b" style={{ height: `${base.cats[c] / max * 100}%` }} /><div className="bar o" style={{ height: `${opt.cats[c] / max * 100}%` }} /></div>
            <div className="lbl">{c}</div><div className="vals">{money(base.cats[c])}<br />→ {money(opt.cats[c])}</div></div>)}</div>
        <div className="legend">Grey = baseline, blue = optimized. Check: {money(opt.total)} + {money(savings)} = {money(r2(opt.total + savings))} {Math.abs(opt.total + savings - base.total) < 0.005 ? '✓ equals baseline' : '✗'}</div></div>
      <div className="card"><h2>Unit economics</h2><div className="tw"><table><thead><tr><th></th><th>Baseline</th><th>Optimized</th></tr></thead><tbody>
        <tr><td>Cost per user / month ({inp.dau.toLocaleString()} DAU)</td><td className="n">{unit(per(base.total))}</td><td className="n">{unit(per(opt.total))}</td></tr>
        <tr><td>Cost per 10,000 requests ({inp.requests.toLocaleString()}/mo)</td><td className="n">{unit(per10k(base.total))}</td><td className="n">{unit(per10k(opt.total))}</td></tr></tbody></table></div></div>
      <div className="card"><h2>Line items & formulas</h2><div className="tw"><table><thead><tr><th>Item</th><th>Baseline</th><th>Optimized</th><th>How it's calculated</th></tr></thead><tbody>
        {opt.lines.map((l, i) => <tr key={i}><td>{l.cat}: {l.name}</td><td className="n">{money(base.lines[i].v)}</td><td className="n">{money(l.v)}</td><td className="h">{l.how}</td></tr>)}</tbody></table></div>
        <details><summary>UNVERIFIED prices checklist ({unverified().length})</summary><ul>{unverified().map(u => <li key={u}>{u}</li>)}</ul></details></div>
    </div></div></div>)
}
