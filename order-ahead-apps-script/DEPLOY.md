# Deploy the order-ahead intake (Google Apps Script)

The public order page has no server of its own. When a customer taps **Place Order**, the page sends the order and payment screenshot to a Google Apps Script web app on Carlo’s Google account. The script:

- appends a row to a Google Sheet
- saves the payment screenshot in a Drive folder (kept private)
- emails Carlo’s Gmail for every order
- returns an order number, which the customer sees on screen

**Do not deploy until Carlo approves the Google sign-in.** The website preview works without this, using a mock success response.

## What Carlo must approve

Carlo will be asked to sign in with Google and allow this script to:

1. **Edit a Google Sheet** he chooses (the order log)
2. **Save files in a Drive folder** he chooses (payment screenshots)
3. **Send email from his Gmail** for each new order

He should also confirm the Gmail address that should receive the alerts. Nothing is deployed, and no orders are sent, until he says yes and someone follows the steps below.

## 1. Prepare a Sheet and a Drive folder

Sign in to the Google account that should own the orders (Carlo’s Gmail).

1. Create a Google Sheet named **Basque Bloc Order Ahead**. You can leave it empty. The script will add an `Orders` tab and a header row on the first real order.
2. Open the Sheet and copy the ID from the URL:
   `https://docs.google.com/spreadsheets/d/THIS_IS_THE_SHEET_ID/edit`
3. In Google Drive, create a folder named **Basque Bloc Order Screenshots**.
4. Open the folder and copy the ID from the URL:
   `https://drive.google.com/drive/folders/THIS_IS_THE_FOLDER_ID`

Screenshots stay in this folder and are not made public. Carlo can open the link from the Sheet while signed in.

## 2. Paste the script and fill in the config

1. In the Sheet, go to **Extensions → Apps Script**.
2. Delete any placeholder code and paste the contents of `Code.gs` from this folder.
3. Fill in the `CONFIG` values at the top of `Code.gs`:

   - `SHEET_ID` — the Sheet ID from step 1
   - `FOLDER_ID` — the Drive folder ID from step 1
   - `NOTIFY_EMAIL` — Carlo’s Gmail address
   - `SHARED_SECRET` — a long random phrase, for example from a password manager

4. Save the script project (name it **Basque Bloc Order Ahead**).
5. Optional but useful: run `testSetup` from the editor (the function dropdown, then Run). Google will prompt for permission the first time. Confirm the Sheet name, folder name, and email in **Executions** or the log.

## 3. Deploy as a web app

1. Click **Deploy → New deployment**.
2. Click the gear next to **Select type** and choose **Web app**.
3. Settings:
   - **Description:** Order ahead intake
   - **Execute as:** Me (Carlo’s account)
   - **Who has access:** Anyone  
     The public website must be able to send the form. The shared secret still has to match. Do not choose “Anyone with a Google account,” or customers without a Google login cannot place an order.
4. Click **Deploy**.
5. Review and **Allow** the Google permissions (Sheets, Drive, and Gmail). This is the sign-in Carlo must approve.
6. Copy the **Web app URL**. It looks like:
   `https://script.google.com/macros/s/…/exec`

If you later change `Code.gs`, use **Deploy → Manage deployments → Edit → New version**, or the live URL will still run the old code.

## 4. Point the website at the script

1. Open `assets/order.js` in the website repo.
2. Paste the web app URL into `ORDER_ENDPOINT`.
3. Put the same secret from `Code.gs` into `ORDER_SECRET`.
4. Save, then publish the website only after Carlo has approved the preview.

Until `ORDER_ENDPOINT` is filled in, the order page stays in preview mode and shows a mock order number. No row, file, or email is created.

## 5. Test once, after deploy

1. Open the web app URL in a browser. You should see `{"ok":true,"service":"Basque Bloc order ahead"}`.
2. After the website is pointed at the endpoint, place one real test order with a dummy screenshot and a ₱160 item.
3. Check that:
   - the page shows an order number such as `BB-20261201-001`
   - a new row appears on the Sheet
   - the screenshot appears in the Drive folder
   - Carlo’s Gmail receives the alert
4. Delete the test row and test file if you do not want them in the log.

## Notes

- The website sends JSON as `text/plain` so the request stays a simple POST (this avoids a CORS preflight). Do not change that content type without testing from the live site.
- Order numbers are `BB-YYYYMMDD-001`, counting up in Manila time for that day.
- If two people place an order at the same moment, Google may still write two rows; each gets its own number from the current sheet.
- Payment screenshots can include account details. Keep the Drive folder private.
