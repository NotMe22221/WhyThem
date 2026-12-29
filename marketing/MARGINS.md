# Margins: what each sale really earns

Written Dec 29, 2026 (launch day). The numbers come from `lib/margin.ts` (unit-tested in `tests/margin.test.ts`); if you change a price, a preset or a unit price, re-run the tests and update this page. **Real numbers beat these estimates:** `/admin` → "Margins, last 30 days" shows every live order with its recorded AI cost, and flags any order sold below cost or under 30%.

**These are estimates, not measurements.** Every AI cost below rests on assumed token counts (`ASSUMED` in `lib/margin.ts`); no paid report had run when this was written. `/admin` shows a red banner when the median real cost of a Snapshot or Pro run over the last 30 days is more than 30% above the estimate, or above the planning cost the license floors assume. **Revisit `ASSUMED` after the first 10 paid reports.**

**Bottom line (at the estimated AI cost):** at today's ladder start ($9 / $49 / $199) every product, with any single code, keeps a contribution margin of 61% or more on the sale itself. That is before acquisition: carrying the ~25 free checks behind each sale, a $9 Snapshot bought with HUNTED or HUMANS30 keeps only 14–19%. If a run hits the runner's hard stop (2× budget), a $9 Snapshot keeps 35% and a $49 Pro Report 44%. The paths that lose money are the free ones by design (free checks, friend-reward re-runs, the agency trial) and one combination worth fixing: a friend's $9 Snapshot that earns the referrer a free Pro re-run (7%). Details and fixes at the end.

## 1. What a report costs us (AI + data)

Unit prices are the ones the adapters record in the cost ledger (`lib/costs.ts` PRICES, "researched 2026-12-21, VERIFY before launch"); when a provider reports its own cost (DataForSEO `cost`, Perplexity `usage.cost.total_cost`, Context.dev credits) the ledger uses that instead. **Token counts per call are assumptions** (no real paid report had run when this was written); they're in `lib/margin.ts` → `ASSUMED`.

| Engine / step | Unit price (source) | Per answer / call (assumption) |
|---|---|---|
| ChatGPT app, Gemini app (DataForSEO LLM scraper) | $0.004 per task (PRICES.dataforseoLlmLive) | $0.004 |
| Google AI Overviews (DataForSEO SERP) | $0.002 + $0.002 async AI Overview (PRICES.dataforseoSerpLive) | $0.004 |
| Perplexity sonar + web search | $0.25 / $2.50 per 1M tokens, $0.0025 per search | 1,500 in / 800 out → $0.0049 |
| Claude Haiku 5.5 + web search | $0.10 / $0.50 per 1M tokens, $0.01 per search (max 3) | 20,000 in (search results) / 1,500 out, 2 searches → $0.0228 |
| Live web answer (Context.dev /web/answers fast) | 10 credits × $0.002 | $0.02 (top 10 questions, Pro only) |
| Fallbacks, only when a primary fails: OpenAI gpt-5.4-mini web search / Gemini API grounding / SerpApi AIO | $0.75/$4.50 per 1M + $0.01 per search / $0.014 grounding / $0.025 per search | ≈ $0.025 / $0.020 / $0.033 |
| Extraction (gpt-5.4-nano, batches of 5 answers) | $0.20 / $1.25 per 1M | 6,000 in / 1,500 out → $0.0031 per batch |
| Site analysis (Context.dev brand 10 + map 1 + 4–6 scrapes; profile on gpt-5.4-mini) | $0.002 per credit; $0.75/$4.50 per 1M | $0.043–0.047 |
| Prompts, summary, fact audit, fix kit (gpt-5.4-mini) | $0.75 / $4.50 per 1M | $0.003–0.054 each (guarded calls counted 1.5×) |
| + 5% for retries and fallbacks | | |

| Run | Engines × questions × runs | Expected AI cost | Preset budget (runner warns) | Hard stop (runner refuses more calls) |
|---|---|---|---|---|
| Free check (teaser) | 5 questions: ChatGPT + Perplexity, 1 run | **$0.12** | $0.30 | $0.60 |
| Snapshot | 30 questions: ChatGPT ×2, Gemini ×2, Perplexity, Claude, AI Overviews | **$1.73** | $2.50 | $5.00 |
| Pro Report | 50 questions: ChatGPT ×3, Gemini ×3, Perplexity ×3, Claude, AI Overviews + 10 live web answers; fact audit + fix kit | **$4.23** | $6.00 | $12.00 |
| Re-run | Same as its report (it re-reads the site) | $1.73 (Snapshot) / $4.23 (Pro) | | |

