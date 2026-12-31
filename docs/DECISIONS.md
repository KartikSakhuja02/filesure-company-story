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
| Runs entirely in the browser | One company at a time needs no server, and an uploaded file stays private | Nothing is saved between visits |
| Zod and Vitest added | TypeScript does not check JSON at runtime, and correctness is the main risk | Two more libraries |

## Using the Stitch design

The project owner designed the desktop and mobile screens in Google Stitch. The look was adopted. The content was not, because checking it against `filings.json` found differences.

| In the Stitch code | Problem | In the app |
|---|---|---|
| "Source records" for 8 of 19 rows | Did not match the file. S1014 was changed from rupees to lakhs, S1166 revenue was 403 instead of 402.9, and S1001, S1077, S1102, S1130, S1131 and S1190 had renamed or invented fields | The evidence panel shows the supplied record unchanged. A test compares every exported row with the file |
| "Incorporated in July 2016", "departed 2 Dec 2020" | Filing dates presented as event dates | Worded as filing dates |
| "Consistently profitable from FY 2021-22 onward" | Relies on FY 2023-24, whose unit is in doubt | States only what the usable accounts show |
| Dashed line joining FY 2022-23 to FY 2024-25 through the crores reading | Presents a hypothesis as a trend | Line broken, and only the filed value is drawn. The crores reading was first a hollow marker too. It was removed: beside real values it read as data, most of all on a phone. It stays in the finding, the evidence panel and the export, as unverified |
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
| Financial pipeline unchanged | The redesign was presentation only. Later passes reworded some of its sentences, never its calculations |

## Evidence trail and year selection

| Decision | Reason |
|---|---|
| The evidence panel is not modal and never covers the header | Search, export and navigation have to stay usable while reading evidence |
| A filing belongs to a financial year by its label. Its filing date only counts when it has no label | Accounts are usually filed in a later year. FY 2019-20 was filed in January 2021, which is inside FY 2020-21 |
| No percentage is shown for FY 2017-18 | It would be measured from FY 2016-17, which may be a part-year. The story already left it out, but the table showed +423.9% |
| Chart values never animate | A moving number is briefly a wrong number |
| No animation library | CSS covers it, and nothing is added to the download |

## Timeline and page motion

| Decision | Reason |
|---|---|
| Only lines, markers and small sideways shifts animate. Text never fades in | A reader who scrolls quickly should never meet a blank page |
| The timeline is grouped by calendar year of filing | The filing date is the only date every record has. The records do not say when events happened |
| A hollow marker means an open point to check, and a key says so | Its meaning should not have to be guessed |
| Findings already open on arrival do not animate | Growing on load would push the page down under the reader |
| Small controls keep their size but accept a larger touch area | Bigger header buttons left too little room for a claim above the evidence panel on phones |
| On phones the evidence sheet is sized around the claim, not to a fixed share of the screen | A fixed share covered the opening paragraph on any phone shorter than 844px. The sheet gives way first, and its own content scrolls |
| The sheet sits above the on-screen keyboard, and the page holds still while someone types | A keyboard covers the page without resizing it, so the sheet would otherwise disappear behind it |

## The opening and the filing strip

| Decision | Reason |
|---|---|
| Two facts hang from the filings that support them | The page's idea, that every figure has a source, becomes its layout |
| Marks are evenly spaced, not to a time scale | Filings a month apart would be too close to read or tap |
| Only the filing with a doubtful unit is ochre | The loan order is confirmed and the unit is only suspected. One colour for both blurred that |
| "Unit requires verification", not "Not yet reliable" | The filing stands as filed. Only its unit is in question |
| On phones the strip scrolls, and comes after the main facts | Three uneven rows looked broken. The figures should not wait behind 18 filings |
| The two lines are left out when they would have to cross | The filing IDs beside each fact still name the source |
| The evidence line changes colour at the edge of the green, and the other two fade while it shows | One line to follow at a time |
| Directors left the opening | They competed with the three facts that matter first. People and capital names each one with its filings |
| The opening has its own short conclusion | `src/ui/conclusion.ts` words it from the report's figures, separately from the pipeline's narrative |
| "View 8 supporting filings" opens the evidence panel | The panel already lists each filing with its own part, so a second list on the page would repeat it |
| Search is a button on phones | The box was too narrow for its own hint. It opens in place of the section links, so the header keeps its height |
| With no room for both, the evidence covers the page and repeats the claim | A phone held sideways has about 260 px under the header. Upright, the claim still stays in view |
| A repeated ID shows one line for the filing and a status for each row | "Duplicate", "Active" and "Flagged" together read as one filing with three states |
| Revenue and profit follow the opening | They are what most readers come for. The written story then explains them |
| Axis labels thin out when years are close together | Shrinking them would make them unreadable, and a chart that scrolls hides the overall shape. The picker and the table hold every year |
| One filing in two rows counts once in the register too | The register counted rows and the timeline counted filings, so FY 2018-19 disagreed |
| The loan finding does not argue from the order of filing IDs | The file never says IDs were given out in date order, so it cannot show that a date is wrong |
| Source rows in a finding start closed | The words already say what they show. The rows are one press away, unchanged |
| Long IDs and names wrap instead of being cut | A shortened ID cannot be looked up. In the strip an ID over 16 characters takes more lines, not a wider mark |

## Uploading another company

