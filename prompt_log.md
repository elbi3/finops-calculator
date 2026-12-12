# Prompt log with Claude

## Initial prompt

I'm a developer who knows Node and front-end (React/Vite is fine) but I'm new to cloud cost analysis (FinOps). Please build me a small cost calculator web app and explain everything in plain English as you go. Avoid jargon, or define it the first time you use it.

THE SCENARIO (AWS, us-east-1)
A typical web app currently costs too much. Current setup:
- Compute: 4 always-on t3.xlarge VMs (4 vCPU, 16 GB), On-Demand, ~18% average CPU
- Database: 1 Multi-AZ PostgreSQL (db.m5.large, 500 GB gp3 storage, 2000 provisioned IOPS)
- Networking: a NAT Gateway processing 3 TB/month outbound, plus 2 TB/month internet egress
- Storage: 5 TB in S3 Standard, 500,000 PUT and 2,000,000 GET requests per month
- Cache: none

WHAT I NEED

Baseline cost table
Monthly line items for Compute, Database, Networking, and Storage. Don't forget the easy-to-miss charges: NAT Gateway hourly fee AND per-GB processing fee, internet egress, cross-AZ traffic, Multi-AZ database doubling, provisioned IOPS, and S3 request fees.

At least 4 optimizations, each toggleable