Claude is the biggest single line (≈40% of a Snapshot, 27% of a Pro), because each answer can run up to 3 paid web searches. The site analysis is cached per domain for 14 days, so a paid report right after a free check is a little cheaper than shown.

**What a sale commits us to** (`DELIVERY_COST_CENTS`, worst case on use): Snapshot $1.73; Pro and done-for-you $8.46 (the report plus its **included free re-run**, assuming everyone uses it); Snapshot→Pro upgrade $8.46; paid re-run $4.23; agency packs every credit used (3-pack $5.91, 10-pack $19.70, 25-pack $70.40, including the 2 free checks per credit). The founder's time on done-for-you is **not** in these numbers.

## 2. Fees

- **Card:** 2.9% + 30¢ (`PRICES.stripe`, US cards). International cards (+1.5%) and currency conversion (+1%) would add up to 2.5 points more; not modelled.
- **Stripe Managed Payments (assumption):** checkout sends a `tax_code` for it (`lib/stripe.ts`), so we assume it's on, billed **3.5% per transaction on top of processing**. Check the real rate in Stripe Dashboard → Settings → Managed Payments and change `FEES.managedPaymentsPct` in `lib/margin.ts` (0 if it's off).
- Total used here: **6.4% + 30¢**. On a $9 Snapshot that's $0.88 (10%); on $49, $3.44 (7%).
- The judges' profit (`lib/export.ts profitSummary`) uses Stripe's **real** fee from the balance transaction when it's recorded, and estimates only 2.9% + 30¢ otherwise. If Managed Payments is billed separately (not in the charge's balance transaction), add it to the cost ledger as `marketing`/`fixed` or ask Stripe; otherwise reported profit is too high.

## 3. Every price path

Contribution = what's charged − fees − AI cost (section 1). ❌ = loses money, ⚠️ = under 30%.

### Products at each ladder step, with every code

Snapshot steps: $9, then $19 while the Pro Report is $49 (the Snapshot stays $30+ below Pro), $39, $69 … up to $470. Pro: $49, $79, $109, $139 … $500. Done-for-you: $199, $229, $259 … $500. A **held price** (48-hour hold from a free check, or after a price rise) is just an earlier step's price, so it's one of these rows. The friend discount doesn't stack with codes (`allow_promotion_codes: !friendCents`); codes don't stack with each other (Stripe allows one per session). SOURCECODE20 needs a $40+ order.

