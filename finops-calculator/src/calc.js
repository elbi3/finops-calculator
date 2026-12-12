import { PRICES as P, HOURS } from './pricing.js'

export const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100
// OUR assumptions (not AWS prices)
export const A = { cacheNodes: 2, memNeededGB: 48, avgObjKB: 100, endpoints: 2, azs: 2,
  minHit: { 'db.t3.large': 50, 'db.t3.medium': 75 } }
export const KEYS = ['rightSize', 'plan', 'cache', 'cdn', 'vpce', 'life']
export const OFF = Object.fromEntries(KEYS.map(k => [k, false]))
export const DEF_OPTS = { instType: 't3.xlarge', peakMult: 2.5, targetUtil: 60, planType: 'compute',
  hitRate: 80, dbClass: 'db.t3.medium', cdnShare: 60, s3Share: 40, ifaceShare: 10, coldPct: 60, coldReads: 5, tier: 'ia' }

// Tiered egress: each slice of traffic is priced at its own tier's rate.
export function egressCost(gb) {
  let cost = 0, placeholder = false
  for (const t of P.egress.tiers) {
    const amt = Math.min(Math.max(gb - t.from, 0), t.to - t.from)
    if (amt > 0) { cost += amt * t.rate.v; if (!t.rate.verified) placeholder = true }
  }
  return { cost, placeholder }
}

