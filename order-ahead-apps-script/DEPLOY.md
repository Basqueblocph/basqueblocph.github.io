# Deploy the order-ahead intake (Google Apps Script)

The public order page has no server of its own. When a customer taps **Place Order**, the page sends the order and payment screenshot to a Google Apps Script web app on Carlo’s Google account. The script:

- appends a row to a Google Sheet
- saves the payment screenshot in a Drive folder (kept private)
- emails **both** Donabelle Castor-Abellana (`dcastorabellana@gmail.com`) and Carlo (`abellanacarlojay@gmail.com`) for every new order
- returns an order number, which the customer sees on screen

**Do not deploy until Carlo approves the Google sign-in.** The website preview works without this, using a mock success response. `ORDER_ENDPOINT` in `assets/order.js` stays empty until the web app URL is ready.

## What Carlo must approve

Carlo will be asked to sign in with Google (use **abellanacarlojay@gmail.com**, the account that should own the Sheet, the Drive folder, and the outgoing mail) and allow this script to:

1. **Edit a Google Sheet** on his account (the order log)
2. **Save files in a Drive folder** on his account (payment screenshots)
3. **Send email from his Gmail** for each new order, to both `dcastorabellana@gmail.com` and `abellanacarlojay@gmail.com`

Nothing is deployed, and no orders are sent, until he says yes and someone follows the steps below.

## Preferred route: clasp on the box

`clasp` (the Apps Script CLI) is installed at `/home/box/.local/bin/clasp` (v3.4.1). The project files live in this folder (`Code.gs`, `appsscript.json`). This is the most practical path on a headless box: Carlo approves a normal Google OAuth login, then the rest can be done from the command line.

### Stop here until Carlo signs in

From this folder, the next command is:

```bash
export PATH="/home/box/.local/bin:$PATH"
cd /workspace/basquebloc-site-article/site/order-ahead-apps-script
clasp login --no-localhost
```

`--no-localhost` prints a Google sign-in URL instead of opening a browser. Carlo should:

1. Open that URL
2. Sign in as **abellanacarlojay@gmail.com**
3. Review and allow clasp to manage his Apps Script projects
4. Paste the authorization code back into the terminal

Do not start this command until Carlo is ready to approve the sign-in. Do not use any other Google account or a saved token from someone else.

### After the login succeeds

1. In Drive, while signed in as Carlo, create:
   - a Google Sheet named **Basque Bloc Order Ahead**
   - a Drive folder named **Basque Bloc Order Screenshots**
2. Copy the IDs from the URLs:
   - Sheet: `https://docs.google.com/spreadsheets/d/THIS_IS_THE_SHEET_ID/edit`
   - Folder: `https://drive.google.com/drive/folders/THIS_IS_THE_FOLDER_ID`
3. Put those IDs into `CONFIG.SHEET_ID` and `CONFIG.FOLDER_ID` in `Code.gs`.
4. Set `CONFIG.SHARED_SECRET` to a long random phrase, and put the same value in `ORDER_SECRET` in `assets/order.js`. The alert addresses are already filled in and should be left as they are.
5. Create the Apps Script project and push the code (this only happens after login):

```bash
export PATH="/home/box/.local/bin:$PATH"
cd /workspace/basquebloc-site-article/site/order-ahead-apps-script
clasp create --type standalone --title "Basque Bloc Order Ahead"
clasp push --force
clasp deploy -d "Order ahead intake"
clasp deployments
```

6. The deployment list includes a web app URL like `https://script.google.com/macros/s/…/exec`. If the first deploy is not shown as a web app, open the project with `clasp open` and use **Deploy → New deployment → Web app** once:
   - **Execute as:** Me
   - **Who has access:** Anyone
7. Optional: in the Apps Script editor, run `testSetup` once to confirm the Sheet, folder, and both email addresses are reachable. Google may ask Carlo to allow Sheets, Drive, and Gmail the first time.

## Fallback: paste into script.google.com

If clasp is not used, Carlo can sign in at [script.google.com](https://script.google.com) as **abellanacarlojay@gmail.com**, create a project named **Basque Bloc Order Ahead**, paste `Code.gs`, add the `appsscript.json` scopes, fill in the Sheet and folder IDs, then **Deploy → New deployment → Web app** with the same settings as above.

## Point the website at the script (after the URL exists)

1. Paste the web app URL into `ORDER_ENDPOINT` in `assets/order.js`.
2. Put the same secret from `Code.gs` into `ORDER_SECRET`.
3. Do not merge to `main` or publish the site until a test order has been checked and Carlo says the page can go live.

Until `ORDER_ENDPOINT` is filled in, the order page stays in preview mode and shows a mock order number. No row, file, or email is created.

## Test once, after the endpoint is set

1. Open the web app URL in a browser. You should see `{"ok":true,"service":"Basque Bloc order ahead"}`.
2. Place one test order on the order page (a dummy payment screenshot and a ₱160 item is enough).
3. Check that:
   - the page shows an order number such as `BB-20261202-001`
   - a new row appears on the Sheet
   - the screenshot appears in the Drive folder
   - **both** `dcastorabellana@gmail.com` and `abellanacarlojay@gmail.com` receive the alert
4. Delete the test row and test file if you do not want them in the log.
5. Then merge `order-ahead` to `main` and publish, only with Carlo’s OK.

## Notes

- The website sends JSON as `text/plain` so the request stays a simple POST (this avoids a CORS preflight). Do not change that content type without testing from the live site.
- Order numbers are `BB-YYYYMMDD-001`, counting up in Manila time for that day.
- If two people place an order at the same moment, Google may still write two rows; each gets its own number from the current sheet.
- Payment screenshots can include account details. Keep the Drive folder private.