| Product | List | HUNTED −25% | Friend −20% | FOUNDTHEM10 −10% | LOST404 −20% | HUMANS30 −30% | SOURCECODE20 −$20 |
|---|---|---|---|---|---|---|---|
| Snapshot | $9.00 → $6.39 (71%) | $6.75 → $4.29 (64%) | $7.20 → $4.71 (65%) | $8.10 → $5.55 (69%) | $7.20 → $4.71 (65%) | $6.30 → $3.87 (61%) | n/a (min $40) |
| Snapshot | $19.00 → $15.75 (83%) | $14.25 → $11.31 (79%) | $15.20 → $12.20 (80%) | $17.10 → $13.98 (82%) | $15.20 → $12.20 (80%) | $13.30 → $10.42 (78%) | n/a (min $40) |
| Snapshot | $39.00 → $34.47 (88%) | $29.25 → $25.35 (87%) | $31.20 → $27.17 (87%) | $35.10 → $30.82 (88%) | $31.20 → $27.17 (87%) | $27.30 → $23.52 (86%) | n/a (min $40) |
| Snapshot | $69.00 → $62.55 (91%) | $51.75 → $46.41 (90%) | $55.20 → $49.64 (90%) | $62.10 → $56.10 (90%) | $55.20 → $49.64 (90%) | $48.30 → $43.18 (89%) | $49.00 → $43.83 (89%) |
| Snapshot | $99.00 → $90.63 (92%) | $74.25 → $67.47 (91%) | $79.20 → $72.10 (91%) | $89.10 → $81.37 (91%) | $79.20 → $72.10 (91%) | $69.30 → $62.83 (91%) | $79.00 → $71.91 (91%) |
| Snapshot | $470.00 → $437.89 (93%) | $352.50 → $327.91 (93%) | $376.00 → $349.91 (93%) | $423.00 → $393.90 (93%) | $376.00 → $349.91 (93%) | $329.00 → $305.91 (93%) | $450.00 → $419.17 (93%) |
| Pro (+ included re-run) | $49.00 → $37.10 (76%) | $36.75 → $25.64 (70%) | $39.20 → $27.93 (71%) | $44.10 → $32.52 (74%) | $39.20 → $27.93 (71%) | $34.30 → $23.34 (68%) | $29.00 → $18.38 (63%) |
| Pro (+ included re-run) | $79.00 → $65.18 (83%) | $59.25 → $46.70 (79%) | $63.20 → $50.40 (80%) | $71.10 → $57.79 (81%) | $63.20 → $50.40 (80%) | $55.30 → $43.00 (78%) | $59.00 → $46.46 (79%) |
| Pro (+ included re-run) | $109.00 → $93.26 (86%) | $81.75 → $67.76 (83%) | $87.20 → $72.86 (84%) | $98.10 → $83.06 (85%) | $87.20 → $72.86 (84%) | $76.30 → $62.66 (82%) | $89.00 → $74.54 (84%) |
| Pro (+ included re-run) | $139.00 → $121.34 (87%) | $104.25 → $88.82 (85%) | $111.20 → $95.32 (86%) | $125.10 → $108.33 (87%) | $111.20 → $95.32 (86%) | $97.30 → $82.31 (85%) | $119.00 → $102.62 (86%) |
| Pro (+ included re-run) | $500.00 → $459.24 (92%) | $375.00 → $342.24 (91%) | $400.00 → $365.64 (91%) | $450.00 → $412.44 (92%) | $400.00 → $365.64 (91%) | $350.00 → $318.84 (91%) | $480.00 → $440.52 (92%) |
| Done-for-you (AI only) | $199.00 → $177.50 (89%) | $149.25 → $130.94 (88%) | n/a | $179.10 → $158.88 (89%) | $159.20 → $140.25 (88%) | $139.30 → $121.62 (87%) | $179.00 → $158.78 (89%) |
| Done-for-you (AI only) | $229.00 → $205.58 (90%) | $171.75 → $152.00 (89%) | n/a | $206.10 → $184.15 (89%) | $183.20 → $162.72 (89%) | $160.30 → $141.28 (88%) | $209.00 → $186.86 (89%) |
| Done-for-you (AI only) | $259.00 → $233.66 (90%) | $194.25 → $173.06 (89%) | n/a | $233.10 → $209.42 (90%) | $207.20 → $185.18 (89%) | $181.30 → $160.94 (89%) | $239.00 → $214.94 (90%) |
| Done-for-you (AI only) | $500.00 → $459.24 (92%) | $375.00 → $342.24 (91%) | n/a | $450.00 → $412.44 (92%) | $400.00 → $365.64 (91%) | $350.00 → $318.84 (91%) | $480.00 → $440.52 (92%) |

### Other paths

