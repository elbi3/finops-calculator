# AWS Cost Optimization Calculator: Project Report

A small React + Vite calculator that prices a typical AWS web app (us-east-1), shows where the money goes, and models six optimizations without ever trading away availability.

## 1. Architecture Overview & Baseline Workload

**Application:** a typical web app with an API tier, a relational database, object storage and outbound internet traffic. No cache and no CDN today.

**Traffic profile:** 50,000 daily active users, 15M API requests/month, 5 TB in S3, 3 TB/month through the NAT Gateway, 2 TB/month to the internet.

**Initial bill of materials (monthly = hourly rate × 730 hours):**

| Category | Line item | Basis | Monthly |
|---|---|---|---|
| Compute | 4 × t3.xlarge, On-Demand (~18% avg CPU) | 4 × $0.1664/hr | $485.89 |
| Database | RDS PostgreSQL db.m5.large, **Multi-AZ** | $0.178/hr × 2 | $259.88 |
| Database | gp3 storage, 500 GB | $0.23/GB (Multi-AZ price) | $115.00 |
| Database | Provisioned IOPS, 2,000 | within the free 12,000 baseline (storage ≥ 400 GB) | $0.00 |
| Networking | NAT Gateway hourly fee | $0.045/hr | $32.85 |
| Networking | NAT Gateway data processing, 3,072 GB | $0.045/GB | $138.24 |
| Networking | Internet egress, 2,048 GB | first 100 GB free, then $0.09/GB | $175.32 |
| Networking | Cross-AZ traffic, 1,000 GB *(assumed)* | $0.01/GB each direction | $20.00 |
| Storage | S3 Standard, 5,120 GB | $0.023/GB | $117.76 |
| Storage | S3 requests (500k PUT, 2M GET) | $0.005 / $0.0004 per 1,000 | $3.30 |
| | **Total baseline** | | **$1,348.24** |

Unit economics at baseline: **$0.0270 per user per month** and **$0.8988 per 10,000 requests**.

## 2. Optimization Strategy Table

Savings are for the default scenario above, each lever on its own against the $1,348.24 baseline.

| Optimization strategy | Trade-off / SLA impact | Est. monthly saving | % of bill |
|---|---|---|---|
| **Right-size compute** (4 → 3 × t3.xlarge, sized for 2.5× peak at ≤ 60% busy) | Less spare capacity; t3 CPUs are burstable and throttle under sustained load. Minimum 2 servers kept across 2 AZs. | $121.47 | 9.0% |
| **1-year Compute Savings Plan** (−27.9%) | 1-year financial commitment, paid even if the fleet shrinks later. No effect on performance. | $135.49 | 10.0% |
| **Right-size + Savings Plan together** | Both of the above. Discounts compound: the plan applies to the smaller fleet, so this is less than the sum of the two rows above ($256.96). | $223.09 | 16.5% |
| **Redis cache (2 nodes) + DB → db.t3.medium** (80% hit rate) | Extra system to run, stale-data risk, and a burstable DB that can run out of CPU credits. DB stays Multi-AZ. Net of the $94.90 cache cost. | $59.86 | 4.4% |
| **CDN (CloudFront)** for 60% of egress | Only cacheable content benefits; invalidations need care. | $93.18 | 6.9% |
| **VPC endpoints** (40% of NAT traffic is S3, 10% to interface endpoints) | Routing and policy setup; interface endpoints carry an hourly fee, so they lose money at low traffic. | $36.85 | 2.7% |
| **S3 lifecycle** (60% of data to Standard-IA, 5% of reads hit cold data) | Cold reads cost more per request, plus retrieval fees and minimum storage days (placeholder rates). | $32.10 | 2.4% |
| **All six together** | Optimized bill **$903.16**. | **$445.08** | **33.0%** |

**Safety rules, always enforced:** the production database stays Multi-AZ, never runs on Spot, and compute is sized for peak load. Risky settings (peak-busy target above 80%, a cache hit rate too low for the smaller DB, t3.medium memory, heavy cold reads) show a warning instead of being silently allowed.

