# FileSure: every company has a story

A single-page app that turns a company's filings into a short financial report and an animated story, for CAs, lawyers and business owners. Each figure and statement links to the filings behind it, and anything the records leave in doubt is marked.

It starts with no company. Choose a filings JSON file, or **Explore sample company** for the supplied `Filings/filings.json` (Tarangini Packaging Private Limited). That file says the company and its figures are made up, and the report says so too.

![The summary at 1440 px](design/screenshots/desktop-1440.png)

## Run it

Needs Node 22.12 or later, 24 or 26. There are no environment variables, API keys or external services.

```
npm ci
npm run dev        # development server
npm test           # all tests
npm run typecheck  # types only
npm run build      # types, then a production build in dist/
npm run preview    # serve that build
```

`npm test` needs Git. The tests of the story and its recording play in real time, so they run last, on their own. The browser tests also need an installed Chrome or Edge, and are reported as skipped without one. Set `BROWSER_PATH` if yours is somewhere unusual.

## How it works

```
sample, on request ─┐                                                                                 ┌─> report
                    ├─> validate -> normalise -> reconcile -> derive -> check -> narrate -> CompanyReport ─┤
chosen file ────────┘                                                                                 └─> scenes -> film
```

`src/pipeline` is a pure function: the same file always gives the same report. React only displays the result. The sample and an uploaded file both go through `analyseText()`, so there is one set of rules. The supplied file is shipped as it is, fetched only when someone asks for the sample, and never changed.

| Step | File | Job |
|---|---|---|
| Validate | `validate.ts` | Check each row. Unreadable rows are kept and listed |
| Normalise | `normalise.ts` | Dates, financial years, and units to whole rupees. Originals are kept |
| Reconcile | `reconcile.ts` | Give every row one status: active, duplicate, superseded, conflict or unreadable |
| Derive | `derive.ts` | Yearly figures, growth, directors, loans |
| Check | `findings.ts` | Inconsistencies, with original values and how each is handled |
| Narrate | `story.ts` | Fixed sentence templates over derived facts |

A calculated figure carries the IDs of its source filings, or the reason it is unavailable. The rules contain no filing IDs or company names, and a test enforces that. There is no AI in the app.

The interface is in `src/ui`. `claims.ts` works out what each filing contributes to a statement, and `EvidencePanel.tsx` shows it beside that statement, with the original record.

## The report

It opens as a summary for someone with half a minute:

- **Three figures:** latest revenue, latest profit or loss, and how many important issues need review. Each comparison names its years, and two years apart is never called a yearly change.
- **The company in two sentences:** how the figures have moved, then the most important reason for care. `src/ui/brief.ts` writes them from fixed templates over the report. A serious issue is always named there, even though its explanation is folded away.
- **What needs attention**, one chart of revenue and profit, and up to five milestones.

**Explore the full report** holds the rest: yearly figures, timeline, findings, written account, people and capital, and the register with the filing strip. One part opens at a time, or **Show everything** opens them all. Links, search and the story open whatever they lead to. Every figure on the summary has its sources one press away.

## The story

**Play the story** shows the same report as a short film in the browser. Nothing is rendered in advance, and no outside service is used.

- `src/story/scenes.ts` is a pure function from `CompanyReport` to a list of scenes. It chooses scenes from what the record holds and calculates no figures of its own. A company with a doubtful year, one with only losses and one with no accounts each get different scenes. A record with too little in it gets no story, and the page says why.
- `src/story/thread.ts` is the one line that runs through every scene: a rule on the first document, the zero line, revenue, the ring round a doubtful figure, and the line the filings stand on.
- `src/story/Stage.tsx` draws one moment from a scene and a time. `Film.tsx` keeps the time and the controls, and loads only when asked for.

**Narration** is off until someone turns it on, beside Play or in the player. It tells the same facts in plainer words, one short line at a time, and those lines become the captions.

- `scenes.ts` writes the lines with each scene, from the same report values. `spoken.ts` turns "₹96.4 lakh in 2017–18" into words a voice can read. Filing IDs are never read out.
- The bundled sample has a recording, `src/story/narration/sample-voice.m4a`, made with the Kokoro voice model and its British voice `bf_emma`. It is fetched only when narration is turned on. `track.ts` uses it only if the sample's SHA-256 and every recorded line still match, never by company name. The recording leaves out two facts, a dip and a missing year, so the player writes them under the caption.
- Any other company is read by the device's own English voice. Voices named as natural or premium come first, then plain ones, and accent only decides between equals. Only voices that report themselves as local are used, so nothing about the company is sent anywhere. With two or more, **Voice** in the player lets the reader choose and preview one. The recorded voice is not available for uploads: making it needs a 90 MB model, too much to download for one story. How an upload sounds therefore depends on the device.
- With no such voice, or if it fails or is blocked, the player says so and goes on with captions.

The sound sets the pace: the recording's clock moves the picture, and with a device voice each scene waits for its last line and its drawing. After a pause the recording resumes exactly, and a device voice repeats the line it was in.

Each line names the sources for what it says, which open beside the story and pause it. A question about a loss and a later profit cites both years' accounts. With reduced motion, scenes are shown finished, the reader moves on when ready, and **Listen** reads out one scene. Keys: space or K to pause, left and right for scenes, M for narration, Escape to close.