| Path | Charged | Cost basis | Result |
|---|---|---|---|
| Snapshot→Pro upgrade, typical ($49 Pro − $9 credit) | $40.00 | Pro + re-run | $40.00 → $28.68 (72%) |
| Snapshot→Pro upgrade, smallest normal ($30 gap) | $30.00 | Pro + re-run | $30.00 → $19.32 (64%) |
| …same with HUMANS30 | $21.00 | Pro + re-run | $21.00 → $10.90 (52%) |
| Upgrade at the $10 floor (MIN_UPGRADE_CENTS) | $10.00 | Pro + re-run | $10.00 → $0.60 (6%) ⚠️ |
| …$10 floor with HUMANS30 | $7.00 | Pro + re-run | $7.00 → -$2.21 (-32%) ❌ |
| Pro→Done-for-you upgrade ($199 − $49) | $150.00 | no new AI run | $150.00 → $140.10 (93%) |
| Paid re-run $39 (Pro report) | $39.00 | Pro run | $39.00 → $31.97 (82%) |
| Paid re-run $39 with HUMANS30 | $27.30 | Pro run | $27.30 → $21.02 (77%) |
| Snapshot re-run add-on $39 | $39.00 | Snapshot run | $39.00 → $34.47 (88%) |
| $0 friend-reward re-run (Pro) | $0.00 | Pro run | $0.00 → -$4.23 (-100%) ❌ |
| $0 friend-reward re-run (Snapshot) | $0.00 | Snapshot run | $0.00 → -$1.73 (-100%) ❌ |
| Friend's Snapshot $9 −20% + referrer's Pro reward re-run | $7.20 | Snapshot + Pro run | $7.20 → $0.48 (7%) ⚠️ |
| Friend's Pro $49 −20% + referrer's Pro reward re-run | $39.20 | Pro×2 + Pro run | $39.20 → $23.70 (60%) |
| Snapshot $9 via agency referral link (30% commission) | $9.00 | Snapshot + commission | $9.00 → $3.69 (41%) |
| Snapshot $9 −25% HUNTED via referral link | $6.75 | Snapshot + commission | $6.75 → $2.26 (33%) |
| Snapshot $9 −30% HUMANS30 via referral link | $6.30 | Snapshot + commission | $6.30 → $1.98 (31%) |
| Pro $49 via referral link | $49.00 | Pro×2 + commission | $49.00 → $22.40 (46%) |
| Pro $49 −30% via referral link | $34.30 | Pro×2 + commission | $34.30 → $13.05 (38%) |
| Agency agency3 list | $129.00 | all credits used | $129.00 → $114.53 (89%) |
| Agency agency3 HUNTED | $96.75 | all credits used | $96.75 → $84.35 (87%) |
| Agency agency3 HUMANS30 | $90.30 | all credits used | $90.30 → $78.31 (87%) |
| Agency agency10 list | $399.00 | all credits used | $399.00 → $353.46 (89%) |
| Agency agency10 HUNTED | $299.25 | all credits used | $299.25 → $260.10 (87%) |
| Agency agency10 HUMANS30 | $279.30 | all credits used | $279.30 → $241.42 (86%) |
| Agency agency25 list | $999.00 | all credits used | $999.00 → $864.36 (87%) |
| Agency agency25 HUNTED | $749.25 | all credits used | $749.25 → $630.60 (84%) |
| Agency agency25 HUMANS30 | $699.30 | all credits used | $699.30 → $583.84 (83%) |
| Agency free trial (1 Snapshot + 5 checks) | $0.00 | trial credits | $0.00 → -$2.33 (-100%) ❌ |
| Free check | $0.00 | teaser run | $0.00 → -$0.12 (-100%) ❌ |
| Snapshot $9 loaded with 25 free checks per sale | $9.00 | Snapshot + 25 checks | $9.00 → $3.39 (38%) |
| Snapshot $9 −25% HUNTED loaded with 25 free checks | $6.75 | Snapshot + 25 checks | $6.75 → $1.29 (19%) ⚠️ |
| Snapshot $9 −30% HUMANS30 loaded with 25 free checks | $6.30 | Snapshot + 25 checks | $6.30 → $0.87 (14%) ⚠️ |
| Pro $49 −30% loaded with 25 free checks | $34.30 | Pro×2 + 25 checks | $34.30 → $20.34 (59%) |
| Snapshot $9 if a run hits the runner's hard cap ($5) | $9.00 | cap | $9.00 → $3.12 (35%) |
| Pro $49 if both runs hit the hard cap ($12 each) | $49.00 | cap ×2 | $49.00 → $21.56 (44%) |

Assumptions in the "loaded" rows: about 25 free checks per paid sale (the 4% conversion in docs/LAUNCH_PLAN.md) at $0.12 each = $3.00 per sale. The upgrade's $10 floor only applies when a Snapshot was paid within $10 of the current Pro price; with the ladder's $30 gap it shouldn't happen in practice.

### Report-credit licenses (the contract the licenses work imports)

`lib/margin.ts` exports `MIN_REPORT_CENTS = { snapshot: 700, pro: 2900 }`: the lowest **charge per report, after any code**, that keeps ≥ 30% margin at the **planning cost**. The planning cost is 1.5× the preset budget per run ($3.75 a Snapshot; $18 a Pro credit, two runs of $9, because a Pro Report includes a re-run): halfway between the budget (where the runner only warns) and its hard stop (2×, $5 / $12 a run). It is still an estimate: a Pro credit whose two runs both hit the hard stop ($24) loses money at $20 and keeps only 10% at $29.

**Codes.** Stripe can't keep a code off a product, so whenever a checkout allows codes, any of them can land on a license, including **SOURCECODE20 ($20 off any order of $40+)**, which is deeper than 30% on small bundles. `minLicenseListCents(snapshot, pro)` gives the lowest whole-dollar list price for a bundle that still clears the floor after the worst single code in `PROMOS` (at that price and every price above it); `licenseMargin({ priceCents, snapshot, pro }, { code })` checks a bundle at its list price, with one code, and with the worst code (`aboveFloorWithAnyCode`). `MIN_LIST_PER_REPORT_CENTS = { snapshot: 1400, pro: 4900 }` is the per-report list price that is safe for a bundle of **any** size; for a given bundle, use `minLicenseListCents`, which is lower. `tests/margin.test.ts` runs every `PROMOS` code against example bundles.

