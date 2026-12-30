# Data investigation and architecture

**Company:** Tarangini Packaging Private Limited
**Source:** `Filings/filings.json` (3,164 bytes, SHA-256 `ba2e47f2…dadff1c`, unchanged by this investigation)
**Status:** written and approved before any code, with two factual corrections (F2 and F4). Since updated where the application differs.

**Dates:** every date in the source is a *filing* date. The file never states when an event or transaction actually happened. All dates, orderings and day counts below compare filing dates only.

## 1. Summary

The file holds **19 rows and 18 unique filing IDs**, filed between 11 Jul 2016 and 30 Oct 2025.

Four problems would make a naive app tell a wrong story:

| | Problem | What a naive app would say |
|---|---|---|
| F1 | FY 2023-24 is labelled "lakhs" but is about 100x out of line with the years around it | "Revenue collapsed 98.6%, then grew 12,522%" |
| F2 | The repayment filing predates the loan registration filing by 204 days | "Repaid a loan it had not taken" |
| F3 | FY 2021-22 has an original and a revised filing | Counts the year twice, or uses superseded figures |
| F4 | No accounts or annual return is labelled FY 2020-21: a gap in financial reporting data | Draws a line through the gap, or plots zero |

What the data supports without relying on any suspect value:

- Revenue was ₹0.96 crore in FY 2017-18 and ₹11.25 crore in FY 2024-25, or 11.7x over seven years.
- Two years show a loss: FY 2016-17 (₹3.1 lakh) and FY 2019-20 (₹22.6 lakh).
- Filings recording that Arvind Rao left the board and Farah Khan joined it were both filed on 2 Dec 2020.
- Shareholders went from 2 (FY 2017-18) to 5 (FY 2022-23).

**Severity:** *Critical* = changes a headline conclusion. *High* = produces a wrong figure or event. *Medium* = limits what can be claimed. *Low* = handled by normalisation. *Info* = context.

**Status:** *Confirmed* = readable directly from the file. *Suspected* = an inference that the file cannot prove.

## 2. Normalised accounts

Rupee values are the filed value multiplied by the declared unit. Margin is profit / revenue.

| FY | Filing | As filed (revenue / profit) | Revenue ₹ | Profit ₹ | Margin | Status |
|---|---|---|---:|---:|---:|---|
| 2016-17 | S1014 | 1840000 / -310000 rupees | 18,40,000 | -3,10,000 | -16.8% | Usable; possibly part-year |
| 2017-18 | S1042 | 96.4 / 4.1 lakhs | 96,40,000 | 4,10,000 | 4.3% | Usable |
| 2018-19 | S1081 (2 rows) | 214.7 / 18.2 lakhs | 2,14,70,000 | 18,20,000 | 8.5% | Usable; count once |
| 2019-20 | S1129 | 198.3 / -22.6 lakhs | 1,98,30,000 | -22,60,000 | -11.4% | Usable |
| 2020-21 | no accounts labelled | none | unknown | unknown | unknown | **Reporting gap** |
| 2021-22 | S1166 | 402.9 / 31.5 lakhs | 4,02,90,000 | 31,50,000 | 7.8% | Superseded |
| 2021-22 | S1171 | 412.9 / 29.8 lakhs | 4,12,90,000 | 29,80,000 | 7.2% | **Used (revised)** |
| 2022-23 | S1204 | 6.38 / 0.54 crores | 6,38,00,000 | 54,00,000 | 8.5% | Usable |
| 2023-24 | S1239 | 8.91 / 0.77 lakhs | 8,91,000 | 77,000 | 8.6% | **Unit suspect** |
| 2024-25 | S1266 | 1124.6 / 102.3 lakhs | 11,24,60,000 | 1,02,30,000 | 9.1% | Usable |

## 3. Findings

### F1. FY 2023-24 unit looks mislabelled (Critical)

