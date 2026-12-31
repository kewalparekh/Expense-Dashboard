# Expense dashboard

A three-page dashboard (Overview, Income, Expenses; works on phone and desktop) that reads your transactions from a Google Sheet.

```
Google Sheet  ->  Vercel serverless function (/api/transactions)  ->  dashboard page
```

The Google key stays on Vercel's servers. The page is protected by an access key you choose.

## Files

| File | What it does |
|---|---|
| `api/transactions.js` | Reads the sheet through the Google Sheets API |
| `public/index.html` | The page |
| `public/css/style.css` | Look and mobile layout |
| `public/js/config.js` | Currency, language, how many months to show, colours |
| `public/js/parse.js` | Understands your sheet columns |
| `public/js/calc.js` | Averages, forecast, recurring items |
| `public/js/charts.js` | The line, bar and donut charts |
| `public/js/render.js` | Overview, Income, Expenses and Upcoming pages |
| `public/js/budget.js` | Budget page |
| `public/js/insights.js` | Alerts, savings rate, trend chart, yearly bill planner |
| `public/js/review.js`, `api/review.js` | Review queue for uncategorized rows |
| `api/budget.js` | Saves budgets to a `Budget` tab in the sheet (needs **Editor** access) |
| `public/js/main.js` | Filters, drill-down, login |

---

## Step 1. Set up the Google Sheet

1. Go to sheets.google.com and create a new sheet.
2. Rename the bottom tab to `Transactions`.
3. In row 1 type these headers: `Date`, `Description`, `Amount`, `Category`, `Subcategory`.
4. Add any extra columns you like to the right (for example `Account`, `Paid by`, `Tag`). Each one automatically becomes a filter and a "Group by" choice.
5. Add a `Type` column: `Income` or `Expense` on every row. For income rows, `Category` is the source (Salary, Rental...). Rows with Type `Transfer` are ignored.
5b. Optional `Recurring` column: `Subscription`, `Recurring`, or blank. Optional `Frequency` column: `Monthly`, `Quarterly` or `Yearly` (Monthly if blank). Use the same `Description` each time a bill repeats.
5c. For the gas and electricity charts use Category `Utilities` with Subcategory `Gas` or `Electricity`.
6. Enter dates as `2026-12-02` and amounts as plain numbers (spending positive).

Copy your **Sheet ID** from the address bar: it is the long text between `/d/` and `/edit`. Keep it for Step 4.

## Step 2. Create the Google "robot" account that can read the sheet

1. Open console.cloud.google.com and sign in with the same Google account.
2. Click the project picker at the top, choose **New Project**, name it `expense-dashboard`, click **Create**, then select it.
3. Menu > **APIs & Services** > **Library**. Search **Google Sheets API**, open it, click **Enable**.
4. Menu > **IAM & Admin** > **Service Accounts** > **Create service account**. Name it `dashboard-reader`, click **Create and continue**, skip the optional steps, click **Done**.
5. Click the new account, open the **Keys** tab > **Add key** > **Create new key** > **JSON** > **Create**. A `.json` file downloads. Keep it private. Never upload it to GitHub.
6. On the service account page, copy its email (it looks like `dashboard-reader@expense-dashboard-123.iam.gserviceaccount.com`).
7. Go back to your Google Sheet, click **Share**, paste that email, set it to **Viewer**, untick "Notify people", click **Share**.

## Step 3. Put the code on GitHub

1. Unzip this package on your computer.
2. Sign in at github.com, click **+** > **New repository**. Name it `expense-dashboard`, choose **Private**, click **Create repository**.
3. Click **uploading an existing file**. Drag in everything from inside the unzipped folder (the `api` and `public` folders and the loose files). Hidden files like `.gitignore` may not show in your file browser; they are optional.
4. Click **Commit changes**.

## Step 4. Deploy on Vercel

1. Go to vercel.com and sign up with **Continue with GitHub**.
2. Click **Add New** > **Project**, find `expense-dashboard`, click **Import**.
3. Leave **Framework Preset** as **Other**. Leave build settings empty.
4. Open **Environment Variables** and add these four:

| Name | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Open the downloaded `.json` file in Notepad or TextEdit, select all, copy, paste here |
| `SHEET_ID` | The ID from Step 1 |
| `SHEET_TAB` | `Transactions` |
| `DASHBOARD_PASSWORD` | A long passphrase you choose. You type it on each new device |

5. Click **Deploy**. When it finishes, click the preview to open your site (an address like `expense-dashboard-xyz.vercel.app`).

## Step 5. Use it

- Open your site, type the access key, and your data appears.
- To preview the layout with fake data, add `/?sample` to the address.
- On a phone: open the site, then Share > **Add to Home Screen**.
- After adding rows in the sheet, tap **Refresh**.
- **Lock** forgets the key on that device.

## Changing things later

On GitHub open a file, click the pencil icon, edit, click **Commit changes**. Vercel redeploys in about a minute.

- Currency, number of months shown, colours: `public/js/config.js`
- What the dashboard displays: `public/js/render.js`
- Sheet columns it recognises: `public/js/parse.js`

## Updating an existing deployment

In your GitHub repo choose **Add file** > **Upload files**, drag in the new `public` and `api` folders, and click **Commit changes**. Same-named files are replaced and Vercel redeploys by itself. New files (`calc.js`, `charts.js`) are added.

## Troubleshooting

| Message | Fix |
|---|---|
| Wrong access key | Type the same value as `DASHBOARD_PASSWORD` |
| DASHBOARD_PASSWORD is not set | Add it in Vercel > Settings > Environment Variables, then Deployments > Redeploy |
| The caller does not have permission | Share the sheet with the service account email (Step 2.7) |
| Unable to parse range / tab not found | `SHEET_TAB` must match the tab name exactly |
| Requested entity was not found | `SHEET_ID` is wrong |
| Google Sheets API has not been used | Enable it in Step 2.3 |
| Missing header(s) in row 1 | Row 1 needs `Date`, `Amount`, `Category` |
| Key creation is disabled (work Google accounts) | Use a personal Google account for the project |

Environment variable changes only apply after a redeploy.
