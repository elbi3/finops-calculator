# AWS Cost Calculator (FinOps starter)
Run: `npm install && npm run dev` (open the URL Vite prints). Code: `src/pricing.js` (hourly rates), `src/calc.js` (math), `src/App.jsx` (UI).

## Formulas (monthly = hourly × 730 hours)
| Item | Plain English | Formula |
|---|---|---|
| Compute | servers × hourly price × hours | n × rate × 730; rate = On-Demand × (1 − plan discount) |
| Right-size n | enough vCPUs and RAM for *peak*, min 2 | max(2, ⌈servers×4×CPU%×peakMult ÷ target% ÷ vCPU⌉, ⌈48 GB ÷ RAM⌉) |
| DB instance | Multi-AZ = two copies, so double | single-AZ rate × 2 × 730 |
| DB storage | GB × price (Multi-AZ price already doubled) | GB × 0.23 |
| IOPS | only IOPS above the included baseline | max(0, IOPS − (GB ≥ 400 ? 12,000 : 0)) × 0.04 |
| Redis | 2 nodes (so the cache is HA) | 2 × 0.065 × 730 |
| NAT | fixed fee + per-GB | 0.045 × 730 + GB × (1 − rerouted%) × 0.045 |
| Interface endpoints | hourly per endpoint per AZ + per GB | 2 × 2 × 0.01 × 730 + GB × 0.01 |
| Egress | tiered: slice each band at its own rate | first 100 GB free; 0.09 to 10 TB; 0.07* to 150 TB; 0.05 above |
| CloudFront | GB through CDN beyond 1 TB free | max(0, GB − 1024) × 0.085 |
| Cross-AZ | billed both directions | GB × 0.01 × 2 |
| S3 storage | hot GB at Standard + cold GB at cold tier | hot × 0.023 + cold × tier rate |
| S3 requests | PUTs + hot GETs + cold GETs (pricier) | PUT/1000×0.005 + hotGET/1000×0.0004 + coldGET/1000×tier GET rate |
Compounding: right-size first, then apply the plan discount to the new fleet (multiply, never add %). Optimized + Savings = Baseline always (each category is rounded to cents, then summed).
Unit economics: cost per user = total ÷ DAU; per 10,000 requests = total ÷ (requests ÷ 10,000). Shows "n/a" at 0.

## Assumptions (ours, not AWS prices)
| Assumption | Default |
|---|---|
| Cross-AZ traffic (you didn't give it) | 1,000 GB/mo |
| TB = 1,024 GB (3 TB NAT = 3,072; 2 TB egress = 2,048) | |
| Peak traffic vs average / busy target at peak | 2.5× / 60% |
| App RAM needed in total | 48 GB |
| Cache hit rate; min hit rate for db.t3.large / medium | 80%; 50% / 75% |
| Cacheable egress via CDN | 60% |
| NAT traffic that is S3 / to interface endpoints | 40% / 10% |
| Cold S3 data / reads hitting it / avg object size | 60% / 5% / 100 KB |
| DB below 400 GB: all IOPS billed | placeholder |

## Baseline (defaults) ≈ $1,348.24/mo
Compute 485.89 · Database 374.88 · Networking 366.41 · Storage 121.06. All six levers on: $903.16.

## UNVERIFIED checklist (check in AWS Pricing Calculator)
- [ ] Egress 10–150 TB tier (placeholder $0.07/GB)
- [ ] S3 Standard-IA retrieval fee per GB (placeholder $0.01) and 30-day minimum
- [ ] S3 Glacier IR retrieval fee per GB (placeholder $0.03) and 90-day minimum
- [ ] S3 lifecycle transition request fees (not modeled)
- [ ] IOPS billing rule for databases under 400 GB (assumption)
- [ ] Also confirm: cross-AZ GB, CloudFront 1 TB free tier applies to your account
(The app lists these live under "UNVERIFIED prices checklist".)

## Glossary
- **NAT Gateway**: lets private servers reach the internet; charges per hour *and* per GB.
- **Egress**: data leaving AWS to the internet (inbound is free).
- **Multi-AZ**: a live standby copy in a second data center, so a failure doesn't take you down. It doubles DB cost on purpose.
- **Savings Plan**: commit to a steady 1-year spend for a lower hourly rate.
- **On-Demand vs Spot**: On-Demand = pay as you go, always available. Spot = spare capacity at a big discount that AWS can take back with 2 minutes' notice. Fine for batch jobs, never for the production DB.
- **Lifecycle policy**: rule that moves old S3 objects to cheaper storage classes.
- **Burstable (t3)**: cheap CPUs that run slow if they use too much CPU for too long.
- **Unit economics**: cost per user / per request, so you can tell if spend is healthy as you grow.

## Demo script (~4 min)
1. **Baseline (30s).** "Here's a typical app: $1,348 a month. Compute and database are the biggest; networking is a surprise third." Scroll the line items: "NAT charges $32.85 just to exist plus 4.5¢ a GB. IOPS is $0 because storage ≥ 400 GB includes 12,000."
2. **Safety box (15s).** "The database stays Multi-AZ, never Spot, and compute is sized for peak. These are locked."
3. **Toggle optimizations (60s).** Turn on right-size: "18% CPU means we can drop a server." Add the Savings Plan: "Discounts multiply, not add." Add Cache: "Redis costs money; it only pays off because the DB shrinks." Add CDN, VPC endpoints, Lifecycle. Point at the KPIs and chart updating, and the "alone" savings per lever.
4. **Warnings (30s).** Drag "peak busy target" to 90%: "Red warning: it won't silently let me risk an outage." Set hit rate to 40%: "Another warning."
5. **Edge cases (45s).** Users = `0` ("n/a", no NaN); `-5` ("clamped, friendly message"); empty field (default restored); `10000000` (still fine, cost per user tiny); `999999999999` (capped).
6. **Reset (10s).** Click Reset: everything returns to defaults.
7. **Mobile (20s).** DevTools → device toolbar (iPhone size): "Single column, table scrolls sideways, nothing breaks."
8. **Console (15s).** Open Console + Network: "No errors, warnings or 404s." Close with the unit economics: "That's the metric to track as we grow."
