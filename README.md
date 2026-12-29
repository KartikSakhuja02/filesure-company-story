# Filing story: Tarangini Packaging Private Limited

Turns the supplied `Filings/filings.json` into a readable story for CAs, lawyers and business owners. Every figure opens the filing it came from. The source file states that the company and its figures are made up, and the page says so too.

## Run it

```
npm install
npm run dev      # start locally
npm test         # needs Git, for the clean-clone check
npm run build    # typecheck and production build
```

## How it works

`analyseText()` in `src/pipeline` is a pure function: the same file always gives the same report. React only displays the result.

| Step | File | Job |
|---|---|---|
| Validate | `validate.ts` | Check each row. Unreadable rows are kept and listed |
| Normalise | `normalise.ts` | Dates, financial years, and units to whole rupees. Originals are kept |
| Reconcile | `reconcile.ts` | Give every row one status: active, duplicate, superseded, conflict or unreadable |
| Derive | `derive.ts` | Yearly figures, growth, directors, loans |
| Check | `findings.ts` | Inconsistencies, with original values and how each is handled |
| Narrate | `story.ts` | Fixed sentence templates over derived facts |

No filing ID or company name appears in the pipeline, and a test enforces that.

## Design

The page is laid out as an annotated file: every statement has its filings beside it. Each colour has one meaning, so a doubtful figure never looks like a loss. [design/README.md](design/README.md) has the colours, type and layout rules.

An earlier version followed two Google Stitch screens. Their generated code is not in this repository, because some of the "source records" typed into it differ from `filings.json`. The [decision log](docs/DECISIONS.md) lists what was changed.

## What it does with the difficult records

- **FY 2023-24 (S1239):** the filed value is kept and flagged as a suspected unit error, and left out of growth. The crores reading is a hollow, unverified marker.
- **FY 2020-21:** no accounts or annual return carry this label. It is shown as a gap in reporting data. S1129, S1130 and S1131 were filed during that year and stay on the timeline.
- **Loan (S1102, S1190):** the repayment filing predates the registration filing by 204 days. Neither is re-dated.
- **FY 2021-22:** the revised S1171 is used. S1166 stays visible as superseded.
- **S1081:** two rows match once their dates are normalised, so it is counted once.

All dates are filing dates. The records do not contain transaction dates.

## Limits

- The unit check uses two judgement-based thresholds: 20x away from neighbouring years, and within 3x under another unit.
- Templates read more plainly than free writing. That is deliberate: they cannot invent a cause.
- The dataset is bundled at build time. There is no upload screen or server.

Further detail: [investigation](docs/INVESTIGATION.md) and [decision log](docs/DECISIONS.md).
