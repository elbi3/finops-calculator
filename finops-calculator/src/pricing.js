// us-east-1. Hourly rates are stored as-is; monthly = rate × HOURS in code (never hardcode monthly totals).
// p(value, unit, verified): verified:false = PLACEHOLDER, check it in the AWS Pricing Calculator.
export const HOURS = 730
const p = (v, unit, verified = true) => ({ v, unit, verified })

export const PRICES = {
  ec2: {
    't3.xlarge': { vcpu: 4, memGB: 16, od: p(0.1664, '$/hr On-Demand, Linux') },
    't3.large': { vcpu: 2, memGB: 8, od: p(0.0832, '$/hr On-Demand, Linux') },
    't3.medium': { vcpu: 2, memGB: 4, od: p(0.0416, '$/hr On-Demand, Linux') },
    spEc2: p(0.1043, '$/hr t3.xlarge EC2 Instance Savings Plan, 1yr no upfront (-37.3%)'),
    spCompute: p(0.12, '$/hr t3.xlarge Compute Savings Plan, 1yr no upfront (-27.9%)'),
  },
  rds: { // Savings Plans do NOT apply to RDS
    classes: {
      'db.m5.large': p(0.178, '$/hr Single-AZ (Multi-AZ = 2x = 0.356)'),
      'db.t3.large': p(0.145, '$/hr Single-AZ (Multi-AZ = 0.290)'),
      'db.t3.medium': p(0.072, '$/hr Single-AZ (Multi-AZ = 0.144)'),
    },
    storageGB: p(0.23, '$/GB-month gp3, Multi-AZ price (already doubled, do not double again)'),
    iops: p(0.04, '$/IOPS-month provisioned, Multi-AZ'),
    freeIopsMinGB: 400, // storage >= 400 GB includes a 12,000 IOPS baseline
    freeIops: 12000,
    smallStorageIopsRule: p(1, 'ASSUMPTION: below 400 GB, all provisioned IOPS are billed (multiplier)', false),
  },
  nat: { hour: p(0.045, '$/hr per gateway'), gb: p(0.045, '$/GB processed') },
  egress: { // first 100 GB/month free, then tiered
    freeGB: 100,
    tiers: [
      { from: 100, to: 10240, rate: p(0.09, '$/GB, 100 GB to 10 TB') },
      { from: 10240, to: 153600, rate: p(0.07, '$/GB, 10 TB to 150 TB. PLACEHOLDER', false) },
      { from: 153600, to: Infinity, rate: p(0.05, '$/GB, above 150 TB') },
    ],
  },
  crossAz: p(0.01, '$/GB, charged in EACH direction'),
  s3: {
    std: { store: p(0.023, '$/GB-month'), get: p(0.0004, '$ per 1,000 GET') },
    ia: { store: p(0.0125, '$/GB-month'), get: p(0.001, '$ per 1,000 GET'),
          retrieval: p(0.01, '$/GB retrieved. PLACEHOLDER', false), minDays: p(30, 'days minimum storage. PLACEHOLDER', false) },
    gir: { store: p(0.004, '$/GB-month'), get: p(0.01, '$ per 1,000 GET'),
           retrieval: p(0.03, '$/GB retrieved. PLACEHOLDER', false), minDays: p(90, 'days minimum storage. PLACEHOLDER', false) },
    oneZoneIaGet: p(0.001, '$ per 1,000 GET (not used by the model)'),
    expressGet: p(0.00003, '$ per 1,000 GET, Express One Zone (not used by the model)'),
    put: p(0.005, '$ per 1,000 PUT/COPY/POST/LIST'),
    transitionFee: p(0, '$ per 1,000 lifecycle transitions. NOT MODELED', false),
  },
  cache: p(0.065, '$/hr per cache.t4g.medium node'),
  cloudfront: { freeGB: 1024, rate: p(0.085, '$/GB after the first 1 TB free') },
  vpce: { ifaceHr: p(0.01, '$/hr per interface endpoint per AZ'), ifaceGB: p(0.01, '$/GB processed'), gateway: p(0, 'S3 gateway endpoint is free') },
}

// Lists every price still marked verified:false (shown in the app and in the README checklist)
export const unverified = (o = PRICES, path = '') => Object.entries(o).flatMap(([k, v]) =>
  v && typeof v === 'object' ? (v.verified === false ? [`${path}${k}: ${v.unit}`] : unverified(v, `${path}${k}.`)) : [])