- **Filings:** S1239, compared with S1204 and S1266
- **Original values:** `unit: "lakhs"`, `revenue: 8.91`, `profit: 0.77`
- **Confirmed:** Read as declared, revenue is ₹8.91 lakh. The previous year reports about 72 times as much and the next about 126 times as much.
- **Suspected:** The unit should be crores. Revenue would then be ₹8.91 crore, giving growth of +39.7% and then +26.2%. The two-decimal style also matches the crores filing (S1204); the other lakhs filings use one decimal.
- **Not evidence:** The 8.6% margin fits the neighbouring years, but margin is the same in any unit, so it says nothing about which unit is right.
- **Why it matters:** It decides whether the recent story is a collapse or steady growth.
- **Treatment:** Keep the filed value and unit. Flag it, and leave it out of growth, best/worst-year and headline figures. Show the crores reading only as a labelled hypothesis. Margin can still be used. For growth across the gap, use FY 2022-23 to FY 2024-25: +76.3% over two years, 32.8% a year compounded.
- **Affects:** Financial calculations and the narrative

### F2. Repayment filing predates loan registration filing by 204 days (High)

- **Filings:** S1102, S1190
- **Original values:** S1102 "Loan registered", filed `2020-01-20`; S1190 "Loan repaid", filed `2019-06-30`. Both are Sample Bank, `12000000`.
- **Confirmed:** The repayment filing (S1190) predates the registration filing (S1102) by 204 days. Lender and amount match. There is no loan or charge ID linking them.
- **Not established:** When the loan was taken or repaid. Neither transaction date is in the file, so this is an inconsistency between filing dates, not proof that repayment came first.
- **Not used as evidence:** S1190's ID falls between two IDs filed in 2022 and 2023. The file never says IDs were given out in date order, so this does not show that its date is wrong, and the application does not say so.
- **Why not:** ID order is not strict. S1129 is dated 41 days after S1130. S1190 could also relate to an earlier loan that is not in this file.
- **Why it matters:** Lawyers and lenders need to know whether a ₹1.2 crore loan is still outstanding.
- **Treatment:** Show both events at their filed dates, linked by a warning. Do not re-date S1190 or calculate a loan duration. Say that a repayment to the same lender was filed 204 days before the registration and that the records do not say whether it is for the same loan, not "loan closed" or "loan outstanding".
- **Affects:** Timeline and loan status only

### F3. Revised accounts for FY 2021-22 (High)

- **Filings:** S1166 (original), S1171 (revised)
- **Original values:** S1166, filed `2022-10-27`: 402.9 / 31.5 lakhs. S1171, filed `2022-12-15`, `note: "Revised"`: 412.9 / 29.8 lakhs.
- **Confirmed:** Revenue rose by ₹10.0 lakh (+2.5%) and profit fell by ₹1.7 lakh (-5.4%). No reason is given.
- **Inferred, low risk:** S1171 replaces S1166. It has the same form and year, a later date and a "Revised" note, but it does not name the filing it replaces.
- **Why it matters:** It changes the year's figures and next year's growth: +54.5% from the revised base, +58.4% from the original.
- **Treatment:** Use S1171 for calculations. Keep S1166 visible as superseded, with a before/after comparison. A later date alone must not count as a revision; without the note, it is a conflict.
- **Affects:** Financial calculations and timeline

### F4. Gap in financial reporting data for FY 2020-21 (High)

- **Filings:** No accounts or annual return is labelled FY 2020-21. The nearest accounts are S1129 (FY 2019-20) and S1166 (FY 2021-22).
- **Original values:** None for this year's revenue, profit or shareholders.
- **Confirmed:** This is a gap in financial reporting data, not a year without filings. Three filings were made during FY 2020-21 (April 2020 to March 2021): S1130 and S1131 (director changes, filed 2020-12-02) and S1129 (filed 2021-01-12, reporting on FY 2019-20).
- **Not established:** That the company failed to file. The file may simply be incomplete.
- **Why it matters:** The accounts move from a loss to a profit across this gap, so the year in which that happened is unknown.
- **Treatment:** Show an explicit "no accounts labelled FY 2020-21" slot and a broken line. Keep the three filings made in that period on the timeline. No zero and no interpolation. Describe FY 2019-20 to FY 2021-22 as a two-year change (+108.2%, 44.3% a year compounded), never as year-on-year.
- **Affects:** Financial calculations and timeline