**The license checkout must keep promotion codes switched off** (`allow_promotion_codes: false`, also in `after_expiration.recovery`), as the licenses work does. The ladder-based license prices are above the floor but **not** above the any-code list floor (a $196 five-Pro license with HUMANS30 is $137.20, $27.44 a report): if codes were ever allowed there, raise the price to `minLicenseListCents` first.

| Example license | Per report | Expected margin | At planning cost | Above floor (no code)? | Worst single code → charged, planning margin | Lowest list safe with any code |
|---|---|---|---|---|---|---|
| 5 Snapshots for $35 | $7.00 | 68% | 39% | yes | HUMANS30 → $24.50, 16% | $55 |
| 5 Snapshots for $40 | $8.00 | 71% | 46% | yes | SOURCECODE20 → $20.00, −2% ❌ | $55 |
| 10 Snapshots for $72 (8 × $9) | $7.20 | 69% | 41% | yes | HUMANS30 → $50.40, 19% | $100 |
| 5 Pro for $99 | $19.80 | 51% | 2% | **no** (under $29) | HUMANS30 → $69.30, −37% ❌ | $208 |
| 5 Pro for $149 | $29.80 | 65% | 33% | yes | HUMANS30 → $104.30, 7% | $208 |
| 5 Pro for $196 (4 × $49) | $39.20 | 72% | 48% | yes | HUMANS30 → $137.20, 28% | $208 |
| 20 Pro for $735 (15 × $49) | $36.75 | 71% | 45% | yes | HUMANS30 → $514.50, 24% | $829 |

The admin margin panel costs every license order from its credits (`CREDIT_TIERS` in `lib/margin.ts`: every credit counted as used, a Pro credit as two runs), because the reports run later on $0 orders that aren't tied to the license order. A credit sale charged under its floor (e.g. 5 Pro credits for $99) is flagged "under the price floor" even when its expected margin looks fine, and a paid tier with no cost model and nothing in the ledger is flagged "no cost model" instead of showing as pure profit. The panel's "AI cost (ledger + est.)" includes these estimates (shown separately under the figures); "Money back" → "Spent on AI" is the ledger only, so the two can differ.

## 4. Flags and what to do

| Path | Margin | Why | Recommendation |
|---|---|---|---|
| Free check | −$0.12 each | Acquisition cost by design | Keep. Watch "AI spend includes free checks" in /admin → Money back. A bot running thousands of checks is the real risk (rate limits key on IP). |
| $0 friend-reward re-run | −$1.73 / −$4.23 | Paid for by the friend's order | Keep, but see next row. |
| Friend's $9 Snapshot + referrer's free **Pro** re-run | **7%** ⚠️ | 20% off a $9 sale can't fund a $4.23 re-run | Grant the reward only when the friend's order is ≥ $20 or is a Pro Report (`lib/friend-referral.ts`, owned by another stream: not changed here). |
| Agency free trial | −$2.33 | One per agency, acquisition | Keep. |
| Snapshot $9 with HUNTED / HUMANS30, loaded with 25 free checks | 19% / 14% ⚠️ | $6–7 of revenue carries the free checks behind it | Acceptable on launch week (the ladder lifts the Snapshot after 10 sales). Do **not** add a cheaper code. If you want a floor, set `minimumCents: 1500` on HUMANS30 and LOST404 in `lib/promos.ts` and press "Create / check codes" (an existing Stripe code keeps its old restriction: create a new code instead). |
| Upgrade at the $10 floor with a code | −32% ❌ | Theoretical (needs a Snapshot paid within $10 of Pro) | None needed now. |
| A run hitting the runner's hard cap | still 35%+ at $9 / $49 | The runner stops at 2× budget | Check engine health on /admin; a failing primary engine triggers paid fallbacks. |
| Real costs above the estimate | unknown until measured | Token counts are assumptions | /admin shows a red banner when the 30-day median run cost is > 30% over the estimate or over the planning cost; then update `ASSUMED` and re-check the license floors. |
| Managed Payments not in recorded fees | profit overstated by ≈3.5% | Unknown billing | Verify in Stripe (section 2). |

No promo minimums were added: with any single code every product keeps ≥ 61% contribution on the sale at today's prices and the estimated cost. The license floor is protected by keeping codes off the license checkout, not by code minimums (a minimum on SOURCECODE20 wouldn't help: it applies *above* its minimum).
