# Import page: setup guide

The **Import** tab lets you upload a bank CSV, review the suggested rows, and add them to your Google Sheet.
Nothing is written until you press **Add rows to Google Sheet**, and existing rows are never changed or deleted.

## One-time setup

1. **Let the dashboard write to the sheet.** Open your Google Sheet, click **Share**, find the service account email
   (the one ending in `iam.gserviceaccount.com`) and change it from **Viewer** to **Editor**.
2. **Add the optional AI key (recommended).** Create a key at console.anthropic.com, then in Vercel go to
   **Settings > Environment Variables** and add `ANTHROPIC_API_KEY`. Without it, only your Rules tab categorises
   and everything else is marked "Review". Redeploy after adding it.
3. **Make a `Rules` tab** in the Google Sheet (bottom-left **+**). Row 1 headers: `Keyword`, `Category`, `Subcategory`, `Type`, `Recurring`, `Frequency`.
   Example rows:

   | Keyword | Category | Subcategory | Type | Recurring | Frequency |
   |---|---|---|---|---|---|
   | epcor | Utilities | Electricity | Expense | Recurring | Monthly |
   | netflix | Fun | Streaming | Expense | Subscription | Monthly |
   | payment thank you | | | Transfer | | |

   A keyword matches any description that contains it (capitals ignored). The longest matching keyword wins.
4. **Make an `Instructions` tab** (optional). Type plain sentences in column A, for example
   "E-transfers from Anita are Rental income" or "Anything at Shell is Transport, Fuel". Claude reads these for rows your Rules did not match.

## Using it

1. Open the dashboard, tap **Import**, and choose your bank's CSV file.
2. Check the column guesses (Date, Description, Amount or Debit/Credit). Fix anything wrong, then **Continue**.
3. Review the table. Green chips came from your Rules or from Claude, yellow "Review" rows need a category from you,
   and grey "Duplicate" rows (already in your sheet) are unticked.
4. Press **Add N rows to Google Sheet**, then **Refresh dashboard**.

## Notes

- Only the date, description and amount of unmatched rows are sent to Claude. Account numbers and balances are not.
- Rows of Type `Transfer` (credit card payments, moves between your accounts) are added to the sheet but left out of the dashboard totals.
- Your sheet needs a `Type` column to import income or transfers.
- To change the AI model, set `ANTHROPIC_MODEL` in Vercel (default `claude-haiku-5-5`).