### F5. S1081 appears twice (Medium)

- **Filings:** S1081, rows 7 and 8
- **Original values:** `filed: "29/10/2019"` and `filed: "2019-10-29"`; every other field is identical
- **Confirmed:** Both dates are 29 Oct 2019. The rows are the same filing after date normalisation, but they are **not** byte-identical. The file has no byte-identical rows, so a plain equality check finds nothing.
- **Why it matters:** Double-counting ₹2.15 crore of revenue, and duplicate React keys if ID is the key.
- **Treatment:** Collapse to one filing and keep both source rows in its provenance. If the same ID ever carries different values, report a conflict and do not merge.
- **Affects:** Financial calculations and timeline

### F6. One non-ISO date (Low)

- **Filings:** S1081, row 7
- **Original value:** `"29/10/2019"`. The other 18 rows use `YYYY-MM-DD`. No date is invalid or missing.
- **Confirmed:** It can only be DD/MM/YYYY, because 29 cannot be a month.
- **Why it matters:** `new Date("29/10/2019")` is invalid in JavaScript, and string sorting misplaces it.
- **Treatment:** Parse with explicit formats and keep the original string. A date such as `03/04/2020` would be read as DD/MM and flagged as ambiguous.
- **Affects:** Timeline, and duplicate detection

### F7. Three units are in use (Medium)

- **Filings:** S1014 (rupees); S1204 (crores); S1042, S1081, S1129, S1166, S1171, S1239, S1266 (lakhs)
- **Original values:** See section 2. Event filings use separate `_inr` fields.
- **Confirmed:** Mixed units are not errors in themselves. Only S1239 is suspect.
- **Why it matters:** Plotting raw numbers would put 1,840,000 beside 6.38. Plain JavaScript multiplication also introduces errors: `4.1 * 100000` gives `409999.99999999994` (S1042) and `1124.6 * 100000` gives `112459999.99999999` (S1266).
- **Treatment:** Convert once to whole rupees, with rounding, and keep the filed value and unit. An unknown or absent unit makes the value unusable; it does not default to rupees.
- **Affects:** Financial calculations

### F8. Revenue and profit trends (Info)

- **Filings:** All accounts in section 2
- **Original values:** See section 2

| Period | Revenue | Profit (₹ lakh) | Comparable? |
|---|---:|---|---|
| FY17 to FY18 | +423.9% | -3.1 to 4.1 | With care. The incorporation filing is dated 11 Jul 2016, so FY17 may be a part-year; the incorporation date itself is not given |
| FY18 to FY19 | +122.7% | 4.1 to 18.2 | Yes |
| FY19 to FY20 | -7.6% | 18.2 to -22.6 | Yes |
| FY20 to FY22 | +108.2% | -22.6 to 29.8 | Two-year change |
| FY22 to FY23 | +54.5% | 29.8 to 54.0 | Yes, on the revised base |
| FY23 to FY24 | withheld | withheld | No. See F1 |
| FY23 to FY25 | +76.3% | 54.0 to 102.3 | Two-year change |

- **Why it matters:** Percentage change in profit is meaningless when it crosses zero.
- **Treatment:** Where the sign changes, say "moved from profit to loss" and give rupee amounts. Give no causes: the file contains none. The FY 2019-20 loss, the loan filings and the director-change filings are close in time, but nothing links them. "Profit" does not say before or after tax, so label it "profit (as filed)".
- **Affects:** Financial calculations and narrative

### F9. Director changes (Medium)

- **Filings:** S1001, S1130, S1131
- **Original values:** S1001 directors `["Meera Joshi", "Arvind Rao"]`; S1130 "Director left", Arvind Rao, filed `2020-12-02`; S1131 "Director joined", Farah Khan, filed `2020-12-02`
- **Confirmed:** The filings leave Meera Joshi and Farah Khan on the board. No names conflict.
- **Not established:** The actual dates of leaving and joining, the reasons, or that one replaced the other. Only filing dates are given.
- **Why it matters:** Applying the two same-day filings in sequence would show a one-director board that may never have existed.
- **Treatment:** Group same-day changes. Say "directors according to these filings", not "current directors".
- **Affects:** Timeline only

