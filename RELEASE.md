# Aether · Release guide

[Live website](https://aether-data-studio.onrender.com/) · [Guest demo](https://aether-data-studio.onrender.com/demo) · [Example CSV](https://aether-data-studio.onrender.com/samples/0.csv) · [Render API](https://dashboard.render.com/web/srv-dcc1q3kipgvc738lqf50) · [Render static site](https://dashboard.render.com/static/srv-dcptja56e07s73f09hs0)

## First report

1. Try the sales demo without registering. The synthetic sample has 48 rows and 343,200 in revenue. Set the Product filter to Chair to see 87,800 over 12 rows. Use the CSV download to verify the figures.
2. Sign in for personal files. Drag a CSV, XLS or XLSX onto the home page or use Upload. The file only goes to the server after upload confirmation. A public Google Sheets tab can also be imported as a CSV snapshot. Access and browser cross-origin settings can prevent this. Use CSV for restricted sheets.
3. Review the inferred measure, aggregation, category and date. Check that the units make sense. The report shows up to 10 categories and the last 120 recorded periods. The filter and calculations use the complete file. The instant report is deterministic, so it works even when Gemini is unavailable.
4. Open Query or Chat for Gemini questions, including follow-ups in the same conversation. File questions send metadata, text and recent calculation context to Gemini. Gemini proposes operations and the API validates and computes them. Inspect the calculation and underlying values. A valid calculation can still reflect a mistaken interpretation.
5. Pin results, rename, drag and resize them on Dashboard. Open Reports & sharing to rerun selected questions or instant charts against another file. The original file stays intact. Standalone questions with explicit filters work best. Chart display overrides apply to the current view.
6. Print an instant report with a custom heading or export a query from its results. To collaborate, share selected charts with another registered username. They can pin independent copies. Public links expire after seven days and can be revoked. Review every chart before sharing. Deleting a source does not delete previously pinned charts, shared snapshots or downloaded copies.
7. Schedule a standalone question from Query. Check Reports & sharing for the latest in-app summary. The first run is due within the next worker check. Inactive services catch up when awake. Monthly schedules use a 30-day interval. Schedules follow saved changes to that dataset. Uploading a different file creates a new ID.

## Hosting and optional configuration

The Dockerfile builds the Vite client and serves it with FastAPI. Render tracks main, uses the PORT environment variable and checks /health. Neon stores metadata, files by default, history, dashboard state, schedules and publications. New tables are created on startup. Existing accounts and datasets need no manual migration.

Use the service's [Environment settings](https://dashboard.render.com/web/srv-dcc1q3kipgvc738lqf50/env). Keep secrets out of the repository. The following integrations are opt-in.

| Capability | Configuration and checks |
| --- | --- |
| Core | Keep DATABASE_URL, SECRET_KEY and GEMINI_API_KEY configured on the service. Verify /health reports ok, postgresql and gemini. A separate real question is needed to check provider quota. |
| Google Sign-In | GOOGLE_CLIENT_ID for a web client with the live origin authorized in Google Cloud. Only verified Gmail is accepted. Existing password accounts remain separate. Test a new identity and rejection of a mismatched audience. |
| Object storage | S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION and optionally S3_ENDPOINT_URL. Use a private bucket and set a lifecycle policy for superseded objects. Existing database blobs remain readable. Test restore after restart before enabling for users. |
| Redis | REDIS_URL for a private Redis service. Prefer TLS. Cached Gemini plans are scoped to account, file version, schema, question, model and context for ten minutes. Calculations are rerun. |
| Worker | By default a thread polls the schedule table every minute. For an independent worker set EMBEDDED_WORKER=0 on the web service and run python -m services.worker from backend with the same storage, database and Gemini settings. |
| Billing | Keep disabled until reviewed. Set APP_URL to the HTTPS origin, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRO_PRICE and STRIPE_BUSINESS_PRICE. Configure the portal and send customer.subscription.created, updated and deleted events to /api/connect/webhook. Use Stripe test mode first. Subscriptions change question allowances to 10, 50 or 200 per UTC day. These are application checks on query history, not hard spend controls. Existing upload limits remain unchanged. |

## Automatic production deployments

The main URL uses a Render static site. Its build runs `python backend/build_samples.py` with pandas 2.2 and FastAPI installed, then `npm ci --prefix frontend && npm run build --prefix frontend && node frontend/build-static.mjs`. Publish `frontend/dist`. Set `VITE_STATIC_SAMPLES=true` and `VITE_API_URL=https://aether-analysis-workspace-w7u3.onrender.com` on this static site. The API permits that site's exact origin. No database credentials or Gemini keys belong in the client.

The original Render URL still serves a same-origin client built by the Dockerfile. The previous Netlify URL redirects to the static site. Visitors switching origins must sign in again. Free web services sleep after 15 idle minutes. Sample charts, filters and downloads run on the static site independently of API availability. Private operations wait for the API. Check both services after a release.

## Checking a projection

Use three or more distinct periods. Choose a sum for transactions or an average for repeated readings. Missing pairs are omitted. Linear regression uses elapsed steps between observations. A moving average recursively averages the last three values. Future labels use the typical step size. For irregular times, check those labels before relying on the projection. The chart shows up to 180 recorded points and the calculation uses the full valid series.

What-If applies the adjustments in order to a temporary copy. Setting a value preserves blank cells. Compare the originals with the adjusted means or totals. Optional projections fit a separate linear trend to each series. Changing one field does not infer changes to other fields.

## API deployment verification

Push to `main` or merge a pull request into it. [Deploy Aether to Render](https://github.com/Shikhar8888/Gen-AI-Analysis-for-Non-Technical-Users-/actions/workflows/deploy-render.yml) sends the service's deploy hook a POST request. The workflow needs no checkout or GitHub write permissions. Feature branches and pull requests do not deploy to production.

The run turns green when [the live health check](https://aether-analysis-workspace-w7u3.onrender.com/health) reports the pushed commit and a working PostgreSQL connection. If several pushes arrive together, follow the newest run. If verification times out, check the build and startup logs in Render and compare the live `commit` with the latest SHA on `main`. A timeout does not roll back a deployment.

If the hook changes, copy it from the service's **Settings → Deploy Hook** and update `RENDER_DEPLOY_HOOK_URL` in **GitHub → Settings → Secrets and variables → Actions**. Keep it out of files and logs. The workflow is restricted to this repository's ID. If you later enable Render's native GitHub integration, use a single deployment trigger to avoid duplicate builds.

## Verification

From backend with Python dependencies and pytest installed, use an isolated SQLite DATABASE_URL, no provider keys and run the commands below.

```sh
python -m pytest -q
python -m tests.scale_check
```

From frontend run npm ci followed by npm run build. The local concurrency check computes 20 filtered reports on 50,000 synthetic rows with four threads. It checks each sum independently. It does not measure network time, database throughput, Gemini accuracy or production capacity.

## Limits before wider rollout

- The free service may sleep. Pandas still needs working memory for each active analysis. The 24 MiB dataframe cache is separate from working memory. Measure real traffic and peak RAM before increasing limits. Monitor API latency, model errors, cloud save conflicts and repeat use.
- Dashboard sync uses revision checks and a two MB payload cap. Wait for Cloud synced before switching devices. On a conflict, save local changes separately before reloading.
- Sharing creates read-only copies with up to ten single-series charts and 120 points per chart. No live co-editing or organization roles. Keep public URLs private unless the data can be published.
- Voice recognition depends on browser support. Hindi and Hinglish are prompt and speech options. The interface is English. Country maps match common English names and may omit unmatched places. Boundaries come from Natural Earth via world-atlas.
- Review all optional providers in a staging environment before activation. Billing, external storage, OAuth and scheduled processing on separate infrastructure need independent integration checks. No automatic charge or paid service is required for the default deployment.


## Local release results

The 91 automated cases passed. In the four-thread computation check, 20 of 20 totals matched the independent sums. Median latency was 143 ms and the 95th percentile was 168 ms on the test machine. This is a local compute benchmark only.
