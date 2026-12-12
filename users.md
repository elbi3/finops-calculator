# 2 user cases

## Profile A (tiny startup)
---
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

---
Turn on:

1-year Savings Plan, with "Compute" selected. Saves about $68.
Redis cache + downsize DB, with hit rate 80% and db.t3.medium. Saves about $60.
CDN, at 60%. Saves about $4.50.
S3 lifecycle, with Standard-IA, 60% cold and 5% of reads hitting cold data. Saves about $1.

Leave off:

Right-size compute: it's already at the 2-server minimum. As of my last run it also shows a loss because of the RAM bug I mentioned.
VPC endpoints: this one is worth turning on briefly, then off. It makes things $27 worse, which shows that not every optimization fits every size.

Expected result: about $468 optimized, saving about $133 (22%). The yellow warning that db.t3 is burstable will appear. The app flags a real risk, not an error.
---
## Profile B (large platform)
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
---
Turn on:

Right-size compute, with "Peak vs average traffic" dragged down to 1.5×. At the default 2.5× it recommends more servers, not fewer. This takes the fleet from 60 to 53 servers.

1-year Savings Plan, with "Compute" selected. Turn it on after right-sizing and watch the compute number. The two discounts compound, so the combined compute saving is about $2,646, less than the two added together ($850 + $2,032).
VPC endpoints, at the defaults (40% S3, 10% interface). Saves about $1,691.

S3 lifecycle, at the defaults. This is the biggest single lever at about $3,119.

Cache + downsize DB, at the defaults. Saves only about $60, which shows that a lever that matters for one workload barely moves another.

Leave off: the CDN. At 300 TB the flat $0.085/GB rate makes it look worse than direct egress, which isn't realistic. 

Expected result: about $35,900 optimized, saving about $7,500 (17%). You'll see the egress "placeholder rate" warning the whole time. (This is what the UNVERIFIED checklist is for.)
---