### F10. Shareholder counts (Medium)

- **Filings:** S1015, S1043, S1205
- **Original values:** 2 (FY 2016-17), 2 (FY 2017-18), 5 (FY 2022-23)
- **Confirmed:** A net increase of 3 between the FY 2017-18 and FY 2022-23 returns. Six of the nine years have no annual return: FY 2018-19 to FY 2021-22, FY 2023-24 and FY 2024-25.
- **Not established:** When holders joined, who they are, or what they own. The allotment filing of February 2019 falls between these returns but is not shown to be the cause.
- **Why it matters:** "Three investors joined in 2019" is a tempting, unsupported story.
- **Treatment:** Show three separate observations, with no connecting line.
- **Affects:** Timeline only

### F11. Share allotment and capital (Medium)

- **Filings:** S1001, S1077
- **Original values:** `capital_inr: 100000`; `shares: 15000`, `raised_inr: 4500000`, filed `2019-02-15`
- **Confirmed:** ₹45 lakh was raised from 15,000 shares, an average of ₹300 each (calculated).
- **Not established:** Face value, premium, number of founding shares, investors, dilution or valuation. `capital_inr` does not say whether it is authorised or paid-up.
- **Why it matters:** Assuming a ₹10 face value would produce convincing but invented ownership percentages.
- **Treatment:** Show the raise and the ₹300 average. Do not add the two amounts together as "total capital", and do not count the raise as revenue.
- **Affects:** Timeline; one derived per-share figure

### F12. Other observations

| Filings | Observation | Severity | Treatment | Affects |
|---|---|---|---|---|
| Whole file | The top-level note reads "This company and every figure are made up." | **High** (presentation) | Show a visible disclosure | Neither |
| S1129 | FY 2019-20 accounts were filed 287 days after year end; other original accounts took 210 to 213 days | Info | Do not call it late. The file does not give the deadline that applied | Timeline |
| S1129, S1130, S1190 | The file is in ID order, not date order | Low | Sort by parsed date, then ID | Timeline |
| S1001, S1077, S1102, S1130, S1131, S1190 | `financial_year` is `null` | Info | Not an error: these are events. Do not count as missing years | Neither |
| Whole file, S1171 | `note` is a disclaimer at the top level and a revision marker on a filing | Low | Treat them as separate fields | Financial (via F3) |
| Whole file | Nothing covers FY 2025-26 | Info | State "data to 30 Oct 2025". Do not infer a missed filing | Timeline |
| All events | `filed` is the filing date, not the event date | Medium | Label dates "Filed on" | Timeline |

## 4. Architecture

One pure TypeScript function, with no backend, database or runtime AI. React only renders its result.

```
filings.json (read-only), or an uploaded file
  1 validate    unknown JSON -> typed rows + issues; bad rows are kept as "unreadable"
  2 normalise   dates, units to whole rupees; originals retained
  3 reconcile   group by ID, then by form + year; assign a status
  4 derive      metrics, growth, directors, loans, each with source IDs
  5 check       cross-filing findings: scale, chronology, gaps
  6 narrate     template sentences built from derived facts only
        -> CompanyReport -> React UI
```

**Core rules**

- **Every row is accounted for.** Each gets one status: `active`, `duplicate`, `superseded`, `conflict` or `unreadable`. A test checks that the statuses add up to the row count (here 17 + 1 + 1 = 19).
- **Trust is separate from status.** S1239 is `active`, but its year is marked `suspect`, so calculations exclude it while the UI still shows it.
- **Metrics cannot lose their source.** A metric holds a value *or* a reason it is unavailable, plus its source IDs and formula. Missing never becomes `0`.
- **Findings are data.** Each has a rule, severity, confirmed/suspected status, filing IDs, original values and treatment. The UI and the narrative read the same list.
- **No filing IDs in the logic.** Rules are general, so a changed dataset still works.