Right-size compute (given 18% CPU) and/or apply a 1-year Savings Plan
Add a Redis cache so the database can be downsized
Add a CDN and/or VPC endpoints to cut NAT Gateway and egress charges
Add S3 lifecycle policies to move old data to cheaper storage tiers
For each one, give a one-or-two sentence "why this saves money" explanation, the assumption behind it (e.g., cache hit rate, % of data that's cold), and the tradeoff or risk.

Safety rules (important)
Do NOT recommend anything that hurts availability: keep the production database Multi-AZ, never put the database on Spot instances, and keep enough compute for peak load. If a lever is risky, show a warning in the UI instead of silently allowing it.

The web app

Runs locally with npm install && npm run dev
Toggles/sliders for each optimization, plus inputs for traffic numbers and database size
Live-updating display of: Baseline Cost, Optimized Cost, Dollar Savings, % Saved
A bar chart comparing baseline vs. optimized, broken down by category
Unit economics: cost per user and cost per 10,000 requests (assume 50,000 daily active users and 15M API requests/month)
A Reset button that returns everything to defaults
Invalid input handling: negative numbers, empty fields, 0, and huge values (like 10,000,000 users) must never produce NaN, crashes, or broken layout. Clamp or validate and show a friendly message.
Math must always satisfy: Optimized + Savings = Baseline
Discounts must compound correctly (apply sequentially, not by adding percentages)
Responsive layout that works at 1920x1080 and on a phone-sized viewport
No console errors, warnings, or 404s
Pricing (VERIFIED against the AWS Pricing Calculator, us-east-1)
Use these exact numbers, do not substitute your own. Store HOURLY rates in
pricing.js and compute monthly in code as rate × 730 hours. Do not hardcode
monthly totals. Each price needs a comment with its unit and a "verified" field.

EC2 (Linux)
- t3.xlarge On-Demand: $0.1664/hr
- t3.xlarge EC2 Instance Savings Plan, 1-yr no upfront: $0.1043/hr (-37.3%)
- t3.xlarge Compute Savings Plan, 1-yr no upfront: $0.1200/hr (-27.9%)
- t3.large On-Demand: $0.0832/hr
- t3.medium On-Demand: $0.0416/hr

RDS PostgreSQL, Single-AZ hourly (Multi-AZ = 2x)
- db.m5.large: $0.178/hr (Multi-AZ $0.356)
- db.t3.large: $0.145/hr (Multi-AZ $0.290)
- db.t3.medium: $0.072/hr (Multi-AZ $0.144)
- There is no db.m5.medium. Downsize options are db.t3.large or db.t3.medium.
- db.t3 is burstable: show a UI warning about CPU credit exhaustion under
  sustained load.
- Savings Plans do NOT apply to RDS. Do not apply the EC2 discount to the DB.
- gp3 storage, Multi-AZ: $0.23/GB-month
- Provisioned IOPS, Multi-AZ: $0.04/IOPS-month. Storage of 400 GB or more
  includes a 12,000 IOPS baseline, so the 2,000 IOPS in this scenario costs $0.
  Model it that way and show a note in the UI explaining why.

NAT Gateway
- $0.045/hr + $0.045/GB processed

Data transfer
- Internet egress is tiered. First 100 GB/month free. Then:
  - $0.09/GB up to 10 TB
  - $0.05/GB above 150 TB
  - Intermediate tiers (10-150 TB): [UNVERIFIED], use a clearly marked
    placeholder and flag it. At the baseline of 2 TB only the first paid tier
    applies, but the code must handle tiers correctly for large inputs.
- Cross-AZ transfer: $0.01/GB each direction

S3
- Standard storage: $0.023/GB-month
- PUT/COPY/POST/LIST: $0.005 per 1,000 requests
- Standard-IA storage: $0.0125/GB-month
- Glacier Instant Retrieval storage: $0.004/GB-month
- GET/SELECT per 1,000 requests, BY STORAGE CLASS (this matters for lifecycle
  policies, since reading archived data costs more):
  - Standard: $0.0004
  - Standard-IA: $0.001
  - One Zone-IA: $0.001
  - Glacier Instant Retrieval: $0.01
  - Express One Zone: $0.00003
- In the lifecycle optimization, apply the correct GET rate to the share of
  reads that hit cold data, and show that tradeoff in the UI.
- Retrieval fees per GB and minimum storage durations for IA/Glacier also
  exist: [UNVERIFIED], include a clearly flagged placeholder rather than
  guessing, and list it in the checklist.

ElastiCache cache.t4g.medium: $0.065/hr
CloudFront: 1 TB free, then $0.085/GB
VPC endpoints: S3 gateway endpoint free; interface endpoint
  $0.01/hr per AZ + $0.01/GB

Also generate a checklist of anything still marked UNVERIFIED so I can check it
against the AWS Pricing Calculator.

Explain the math
Show the formulas for each line item in plain English plus the formula. Include a short glossary of terms like NAT Gateway, egress, Multi-AZ, Savings Plan, On-Demand vs. Spot, lifecycle policy, and unit economics.

Demo script
Give me a 3-5 minute step-by-step script I can follow while screen recording, showing: baseline numbers, toggling optimizations and watching totals update live, entering edge-case inputs (0, negative, 10,000,000), hitting Reset, resizing to mobile view, and showing a clean DevTools console. Include what to say at each step.

Please give me: the full code, the formulas, the assumptions table, a short README, and the demo script.

## Claude response

I'll build the project, then run the math in plain Node, since the sandbox has no network and can't run Vite.

I've built the calculator as a Vite + React project, plus a README with the formulas, assumptions table, glossary, UNVERIFIED checklist and demo script. I haven't run it in a browser. The sandbox has no network, so I couldn't run npm install. I did test the cost math in plain Node, and the numbers below come from that. Unzip finops-calculator.zip, then run npm install && npm run dev. Please check the layout and console yourself before you record.

Baseline: about $1,348/month

Category	Monthly
Compute	$485.89
Database	$374.88
Networking	$366.41
Storage	$121.06
Compute: 4 × $0.1664 × 730 hours.
Database: the Multi-AZ instance (db.m5.large) is $259.88 and storage is $115. IOPS cost $0 because storage of 400 GB or more includes 12,000 IOPS, and the app shows a note explaining this.
Networking: the NAT Gateway is $32.85 just to exist plus $138.24 for data processing. Internet egress is $175.32 and cross-AZ traffic is $20.
Storage: S3 storage is $117.76 and requests are $3.30.

What each lever saves on its own

Lever	Saves per month
1-year Savings Plan (Compute)	$135.49
Right-size compute	$121.47
CDN	$93.18
Cache + smaller database	$59.86
VPC endpoints	$36.85
S3 lifecycle	$32.10

With every lever on, the total is about $903.

Right-sizing: the t3 prices scale linearly with size, so a smaller box doesn't save money. The saving comes from needing fewer vCPUs. With peak at 2.5× average and servers at most 60% busy at peak, you need 3 servers instead of 4.
Cache: it adds $94.90 for 2 nodes. It only pays off if the database shrinks to db.t3.medium. Dropping to db.t3.large would lose money, and the app shows that.
Savings Plan: it is applied after right-sizing, so the two discounts multiply rather than add.

Safety

The database is always Multi-AZ, never on Spot, and can only be downsized when the cache is on.
Compute is sized for peak load.
Risky settings show warnings instead of being blocked silently. Examples are a peak-busy target above 80%, a cache hit rate too low for the smaller database, a t3.medium with 4 GB of RAM, and 20% or more of reads hitting cold storage.

Assumptions I had to make

These are listed in the README and flagged in the app:

Cross-AZ traffic: you didn't give a number, so I used 1,000 GB/month.
1 TB = 1,024 GB.
Peak traffic of 2.5× average and 48 GB of total RAM needed.
Cache hit rates of 80% (default) and the minimum hit rates the smaller databases need.
Cacheable share of egress: 60% goes through the CDN.
Share of NAT traffic that is S3: 40%.
Cold-read behaviour in the lifecycle option, including a 100 KB average object size.

Placeholders flagged as UNVERIFIED

The in-app checklist shows these live, and they are in the README too:

the egress price for the 10–150 TB tier ($0.07/GB)
S3 retrieval fees per GB for Standard-IA and Glacier Instant Retrieval
minimum storage durations for those classes
lifecycle transition fees, which aren't modeled
how IOPS are billed for databases under 400 GB

Left out: I drew the chart with plain CSS bars to avoid extra dependencies, and I didn't add automated tests beyond my Node check.

Files are in the zip:

finops-calculator.zip
README.md

## Prompt #2

thanks this looks great. Can you give me a couple of example cases to use to put the app through its paces? Imagine two very different customer profiles and what they would input

## Claude response #2
I'll run both profiles through the real calc code so the numbers I give you match what the app will show.

I ran both profiles through the app's calculation code. The runs also turned up two things in my model that you'll want to know about before recording (see the end).

Profile A: tiny startup (shows fixed costs dominating)
Field	Enter
Daily active users	2000
API requests / month	600000
Web servers	2
Average CPU	8
Database storage	50
Provisioned IOPS	1000
NAT Gateway data	100
Internet egress	150
Cross-AZ traffic	50
S3 Standard data	200
S3 PUT / GET requests	20000 / 100000

Baseline: $601.91/month, which is $0.30 per user and $10.03 per 10,000 requests. That is expensive per request, because the two servers and the Multi-AZ database cost the same no matter how few users there are.

What each lever does on its own:

Lever	Result
Savings Plan	saves $67.74
Cache + smaller DB	saves $59.86
CDN	saves $4.50
Lifecycle	saves $1.26
VPC endpoints	costs $27.05 more
Right-size	costs $121.48 more (see the bug below)
VPC endpoints: this lever loses money here. Interface endpoints have an hourly fee that is bigger than the NAT charges they remove at only 100 GB/month. It's a good example of an optimization that is wrong for small workloads.
Best combination: Savings Plan + cache + CDN + lifecycle gives about $133 saved, around 22%. Turning on all six saves only about 3%.
Skip right-sizing for A. It already has the minimum of 2 servers, so there is nothing to cut.
Profile B: large media/data platform (shows volume effects)
Field	Enter
Daily active users	2000000
API requests / month	900000000
Web servers	60
Average CPU	35
Database storage	4000
Provisioned IOPS	20000
NAT Gateway data	80000
Internet egress	300000
Cross-AZ traffic	40000
S3 Standard data	500000
S3 PUT / GET requests	50000000 / 400000000

Baseline: $43,398.85/month, which is $0.0217 per user and $0.48 per 10,000 requests. Per-request cost is far lower than A's, because the fixed costs are spread over more traffic.

Provisioned IOPS: these now cost money, $320. 20,000 IOPS is 8,000 above the free 12,000.
Networking: it is the biggest category at $22,700.
Egress warning: 300,000 GB is about 293 TB, so the egress line triggers the "placeholder rate for the 10–150 TB tier" warning. That is the UNVERIFIED price doing its job.

What each lever does on its own:

Lever	Result
Lifecycle	saves $3,118.93
Savings Plan	saves $2,032.32
VPC endpoints	saves $1,690.80
Cache + smaller DB	saves $59.86
CDN	costs $5,540.96 more
Right-size	costs $3,401.22 more

Savings Plan + VPC endpoints + lifecycle + cache come to about $6,900 saved, around 16%.

Two issues in my model
Right-sizing assumes 48 GB of RAM total, a fixed number that doesn't scale with your fleet. That's why it wants 3 servers for Profile A, which has 2. It's a bug. The fix is to base it on the current fleet (servers × 16 GB × about 75%). Say the word and I'll patch it.
The CDN uses your flat $0.085/GB rate. Real CloudFront gets cheaper at high volume, and direct egress here drops to the placeholder $0.07 and $0.05 tiers, so the CDN looks worse than it would in reality. At 300 TB the CDN result isn't trustworthy until those CloudFront tiers are added. At the baseline scale it's fine.

For Profile B's right-sizing, 35% average CPU with 2.5× peaks means the current fleet is already under-provisioned for peak, so the app says to add servers. If you set "Peak vs average traffic" to 1.5×, it recommends 53 servers and saves about $850/month.