# Nexora AI
An evidence workspace by Maithili Sawant · Release 1.5.0 · 26 December 2026

## Independent cloud deployment

[Open Nexora AI](https://nexora-ai-studio-ten.vercel.app) · [API health](https://nexora-ai-studio-ten.vercel.app/api/health)

The cloud edition uses React, TypeScript and Vite on Vercel. Vercel proxies the API to a Node service on Render. Guests can analyze files and download reports without an account while the free backend sleeps. The first sign-in after an idle period may take a minute. Supabase Auth verifies sessions and Postgres row-level security restricts each account to its own reports. The app never needs a service-role key. No accounts, keys or reports are imported from the previous host.

1. Apply the migration in `supabase/migrations` to a fresh Supabase project. Set the Auth Site URL to the production origin and allow the exact redirect `/api/auth/callback` on that origin. Enable email confirmations and configure SMTP before inviting public users. Google is optional. Configure its credentials in Supabase and set `GOOGLE_LOGIN=true` only after testing the provider.
2. With Node 24, run `npm ci --include=dev --ignore-scripts`, `npm test`, `npx tsc --noEmit`, then `npm run build:cloud`. Start Render with `npm run start:cloud` and health path `/api/health`. Set the server variables shown in `.env.example`. Use an exact HTTPS APP_ORIGIN without a trailing slash. One GROQ_API_KEY enables the shared model for authenticated users. Never give a secret a VITE_ prefix. For local development use `node --env-file=.env --import tsx worker/cloud.ts` and open http://localhost:3000.
3. Update the external API destination in `vercel.json` if forking. Keep the Vercel domain and APP_ORIGIN in sync. Only the production origin accepts writes. Guest detection skips the backend only when both session cookies are absent. A session cookie alone never authorizes a report read.
4. Verify login, logout, a second account, save, reload, PDF download, deletion and an AI follow-up. Limits are five AI requests per user and twenty across the single server per minute, reset on restart. Each account can save 100 reports. Original input files remain in the browser. A report can contain excerpts and filenames. Browser-local history is unsuitable for shared devices.

To verify a new backend configuration, set `NEXORA_VERIFY_ON_BUILD=true` on Render for one build. The postbuild check verifies that Supabase email confirmation is enabled and tests the configured model on synthetic arithmetic. It fails the build on a mismatch and logs no credentials or model output. This consumes a small amount of model quota. Set the flag back to `false` afterwards. This does not test inbox delivery.

The single-instance free service relies on provider quotas. Check deployment logs and monthly usage before sharing widely. The legacy hosted worker and optional FastAPI server below are separate deployment targets. Do not run the worker directly as a public Node API.

## Ask your own questions

Upload your own documents, paste text or attach a spreadsheet. The examples are optional. With a table containing Team, Hours, Cost and Status, try “Median hours by team”, “Total cost where hours are above 4”, “How many tickets are open?” or “Correlation between hours and cost”. The local engine matches column names and values, supports one numeric threshold at a time and separates the requested answer from full-table summaries. Check its interpretation of ambiguous terms. It does not run arbitrary code or perform live web searches.

Separate spreadsheet questions with new lines. The app evaluates up to twelve requests independently and explains unsupported operations. English is the default response language. Specify another language in your request to change it.

The public hosted site opens in guest mode. Anyone can analyze local files and download PDFs. History starts off for guests. Explicitly saved guest data can be read by other guests in this browser profile. Use **Sign in** for Groq and private online reports. Guest files and history do not transfer into an account. **Account & sign out** returns to guest mode, where another user can sign in. Browser history and saved PDFs use separate storage names per account, with the original private owner retaining the existing local data. These browser copies can be accessed by anyone with control of the browser profile. Use separate profiles on shared devices.

### One shared AI connection for the hosted edition

1. The signed-in workspace owner opens **Settings → Workspace AI**, enters a dedicated [Groq key](https://console.groq.com/keys), chooses a model and selects **Test and connect**. The server tests a short prompt before storing an encrypted credential. Only the owner can replace or disconnect it. A failed test preserves the previous connection.
2. Anyone already authorized to access the site can use that connection. Reload after setup, enter a question without files, press **Ask AI**. A follow-up can include the previous general exchange. General answers are labeled separately from file evidence and need independent verification.
3. For a file-based draft, opt in for that run to send the question, selected excerpts and calculated facts to Groq. Leave it off for local file analysis. The server limits draft requests to five per user and twenty per workspace each minute. A draft can use two provider attempts. Everyone shares provider limits and any costs billed to the owner.
4. Deployment requires the DB migrations and a gateway that strips untrusted identity headers and supplies authenticated user IDs and emails. Set the server secrets NEXORA_OWNER_EMAIL and NEXORA_WRAPPING_KEY (32 random bytes encoded as 64 lowercase hex characters). Keep the wrapping key stable across deployments. Alternatively configure GROQ_API_KEY and GROQ_MODEL directly on the server to override in-app management. Never put credentials in source, client variables or browser storage.

## Try the three-minute demo

1. Choose **What changed monthly revenue?**. It attaches a fictional CSV and a two-page PDF. Edit the question if desired, then select **Run analysis**.
2. Check total revenue of 681,600 across 12 months, the September low of 29,000 and December high of 96,800. Select a bar to inspect its value. The document describes a stock shortage and a campaign during the same months. This is evidence of timing only.
3. Open **Sources** for page references and **Activity** for the seven roles. Use the main PDF action or **Save in Nexora**. You can also open the PDF, share it on supported devices, or choose **View report text** to copy the findings. Ask a follow-up before starting another analysis to reuse the original attachments.
4. Choose **New analysis** and **Compare documents** to see the change in carry-forward allowance from four days to seven. Ask about an unrelated topic to see the review state. Marking reviewed records your decision on this device.
5. Try a UTF-8 CSV with Region and Sales columns. Ask “Average Sales by Region”. Use Settings to disable future history or clear saved reports.

## Attachments and saving on phones

- Tap **Attach files** and use the visible file picker. Add files one at a time or choose **Select multiple**. Each analysis accepts up to five files and 10 MB total. If the picker is blocked, use **Open in Chrome** on Android or **Copy app link** and sign in from your browser. You can also use **Paste data** for document text or spreadsheet rows.
- To share directly from Android, visit the signed-in app in Chrome and choose **Add to Home screen → Install** if available. Open the installed app once. In Files, select a supported document and choose **Share → Nexora** where offered. Check the filenames before running analysis. Incoming shares use a single-use in-memory handoff that expires after 90 seconds or when the worker stops. If the files expire, share them again.
- Use **Save PDF**, **Share or save PDF** or **Download PDF** depending on device support. **More PDF options → Download via workspace** sends report contents to the signed-in server for one HTTP attachment response. It creates no online copy and requires no copied link.
- If the host blocks downloads, **Save in Nexora** writes the PDF to this browser and checks the saved file. Use **Reports → Saved PDFs** to read or delete it. This uses device browser storage, separate from system Downloads and online storage. Other people using the same browser profile may see local data. Clearing site data can erase these files.
- To reopen a report across devices, use **Save online → Confirm save** and find it under **Reports → Online** while signed in as the same user. A saved report includes selected excerpts. Deleting the online copy invalidates its private link.

## Choose a build

| Edition | Processing | Included services |
| --- | --- | --- |
| Portable dist | Files processed in the browser | LangGraph JS, BM25 + word vectors, deterministic analysis, exact passages, optional installed browser model, local history, PDF |
| Public hosted site | Same browser analysis with an optional server copy | Signed-in private report storage, optional shared Groq connection for questions and drafts |
| Local server or container | Same UI and browser tools, plus parsed data sent to FastAPI | Python LangGraph, pandas and NumPy cross-checks, scikit-learn regression, optional Groq and Ollama drafts |

Local file analysis needs no provider account. Without a compatible installed browser model or an enabled provider, the app uses excerpts and calculations. The local server adds Python analysis. The portable distribution omits the private deployment identity.

### Comparing months in 1.3

- Run the business example to compare December directly with September. The difference of ₹67,800 equals 233.79% of September revenue. The table also shows the changes in orders and revenue per order. Open **Check the source records** to see which records supplied those values.
- Try “Compare revenue from June to March” to choose the baseline and end month. “June vs March” uses March as the baseline. A plain pair of month names uses calendar order. With no month names the report compares the highest revenue against the lowest.
- Use one year with one nonnegative sales or revenue value per English month name. Order details require positive whole counts at each endpoint. With a zero baseline only the absolute change is shown. The app counts nonblank records after the header. Calendar sorting does not change source identifiers.
- Report history keeps old snapshots unchanged. Run the original files again to generate a new comparison. The PDF and text versions include the same calculation.

### What changed in 1.1

- The redesigned workspace uses a live sample preview drawn from the bundled monthly CSV. The phone menu supports Escape and focus return. A reduced motion preference suppresses animations.
- For a single cycle of unique English months with revenue and positive integer order counts, the report compares the lowest and highest months with the previous calendar month where available. Explicit month names in the question narrow those comparisons. Changes in order count times average revenue per order and changes in revenue per order times average order count sum to the net change before rounding. These are accounting contributions. Timing alone cannot establish a cause. The sample includes a launch, a campaign without a control group and a shortage with unmeasured lost sales.
- The sample uses INR before returns. September fell 49.91% from August. December rose 39.08% from November. The peak-to-trough difference is ₹67,800. The returns total excludes August. Previously saved snapshots stay unchanged. Rerun with the source files to generate the new analysis.
- On the hosted edition, choose **Save online** and confirm to store a report, including filenames, findings, chart values and selected excerpts. Original uploads are excluded. Use **Reports → Online** to reopen or delete a copy. Clearing local history leaves online copies intact. Reattach original files to ask a follow-up after reopening.
- The worker relies on a trusted hosting gateway to supply authenticated identity. Never expose it directly to arbitrary client-supplied identity headers. The DB binding uses the included Drizzle migrations. Limits are 100 reports per account and 384,000 bytes per saved payload. The optional hosted Groq route requires explicit per-run consent and an active DB. File-based drafts are checked for citation indices and numeric support. Review all drafts.

### Start on Windows, macOS or Linux

The portable ZIP includes both builds. From its extracted directory, with Python 3.12 installed, run the following for browser mode.

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Visit http://127.0.0.1:8080 in a recent browser. Use localhost or HTTPS for browser APIs. For the server edition, run the following instead.

```sh
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS or Linux
# source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000. If working from Git without the built folders, first run the build commands below. Docker Compose builds its own web folder.

```sh
docker compose up --build
```

### Model gateway

For Docker Compose copy .env.example to .env and set the desired variables. For a standalone Python process, set the same environment variables in your shell before launching. The app never needs a key in the browser.

- For Groq, supply GROQ_API_KEY and GROQ_MODEL with a model enabled for your account.
- For Ollama, supply OLLAMA_URL and OLLAMA_MODEL with a reachable, trusted server and an installed chat model. An example URL on the same host is http://127.0.0.1:11434. In Docker use a trusted reachable host URL. The backend appends /v1/chat/completions.
- Check /api/health for configured provider names. This checks configuration only. Allow provider use for an individual run via the opt-in checkbox. A checked box allows the request, selected passages and summary metrics to leave the backend. With both providers configured, Groq runs first. Fees or account limits may apply.
- To use the server regression tool, attach a table with at least 30 complete, varying observations. Ask “regression: Revenue from Orders” using your actual column names. It fits the first 80% of complete records and tests on the remaining rows against a median baseline. Validate row order, data quality and leakage independently.

### Build and test from source

Use Node 24 and Python 3.12. The source includes npm's lockfile and pinned top-level Python requirements.

```sh
npm ci --ignore-scripts
npm test
node --import tsx tests/benchmark.ts
npm run build
npm run build:api
python -m pip install -r requirements.txt
python -m pytest -q
```

Use npm run dev for browser-mode development. The static build emits dist and the server build emits web. The hosted site checkout also supports npm run build:site, which generates dist/client and dist/server with its existing hosting manifest. For this target only, supply your own .openai/hosting.json with the shape `{"project_id":"YOUR_SITE_PROJECT_ID","d1":"DB","r2":null}` and configure the trusted identity gateway and database. The deployment identity is excluded from distributed source. Keep a separate copy of any standalone build before switching targets. The Dockerfile produces a single service, reads PORT and binds the UI and API to the same origin. Keep the private service behind access controls. Public multi-tenant hosting requires authentication, request quotas and deployment-specific privacy review. No production model endpoint or public repo is required to run this release.

## Architecture and contracts

```mermaid
flowchart TD
  A["Request and attachments"] --> B["Validate and extract"]
  B --> C["Memory and routing"]
  C -->|Documents| D["Hybrid retrieval"]
  C -->|Tables| E["Data analysis"]
  D -->|Mixed| E
  D -->|Text only| F["Select sources"]
  E --> F
  F --> G["Verify counts, totals and excerpts"]
  G --> H["Report and optional draft"]
  H --> I["Review, local history and PDF"]
```

- src/read.ts reads PDF text layers through PDF.js. For DOCX and XLSX it extracts only selected XML entries, rejects DTDs and entities, and reads cached cell values without running macros or formulas. CSV uses Papa Parse.
- src/engine.ts constructs a bounded LangGraph state machine. The seven roles are specialized functions. The supervisor routes according to the attached formats and mode. Document and table jobs are conditional. A prior question can supply up to 320 characters of context for follow-ups. No external search or autonomous action occurs.
- src/retrieve.ts uses BM25, mean 50-dimensional GloVe vectors, rank fusion, phrase and keyword coverage and a small English synonym list. It gates candidates on matching terms or aliases except for broad overview questions. It selects up to five passages with source diversity. Word vectors load on demand. The evidence remains available if vector loading fails.
- src/analysis.ts calculates on rows in file order, excluding missing values from averages. Numeric columns require 80% parsable nonmissing values. The chart samples long series and supports grouping by a named label. IQR fences are descriptive. Dates, currencies, percentages and identifiers need human interpretation.
- api/main.py exposes GET /api/health and POST /api/analyze. Send JSON with query, optional prior, cloud boolean, quotes of shape {file, loc, text} and tables of shape {file, headers, rows}. Use string cells. Responses carry summary, provider, experiment, statistics, checks, warnings and per-node trace. See /docs for the schema. The endpoint checks dimensions and bounds concurrent analyses to three per process. The service has no history read endpoint and no persistent server-side user store.
- api/gateway.py uses a provider allowlist, two attempts per provider, 7-second HTTP timeouts, bounded output, citation range and number checks. The browser falls back after 45 seconds. A draft always requires human review. These checks cannot prove that a source entails a claim.
- src/pdf.ts renders a PDF on the device. Settings can disable future history. Saved history includes queries, numeric summaries, charts, excerpts and review decisions. Storage is per origin and browser profile. Do not use a shared profile for confidential files. Original uploads are not saved in history. Reloading requires reattaching originals to run new questions.

## Limits and next release

Up to five files totaling 10 MB, 100 pages per PDF, 2,500 combined document passages, and 10,000 rows, 80 columns or 200,000 cells per sheet, whichever comes first. The server accepts up to 16 MB of serialized JSON. Only the first XLSX sheet is read. Scans need OCR. Complex layouts, headers, embedded charts, non-English queries, unsupported fonts, mixed units and Excel date serials can affect output. Use trusted uploads. Automated review checks are narrow.

In-flight work lives in memory. The hosted edition can persist individual reports across devices. It does not implement job recovery, PostgreSQL, ChromaDB, a transformer reranker or distributed jobs. It does not claim general free-form question answering with an unavailable model. The optional server has no built-in public account boundary. Keep it private.

## Credits

Icons by Lucide. Inter and Newsreader via Fontsource. DejaVu Sans for PDF generation, license included in public. Word vectors bundled via wink-embeddings-small-en-50d, derived from GloVe by Pennington, Socher and Manning. Third-party code and data remain under their respective licenses. Sample sales figures and policies are fictional. The PDF fixtures are included. Regenerating them with samples/make.py requires ReportLab.