**Main rules**

| Rule | Logic |
|---|---|
| Duplicate | Same ID and equal after normalisation. Same ID but different content is a conflict |
| Revision | Same form and year, later date, and an explicit "Revised" note |
| Unit suspect | At least 20x away from *both* nearest usable years in the same direction, *and* another known unit brings it within 3x of both. Check years with two neighbours first and set suspects aside, then check the first and last years at lower confidence. A single pass gives the same result on this file, but could wrongly flag a last year whose only neighbour is itself suspect (for example, if S1266 had been filed as 11.246 crores) |
| Loan chronology | Same lender and amount, with the repayment filing dated before the registration filing |
| Reporting gap | Any year between the first and last accounts year that no accounts are labelled with. Filings made during that year are listed, not ignored |

The 20x and 3x thresholds are judgement calls. The largest genuine jump here is 5.2x, so S1239 is the only filing flagged.

**Trade-offs**

| Decision | Alternative | Why |
|---|---|---|
| Process in the browser | API and database | One company at a time. A backend adds failure points without benefit, and uploaded files stay private; the pure function can move to a server later |
| Whole rupees as `number` | Decimal library | Values are far below the safe-integer limit. Rounding at conversion is enough |
| Template narrative | LLM at runtime | Repeatable, testable and traceable; an LLM could invent causes. The cost is plainer prose |
| Exclude and flag FY 2023-24 | Auto-correct to crores | Correcting asserts something the file does not prove. The cost is a visible gap in the headline chart |
| General rules | Fix the known rows | More work, but survives a changed dataset |

**Stack:** React, TypeScript, Vite, Tailwind, Recharts and Lucide. **Vitest** was added because correctness is the main risk, and **Zod** because TypeScript types do not check JSON at runtime.

**Interface:** one page with an opening, revenue and profit charts, the written story, "Needs checking", a timeline, people and capital, and a register of every source row. Figures open their source filings.

## 5. Edge cases an evaluator might test

**In the supplied data**

1. FY 2018-19 is counted once, although its two rows are not textually equal.
2. FY 2021-22 shows 412.9 / 29.8, with 402.9 / 31.5 still reachable.
3. FY 2020-21 shows as a gap in accounts, not zero or interpolated, and S1129, S1130 and S1131 still appear as filed during it.
4. FY 2023-24 is neither silently corrected nor reported as a collapse.
5. The FY 2022-23 value of 6.38 crores plots as 638 lakhs.
6. S1190 is flagged, not hidden or re-dated, and filing dates are never presented as transaction dates.
7. Losses plot below zero, and no profit percentage is shown across a sign change.
8. Growth across a gap is not labelled year-on-year.
9. S1042 profit is exactly ₹4,10,000 and S1266 revenue exactly ₹11,24,60,000.
10. Filing dates do not move by a day in time zones behind UTC.

**If the dataset is changed**

11. Same ID with different figures; two revisions of one year; a revision without its original.
12. Unit missing, unknown, or written as "Lakh", "Cr" or "INR".
13. Numbers supplied as text (`"96.4"`, `"1,84,000"`); `null` versus a genuine `0`.
14. Impossible (`31/02/2020`) or ambiguous (`03/04/2020`) dates.
15. Unknown form types, which should appear on the timeline as unrecognised.
16. A suspect unit in the first or last year, where only one neighbour exists.
17. Zero revenue, which makes margin and growth undefined.
18. A director leaving who was never recorded as joining; partial loan repayments.
19. Empty `filings`, malformed JSON, or a single year.

## 6. Decisions (approved as recommended)

| # | Decision | Recommendation |
|---|---|---|
| D1 | FY 2023-24 on the chart | Leave it out of the trend line, and plot only the filed value, in ochre with "unit to verify". The crores reading stays in the finding and the evidence panel |
| D2 | Loan position | A repayment to the same lender was filed 204 days before the registration; whether it is the same loan is not known |
| D3 | Runtime AI | None |
| D4 | Added libraries | Vitest and Zod |
