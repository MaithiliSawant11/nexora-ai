# Nexora AI release checks
26 December 2026 · Private browser edition and local server edition

## Repeatable tests

| Suite | Observed | Coverage |
| --- | --- | --- |
| npm test | 51 passed | Parsing limits, numeric edge cases, duplicates, grouping, text export, totals, cross-source period matching, graph paths, unrelated questions, task separation and unsupported operations, INR grouping, order decomposition, owner isolation, schema, consent, mobile file handling and PDF saving |
| python -m pytest -q | 13 passed | Request validation, typed numeric summaries, held-out regression, missing configuration, model opt-in, simulated rate limits, timeouts, bad citations and fallback |
| npm run build | Passed | TypeScript and browser build |
| npm run build:api | Passed | TypeScript and server UI |
| npm run build:site | Passed | Hosted browser assets and worker build |
| FastAPI TestClient | Passed | UI root, health and sample CSV served with HTTP 200 |

Python 3.12 and Node 24 were used. Pytest showed a dependency deprecation warning. Vite reported large bundles for LangGraph and the word vectors. The vector dictionary loads separately on document requests. An initial tsx command failed in this environment because it requested a local IPC listener. The checked-in test command uses the Node test runner with the tsx loader.

## Retrieval experiment

Run node --import tsx tests/benchmark.ts. There are ten synthetic handbook snippets, twelve English questions and one expected top page per question. The scores count matches to the label at rank one. This development set was used to tune alias coverage. It is too small for a claim of real-world accuracy. A question about cancellation was replaced during development because the evidence covered refunds only.

| Method | Correct first passage |
| --- | --- |
| BM25 | 9 / 12 |
| Mean GloVe vectors | 8 / 12 |
| Hybrid rank fusion, coverage and aliases | 12 / 12 |

The latest alias changes retrieved the expected result for “home office schedule” and all other questions on this development set. The overlap gate can miss related terminology. The benchmark measures retrieval only. No claim of LLM accuracy, faithfulness, inference latency or production availability follows.

## Browser walkthrough and fixes

- Confirmed missing-file feedback, sample loading, document page references, report navigation, follow-up review state and a PDF download. Extracted the PDF text to check its totals and source pages.
- Checked the two PDFs with carry-forward values of 4 and 7 days. Checked the combined example against the CSV total of 681,600 and mean of 56,800. A first draft showed the campaign but omitted the stock passage from the summary. The corrected browser run included both.
- Loaded independent synthetic DOCX and XLSX fixtures. The engine found the inventory delay, summed 50, 70 and 40 to 160 and calculated the 20% first-to-last decrease. All seven roles appeared in Activity.
- A question about an unrelated mission budget returned insufficient evidence and a review flag. Table summaries are still available for inspection.
- Final unit tests also cover grouped sales and references connecting high and low periods to the matching passages.

## 1.1 browser checks

- Chrome preview frames at 1440 × 900, 1280 × 720 and 390 × 844. After a second layout pass the laptop fits all three examples. Dark mode, the mobile drawer, focus return, report and export dialog were checked. The dev server logged a CSS hot-reload failure during formatting. A fresh page loaded the new styles and logged no application errors.
- axe-core checks with WCAG A and AA tags returned no violations for the tested workspace, report and mobile export views. This automated check does not establish conformance for every state.
- Saved a fictional report to an isolated development database and reopened it in a mobile layout. The standalone tab completed a PDF download. The test iframe did not signal a download event. Inspected the PDF and its extracted amounts, excerpt citations and pagination.
- The hosted gateway tests use in-memory SQLite and a simulated Groq response. No production model credentials were used.

## 1.1.1 attachment and save regression checks

A 390 × 844 Chrome iframe without permission for browser prompts, popups or downloads reproduced the blocked confirmation and local download. The direct file input accepted a CSV and a PDF together. The in-page confirmation saved to the preview database. A standalone preview session retrieved that report and downloaded the private PDF and local PDF. The three rendered pages matched. Pasting two spreadsheet rows produced the expected 26,500 sum. Tests check owner-only PDF access, attachment headers and invalidation on deletion. Actual Android WebView policies may still block system pickers and file downloads.

## 1.2 mobile checks

A 390 × 844 Chrome preview exercised the single and multiple file inputs, analysis with CSV and PDF attachments, private preview storage and the saved PDF link. A separate browser form simulated the installed app's multipart share request. Both file names appeared as removable attachments. The built worker returned a PDF for a simulated signed-in owner. These checks exclude physical Android installation, native share-sheet behavior and live account data.

## 1.3 report checks

The six added tests exercise direct comparisons, reverse direction, calendar sorting, nonblank record references, equal values, invalid orders, missing periods, zero baselines, duplicate months, cross-year data and mixed currencies. The mixed workflow now verifies four checks, including the comparison against the original records.

In Chrome the original CSV and PDF produced the September and December comparison. The 390 × 844, 1280 × 720 and 1440 × 900 report views fit their frames. The tested light and dark report states had no automated WCAG A or AA violations in axe. Both the device download and the preview database download completed. Extracted text matched across all three pages, including the two PDF citations. The preview uses an isolated database and simulated authenticated identity.

## 1.4 shared model and PDF regression checks

- The owner saved a simulated Groq connection. Two separate test users could ask questions with it. Tests cover denied management by guests, failed key replacement, encrypted persistence, missing consent, rate limiting and a file-free follow-up. The Chrome preview used fictional authentication and provider responses.
- An unfamiliar four-record table produced a filtered cost of 150. After a chart correction, Chrome displayed exactly the two matching records, 80 and 70. Other tests exercise grouped medians, numeric thresholds, distinct counts, missing evidence, statistics, a single-month lookup and document questions.
- In a 390 × 844 Chrome iframe with no download or popup permission, Save in Nexora persisted a PDF across a full reload. Both pages opened in the reader. The result state returned zero automated axe violations. Standalone Chrome completed both local and same-tab server attachment downloads. The server test rejects cross-origin submissions and checks that the export creates no saved report.

## 1.5 public guest checks

Anonymous requests return a guest marker for the account check. Tests verify denial of private reports, PDF endpoints, shared AI and connection management without a signed-in identity. The owner and other signed-in users receive separate account information. Chrome guest views at 390 × 844, 1280 × 720 and 1440 × 900 passed the automated accessibility checks. The guest sample returned 681,600. The guest sign-in dialog and report also passed the mobile accessibility checks.

## Validation limits

The 1.2 GitHub Actions build passed, including Docker. Physical Android behavior, live account storage and external inference providers still need separate validation. Model calls in automated tests are simulated.