Some techniques (paper that overshoots as it lands, a two-pass highlighter, a line that draws itself, one fixed horizon) were learned from [claude-animation-skills](https://github.com/artemnovitckii/claude-animation-skills) (MIT). The drawings and code here are original.

## Using a company's file

1. Choose a file on the first page, or drop one anywhere on it. **Download sample JSON** gives the supplied file to work from.
2. The report and story are built for that company alone, labelled "Uploaded data" with the file's name.
3. **Change file** replaces it, or opens the sample. **Start over** goes back to the first page, and so does refreshing.

**Privacy.** The file is read and analysed in the browser. It is not sent anywhere or saved, and the page forgets it on refresh. The app has no server.

**Format.** One object with a `company` name and a list of `filings`:

```json
{
  "company": "Example Private Limited",
  "filings": [
    { "id": "A1", "form": "Incorporation", "filed": "2019-04-02", "directors": ["First Person"], "capital_inr": 100000 },
    { "id": "A2", "form": "Accounts", "filed": "2020-10-30", "financial_year": "2019-20", "unit": "lakhs", "revenue": 120.5, "profit": 8.2 }
  ]
}
```

| Form | Its fields, besides `id`, `form` and `filed` |
|---|---|
| Incorporation | `directors`, `capital_inr` |
| Accounts | `financial_year`, `unit` (rupees, lakhs or crores), `revenue`, `profit` |
| Annual return | `financial_year`, `shareholders` |
| Share allotment | `shares`, `raised_inr` |
| Loan registered, Loan repaid | `lender`, `amount_inr` |
| Director joined, Director left | `name` |

Dates are `YYYY-MM-DD` or `DD/MM/YYYY`. Any mix of forms will do, and the list may be empty. `"note": "Revised"` marks accounts that replace earlier ones. A `note` beside `company` is optional.

**What is checked.** There are two levels:

- *The file cannot be used:* not valid JSON, no company name, no list of filings, or over a limit. The page says why. A company already open stays.
- *Some rows have problems:* a missing figure, unknown form, unreadable date or unrecognised unit. The story is built from the rest. Those rows are listed with the reason, and nothing is filled in.

**Limits.** 1 MB, 500 filings, and accounts spanning up to 60 financial years. The size is checked before the file is read. The other two keep the page responsive, and catch a mistyped year that would add decades of empty ones.

The code is in `src/upload.ts` (reading and limits), `src/ui/FileChooser.tsx` (shared by the first page and the dialog) and `src/App.tsx` (which company is shown). Changing company gives the report a new React `key`, so no search, filter, year or open panel is left from the last one.

## How difficult records are handled

The examples are from the sample. The rules apply to any file.

| In the file | Treatment |
|---|---|
| **Duplicate:** S1081 is in two rows, with its date written two ways | Counted once, because the rows match when the dates are normalised. Both rows stay visible |
| **Revision:** FY 2021-22 has S1166 and a later S1171 marked "Revised" | S1171 is used. S1166 stays visible as superseded. A later date alone would be a conflict, not a revision |
| **Missing year:** no accounts or annual return is labelled FY 2020-21 | Shown as a gap, never as zero or an estimate. Growth across it states how many years it covers |
| **Units:** accounts use rupees, lakhs and crores | Converted once to whole rupees. The filed value and unit are kept |
| **Doubtful unit:** S1239 (FY 2023-24) declares ₹8.91 lakh, between years of ₹6.38 crore and ₹11.25 crore | Shown as filed, flagged, and left out of growth. The crores reading is shown only as unverified |
| **Loan order:** a repayment (S1190) was filed 204 days before the registration (S1102) | Both stay at their filed dates. The records do not say whether they concern the same loan |

**Why doubtful values are kept.** The file can show that a value is unlikely, but not what the right one is. Correcting it would present a guess as a filed fact, and removing it would hide the problem. So it stays visible, with its source, and out of the calculations that depend on it.

**Financial years and filing dates.** A financial year runs from April to March and is what a set of accounts covers. A filing date is when the document was filed, usually in a later year: the FY 2019-20 accounts were filed in January 2021. Figures are grouped by financial year, and the timeline by filing date. The records never say when an event or transaction took place, so the app does not either.

## Assumptions and limits

- A unit is flagged when a year is at least 20 times away from its neighbours and another unit brings it within 3 times. Both thresholds are judgement calls.
- "Profit" is shown as filed. The records do not say whether it is before or after tax.
- FY 2016-17 may be a part-year, so growth is not measured from it.
- Directors, shareholders and loans are as recorded in these filings, not confirmed as current.
- One company is shown at a time. Only this JSON format is read.
- A record near the 500-filing limit takes about 2 seconds to appear on a desktop, and could take 10 on a slow phone.
- The main JavaScript is one bundle of about 276 kB gzipped. The film adds about 14 kB when it is first wanted, and the recording 613 kB if narration is turned on.
- The film and its narration have been checked in Chrome on Windows only, not on a real phone, in Safari or with a screen reader.
- On a very busy computer the voice can take several seconds to start. The picture waits for it, and says so. After 15 seconds without sound the story goes on with captions, and offers to try again.
- The recording is matched with a browser feature that needs https or localhost. Elsewhere the sample is read by the device's voice.

## Further reading

- [Investigation](docs/INVESTIGATION.md): what is in the dataset, and what it does and does not prove
- [Decision log](docs/DECISIONS.md): corrections, choices and their costs
- [Design](design/README.md): colours, type, layout and more screenshots