export function calc(i, o, on) {
  const L = [], W = []
  const add = (cat, name, v, how) => L.push({ cat, name, v: r2(v), how })
  const warn = (level, msg) => W.push({ level, msg })
  const mo = hr => hr * HOURS
  const d = x => '$' + +x.toFixed(4)

  // ---- Compute: size the fleet first, THEN apply the Savings Plan (sequential, so discounts compound)
  const xl = P.ec2['t3.xlarge'], type = on.rightSize ? o.instType : 't3.xlarge', sz = P.ec2[type]
  let n = i.instances
  if (on.rightSize) {
    const need = i.instances * xl.vcpu * (i.cpu / 100) * o.peakMult / (o.targetUtil / 100)
    n = Math.max(2, Math.ceil(need / sz.vcpu), Math.ceil(A.memNeededGB / sz.memGB))
    if (o.targetUtil > 80) warn('danger', 'Peak-busy target above 80% leaves no headroom for traffic spikes. This risks an outage; lower it.')
    if (o.peakMult < 2) warn('warn', 'You assume peak traffic is under 2x average. Check your real peak before trusting this.')
    if (type === 't3.medium') warn('warn', 't3.medium has only 4 GB RAM per server. Confirm your app fits.')
    warn('info', 't3 servers are "burstable": they throttle if they use more CPU than their credits allow for long periods.')
  }
  const planRate = on.plan ? (o.planType === 'ec2' ? P.ec2.spEc2.v : P.ec2.spCompute.v) : null
  const disc = planRate ? 1 - planRate / xl.od.v : 0
  const rate = sz.od.v * (1 - disc)
  if (on.plan) warn('info', 'Savings Plan is a 1-year commitment: you pay it even if you later shrink the fleet.')
  add('Compute', `${n} × ${type}${on.plan ? ' + Savings Plan' : ''}`, mo(rate) * n,
    `${n} servers × ${d(rate)}/hr × 730 h` + (disc ? ` (On-Demand ${d(sz.od.v)} minus ${(disc * 100).toFixed(1)}% plan discount, applied after sizing)` : ''))

  // ---- Database: ALWAYS Multi-AZ (hourly × 2). Never Spot. Downsizing only allowed with the cache.
  const cls = on.cache ? o.dbClass : 'db.m5.large'
  add('Database', `RDS ${cls} Multi-AZ`, mo(P.rds.classes[cls].v * 2), `${d(P.rds.classes[cls].v)}/hr single-AZ × 2 (Multi-AZ keeps a standby copy) × 730 h`)
  add('Database', 'gp3 storage (Multi-AZ)', i.dbGB * P.rds.storageGB.v, `${i.dbGB} GB × $0.23/GB-month (price already includes Multi-AZ)`)
  const free = i.dbGB >= P.rds.freeIopsMinGB ? P.rds.freeIops : 0, bill = Math.max(0, i.iops - free)
  add('Database', 'Provisioned IOPS', bill * P.rds.iops.v, `max(0, ${i.iops} − ${free} included) × $0.04/IOPS-month`)
  add('Database', 'ElastiCache Redis', on.cache ? mo(P.cache.v) * A.cacheNodes : 0, `${on.cache ? A.cacheNodes : 0} nodes × $0.065/hr × 730 h (2 nodes so the cache itself is highly available)`)
  if (on.cache) {
    if (cls.startsWith('db.t3')) warn('warn', 'db.t3 is burstable: sustained heavy load can exhaust its CPU credits and slow the database sharply.')
    if (o.hitRate < A.minHit[cls]) warn('danger', `${cls} needs a cache hit rate of ${A.minHit[cls]}%+ (our assumption); at ${o.hitRate}% the smaller database may be overloaded.`)
  }

  // ---- Networking
  const s3 = on.vpce ? o.s3Share : 0, ifc = on.vpce ? Math.min(o.ifaceShare, 100 - s3) : 0
  add('Networking', 'NAT Gateway hourly fee', mo(P.nat.hour.v), '1 gateway × $0.045/hr × 730 h (charged even when idle)')
  add('Networking', 'NAT Gateway data processing', i.natGB * (1 - (s3 + ifc) / 100) * P.nat.gb.v, `${i.natGB} GB × (1 − ${s3 + ifc}% rerouted) × $0.045/GB`)
  add('Networking', 'VPC interface endpoints', on.vpce ? mo(P.vpce.ifaceHr.v) * A.endpoints * A.azs + i.natGB * ifc / 100 * P.vpce.ifaceGB.v : 0,
    `${A.endpoints} endpoints × ${A.azs} AZs × $0.01/hr × 730 h + ${+(i.natGB * ifc / 100).toFixed(0)} GB × $0.01/GB`)
  const cdnGB = on.cdn ? i.egressGB * o.cdnShare / 100 : 0, eg = egressCost(i.egressGB - cdnGB)
  if (eg.placeholder) warn('warn', 'Egress above 10 TB uses a PLACEHOLDER rate for the 10–150 TB tier (see checklist).')
  add('Networking', 'Internet egress', eg.cost, `${+(i.egressGB - cdnGB).toFixed(0)} GB direct: first 100 GB free, then tiered ($0.09/GB up to 10 TB)`)
  add('Networking', 'CloudFront (CDN)', Math.max(0, cdnGB - P.cloudfront.freeGB) * P.cloudfront.rate.v, `max(0, ${+cdnGB.toFixed(0)} − 1,024 free) GB × $0.085/GB`)
  add('Networking', 'Cross-AZ traffic', i.crossGB * P.crossAz.v * 2, `${i.crossGB} GB × $0.01 × 2 (billed in each direction)`)

  // ---- Storage (S3): cold data gets a cheaper tier, but its reads cost more
  const cold = on.life ? o.coldPct / 100 : 0, cr = on.life ? o.coldReads / 100 : 0, T = P.s3[o.tier]
  add('Storage', 'S3 storage', i.s3GB * (1 - cold) * P.s3.std.store.v + i.s3GB * cold * T.store.v,
    `${+(i.s3GB * (1 - cold)).toFixed(0)} GB × $0.023 + ${+(i.s3GB * cold).toFixed(0)} GB cold × ${d(T.store.v)}`)
  add('Storage', 'S3 requests', i.puts / 1000 * P.s3.put.v + i.gets * (1 - cr) / 1000 * P.s3.std.get.v + i.gets * cr / 1000 * T.get.v,
    `PUTs/1,000 × $0.005 + hot GETs/1,000 × $0.0004 + cold GETs/1,000 × ${d(T.get.v)}`)
  add('Storage', 'S3 retrieval fees (placeholder rate)', on.life ? i.gets * cr * A.avgObjKB / 1048576 * T.retrieval.v : 0,
    `cold GETs × ${A.avgObjKB} KB avg object ÷ 1,048,576 = GB retrieved × ${d(T.retrieval.v)}/GB (UNVERIFIED)`)
  if (on.life) {
    if (o.coldReads > 20) warn('warn', 'More than 20% of reads hit cold data: higher per-request and retrieval costs may erase the storage savings.')
    warn('info', 'Retrieval fees, minimum storage durations and transition fees are UNVERIFIED placeholders or not modeled.')
  }

  const cats = { Compute: 0, Database: 0, Networking: 0, Storage: 0 }
  L.forEach(l => { cats[l.cat] = r2(cats[l.cat] + l.v) })
  const total = r2(Object.values(cats).reduce((a, b) => a + b, 0))
  return { lines: L, cats, total, warnings: W }
}