**Sample workloads:** a tiny startup ($601.91/mo baseline, about 22% saveable) and a large media platform ($43,398.85/mo, about 16%) are in the walkthrough notes. They show that the best levers depend on scale.

## 3. Setup & Execution Guide

Requirements: Node.js 18+ and npm.

```bash
unzip finops-calculator.zip && cd finops-calculator
npm install && npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). Other commands: `npm run build` (production build), `npm run preview` (serve the build).

| File | Purpose |
|---|---|
| `src/pricing.js` | Every price, stored hourly, each with a unit and a `verified` flag |
| `src/calc.js` | All cost math, savings logic and warnings |
| `src/App.jsx` | UI, input validation, chart |

## 4. QA Test Summary

**Verified by automated checks on the calculation code and input parser (Node):**

- [x] Baseline matches hand calculation: $1,348.24 (compute 485.89, database 374.88, networking 366.41, storage 121.06)
- [x] Monthly costs are computed as hourly × 730 (4 × $0.1664 × 730 = $485.89; $0.356 × 730 = $259.88), with no hardcoded monthly totals
- [x] Multi-AZ doubling applies to the DB instance only; gp3 storage is not double-counted
- [x] The 12,000 IOPS baseline makes 2,000 provisioned IOPS cost $0 at 500 GB
- [x] Egress tiers: 0 and 100 GB cost $0; 101 GB costs $0.09; 2,048 GB costs $175.32; 10,240 GB costs $912.60; the placeholder flag turns on above 10 TB
- [x] Discounts compound sequentially: right-size $121.47 + plan $135.49 = $256.96 if added, but the real combined saving is $223.09
- [x] **Optimized + Savings = Baseline** across 3,000 randomized input/toggle combinations (worst rounding gap 2×10⁻¹⁰, with no failures)
- [x] No NaN or Infinity across those 3,000 cases, including values at the maximum of every field
- [x] The database is Multi-AZ in every one of those cases, and is only downsized when the cache is on
- [x] Input parsing: empty and spaces → default with message; `-5` → clamped to 0 with message; `abc`, `NaN`, `Infinity` → default with message; `0` accepted; `10000000` accepted; `1e30` → capped with message
- [x] Zero users / zero requests: cost totals unaffected; per-user and per-10k cost show "n/a" instead of dividing by zero
- [x] UNVERIFIED checklist generated from `pricing.js` (7 entries)

**To tick during your recording (these need a real browser and have not been run yet):**

- [ ] `npm install && npm run dev` starts without errors
- [ ] Layout at 1920×1080: two columns, no horizontal page scroll
- [ ] Layout at phone width (~390 px): single column, tables scroll inside their own container, nothing overflows
- [ ] Typing `0`, `-5`, empty, and `10000000` in the users field shows the friendly message and a stable layout
- [ ] Reset returns every input, toggle and slider to its default
- [ ] DevTools Console: no errors or warnings
- [ ] DevTools Network: no 404s (a favicon is inlined to avoid one)

## 5. Known Limitations

- **Right-sizing assumes 48 GB of total RAM for any fleet.** That is too high for very small fleets (it can recommend more servers than a 2-server customer already has). Planned fix: base it on the current fleet size.
- **CloudFront uses the flat $0.085/GB rate.** Real CloudFront gets cheaper at high volume, so the CDN lever looks worse than it should at hundreds of TB.
- **Placeholders, not verified.** Egress above 10 TB (10–150 TB tier), S3 IA / Glacier IR retrieval fees and minimum storage durations, lifecycle transition fees (not modeled), and IOPS billing for databases under 400 GB. Check these in the AWS Pricing Calculator before relying on large-scale numbers.
- **Our assumptions, not AWS prices:** 1,000 GB cross-AZ, 2.5× peak, 80% cache hit rate, 60% CDN-eligible traffic, 40% of NAT traffic is S3, 60% cold S3 data. All are adjustable in the app.