| Choice | Why | Cost |
|---|---|---|
| Uploads go through the same `analyseText()` as the sample | One source of truth. A second path would drift | The pipeline had to be made safe for files it had never seen |
| The report gets a new React `key` for each company | All its state resets at once, with no list of things to clear | The whole page is rebuilt on each change |
| The file is held in memory only | Company records are private | A refresh loses it |
| A bad file is refused, a bad row is kept and listed | One mistake in a long record should not hide the rest | Two kinds of message to explain |
| Limits of 1 MB, 500 filings and 60 financial years | Every filing is drawn several times. 500 took about 2 seconds to appear on a desktop, and 10 with the processor slowed to a quarter to stand in for a phone | A longer record cannot be shown |

Checks with other companies' records found problems the sample could not show:

- The opening took revenue and profit from the latest year with usable revenue, so a profit or loss filed without revenue was missed. Each figure now has its own latest year, and a margin only ever uses one filing.
- The line to the latest revenue figure ended in empty space when a record had few filings. It now ends at the words.
- Accounts for the years 1 and 9998 would have built ten thousand empty years. A year now has to be between 1900 and 2099, within a span of 60.
- A form or unit called "constructor" was taken for a known one, because every JavaScript object has that name.
- Drawing a long record was slow because each chart label made the browser lay out the whole register again. A long register is now laid out only when it comes near the screen.

## First page, shorter report and story

| Choice | Why | Cost |
|---|---|---|
| The app starts with no company | A visitor should choose whose record they see. The sample is one press away | One more step before the report |
| The sample is fetched on request | It cannot appear by accident, and goes through the same path as any file | It needs the connection at that moment |
| Explanations, the yearly table, timeline records and later sections start closed | At 1440 px the page fell from 1,892 visible words to 681, and from 8,927 px to 4,280 | Detail takes one more press. Links and search open it by themselves |
| Every serious finding still shows its effect while closed | Hiding the reason a finding matters would hide the finding | A little more text |
| The film is drawn live from one clock | Pausing, stepping and replaying are only a different time, and any company works | More code than playing a video |
| Scene choice is separate from drawing | The words and figures can be tested without a browser | Two files to read together |
| The revenue line breaks at the pen and at gaps | An earlier version ran from the pen down to the zero line, which looked like a collapse | The line is not continuous while it is drawn |
| The doubtful figure is ringed on its own document, as filed | It shows the doubt without plotting the value beside trusted ones | The film does not show its size on the chart |
| The film is a layer over the page, not a native modal | The evidence panel has to open above it | Focus is kept inside by making the page behind inert |

## Summary first

A first-time reader found the report overwhelming, though much of it already started closed.

| Choice | Why | Cost |
|---|---|---|
| The page is a summary, with everything else in **Explore the full report** | A busy reader wants the figures, their direction and what to doubt. At 1440 px explanatory text fell from 424 words to about 170, and the page from 4,280 px to about 1,400 | The timeline, table and register take one press |
| One part of the report opens at a time | Six open sections would bring back the long page. **Show everything** is there for reading through or searching with the browser | Comparing two parts means opening everything |
| The second sentence is always the main reason for care | Folding the findings away must not hide a serious one | Good news never gets both sentences |
| Profit is compared in words, not as a percentage | A rate from or to a loss means nothing | The reader does the sum |
| "Sources" replaces filing IDs on the summary | IDs mean nothing to most readers. The panel still names every filing | One press to see an ID |
| The filing strip moved to the register, and its two hanging lines were removed | It explains the record, not the company | The opening is less distinctive |
| Milestones are chosen by fixed rules, at most five | The incorporation, first and latest usable accounts, last loss and largest share issue answer "what happened" for most records | Other filings are only in the timeline |

## Narration

| Choice | Why | Cost |
|---|---|---|
| Off until asked for, for each company | Nobody expects a report to start talking | One press to hear it |
| A recording for the sample, the device's voice for the rest | The sample can sound its best. An uploaded record must not leave the device | Uploads sound different from one device to another |
| The recording is matched by the file's hash and by its words | A company with the same name, or a changed sample, would otherwise hear someone else's figures | A change to the sample's wording needs a new recording. Until then the device reads it |
| Only voices that report `localService` | Many browser voices send the words to a server | Some devices get captions only |
| Local voices are ranked by quality, then accent | Being Indian English does not make a voice natural. Only its name says how good it is | A good voice with a plain name can be missed, so the reader can choose |
| The choice of voice is in the player | It matters only to someone listening, and only with a device voice | It cannot be set before the story opens |
| Pausing a device voice repeats its line | Browsers pause speech unreliably, and some never resume | A few words are heard twice |
| Timers watch the voice | Some browsers never announce that a line ended, and the story would freeze | A very slow voice could be given up on |
| The recording is made ready when narration is turned on, not when the story opens | Reading the file took over 2 seconds on a busy computer, and counted against a 5 second limit for the sound to start. A slow start was taken for a failure | The file is held in memory while that company is open |
| Slow and broken are told apart | An error or a refusal from the browser is believed at once. Silence is given 15 seconds, with one more request after 7 | On a very busy computer the picture can wait that long |
| Every spoken line has its own claim | One claim for a whole scene cited the incorporation for a question about profit | Scenes carry more data |

## Corrections to the player

- The latest revenue and a loss had separate scales, so two amounts of ₹50 lakh were 356 and 108 px long. One scale now serves both, there and in the yearly profit scene.
- The comparison was drawn as a line at the earlier year's level, straight through the year in doubt. Now the latest year stands up from zero, and the change is written over the chart, in space kept for it.
- The story said the record opened with an incorporation filed after other documents. It now opens with the earliest dated filing.
- A long unbroken company name shrank to 3 px. It now wraps at a readable size.
