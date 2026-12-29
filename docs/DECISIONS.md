# Decision log

How the work was steered, what was corrected, and why. The project was built with Claude Code.

## Ground rules set before any code

- Investigate the data and get approval before building.
- Use only the supplied dataset. Never modify it, drop records silently, or treat missing values as zero.
- Keep confirmed facts apart from suspicions, and give no reasons for business performance.

## Corrections made by the project owner

| First draft | Correction | Effect |
|---|---|---|
| FY 2020-21 had "no filings at all" | False: S1129, S1130 and S1131 were filed during it. No accounts or annual return is *labelled* with that year | Now a "gap in financial reporting data", and the finding lists filings made during the year. Covered by a test |
| "Loan repaid before it was registered" | Only filing dates are known. The repayment *filing* predates the registration *filing* by 204 days | Reworded everywhere. The page states that all dates are filing dates. Covered by a test |

## Corrections found by checking the AI's own work

| Problem | How it was found | Result |
|---|---|---|
| Claimed a one-pass unit check would wrongly flag S1266 | Ran the rule on the data: it did not | Claim withdrawn. Two passes were kept because a variant of the data does trigger the fault. Covered by a test |
| FY 2016-17 was described as covering "at most 264 days" | Review of filing dates against event dates | Now "may be a part-year", since the incorporation date is not given |
| `4.1 * 100000` gives `409999.99999999994` | Scripted conversion of every value | Rounded once, at conversion. Tested against exact rupees |
| The source table listed S1239 as plainly "Used" | Looking at the page | Now "Shown as filed, left out of growth" |
| Year labels collided and an end label was cut off on phones | Checking at 375 px wide | Two-line labels, and the end label moved |

## Approved choices

| Choice | Reason | Cost |
|---|---|---|
| Flag FY 2023-24, do not correct it | The file cannot prove the unit | A visible break in the chart |
| No AI inside the app | Repeatable and traceable; cannot invent causes | Plainer prose |
| Runs entirely in the browser | 19 rows and one company need no server | Data is fixed at build time |
| Zod and Vitest added | TypeScript does not check JSON at runtime, and correctness is the main risk | Two more libraries |

## Using the Stitch design

The project owner designed the desktop and mobile screens in Google Stitch. The look was adopted. The content was not, because checking it against `filings.json` found differences.

| In the Stitch code | Problem | In the app |
|---|---|---|
| "Source records" for 8 of 19 rows | Did not match the file. S1014 was changed from rupees to lakhs, S1166 revenue was 403 instead of 402.9, and S1001, S1077, S1102, S1130, S1131 and S1190 had renamed or invented fields | The source window shows the supplied record unchanged. A test compares every exported row with the file |
| "Incorporated in July 2016", "departed 2 Dec 2020" | Filing dates presented as event dates | Worded as filing dates |
| "Consistently profitable from FY 2021-22 onward" | Relies on FY 2023-24, whose unit is in doubt | States only what the usable accounts show |
| Dashed line joining FY 2022-23 to FY 2024-25 through the crores reading | Presents a hypothesis as a trend | Line broken; the filed value and the hollow "if crores" marker are both shown |
| "Net profit" and "net margin" | The filings do not say what kind of profit it is | "Profit as filed" and "margin" |
| "YoY Growth" over two-year changes | Not year on year | "Revenue change", with the years stated |
| FY 2020-21 gap hidden behind a button, a duplicate shown as a priority | The gap is rated High and the duplicate Medium | All four serious points are shown first |
| Shorter mobile page: 6 timeline entries, 4 points to check | Phone users would miss evidence | Same content at every size |
| Copy always reported success | False when the browser blocks it | Reports the failure and offers a download |

The first version followed the device's dark mode. The Stitch design is light only, so the app now is too.

## After the production-readiness audit

| Decision | Reason |
|---|---|
| `filings.json` is marked `-text` in `.gitattributes` | Git for Windows rewrote its line endings on clone, which changed its hash |
| Reconciliation status and calculation use are separate | A filing can be the accepted one for its year and still hold an amount that cannot be used. Such rows are never labelled "Used". The export carries both fields |
| Conclusions cite every filing they rest on | A loss count rests on every year checked, a percentage on both years, and a board count on departures as well as appointments |
| Missing counts read "Not available" | "0 directors" with no director filings would present missing data as zero |
| Generated Stitch code stays out of the repository | It contains altered copies of 8 records. `design/README.md` keeps the design reference without company data |

## The annotated file redesign

The project owner asked for a redesign based on real reference sites, which were opened and measured before any code changed. The new direction replaces the Stitch look.

| Decision | Reason |
|---|---|
| Evidence sits in a margin beside each statement | Tracing a figure to its filing is the point of the product |
| Profit is in ink, not green | A positive number is not automatically good news |
| Red is for losses only. Serious points and doubtful units moved to ochre | Before this, a real loss and an uncertain figure looked the same |
| A fall in revenue is not red | It is a change, not a loss |
| Four equal number cards became one main figure and two smaller ones | Equal cards gave everything the same weight |
| No scroll effects, custom cursors or animated counters | They delay reading, and a counter briefly shows false values |
| Financial pipeline unchanged | The redesign is presentation only |
