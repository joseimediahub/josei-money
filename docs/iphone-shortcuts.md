# iPhone Shortcuts for JOsei Money

These send your MoMo and Access Bank SMS alerts, and anything you say to Siri, into the app's
**inbox**. Next time you open the app, a gold **"N new alerts"** button appears at the top. Tap it, check the
amounts, and tap **Add these**. Money out is subtracted, money in is added, and balances update.

**Before you start:** finish README Steps 2 and 4. In the app, go to **Settings → Make Shortcut key** and copy:
- the **web address** (looks like `https://xxxx.supabase.co/functions/v1/inbox`)
- the **key** (starts with `jm_`)

---

## A. Automatic: every MoMo alert

1. Open the **Shortcuts** app → **Automation** tab → **+** (New Automation).
2. Choose **Message**.
3. **Message Contains:** type `GHS`.
   **Sender:** tap **Choose** and pick the MoMo sender (for example *MobileMoney*), or leave it empty to catch every alert that contains GHS.
4. Choose **Run Immediately** and turn **Notify When Run** off. Tap **Next**.
5. Tap **New Blank Automation**, then add the action **Get Contents of URL**.
6. Set it up like this:
   - **URL:** paste the web address
   - Tap the arrow (›) to show more:
   - **Method:** `POST`
   - **Headers:** add one. Key `x-inbox-key`, value: paste your key
   - **Request Body:** `JSON`. Add a **Text** field with key `text`, and set the value to **Shortcut Input** (tap it and choose **Content**)
7. Tap **Done**.

## B. Automatic: every Access Bank alert
Repeat **A**, but in step 3 choose the Access Bank sender (for example *AccessBank*).
If your Access Bank alerts are emails instead of SMS, use the **Email** trigger and pick **Shortcut Input → Body**.

## C. "Hey Siri, log spending"
1. **Shortcuts** tab → **+** → name it **Log spending**.
2. Add **Dictate Text** (or **Ask for Input** if you prefer typing).
3. Add **Get Contents of URL**, set up exactly as in A step 6, but with the `text` value set to **Dictated Text**.
4. Optional: add **Show Notification** with the text "Sent to JOsei Money".

Say: *"Hey Siri, log spending"* → *"Fifty fuel MoMo"*.
Or *"received two thousand rental cash"* for money in.

## Test it
Run shortcut C and say "10 water cash", then open the app. You should see **1 new alert**.

## If something goes wrong
- **"Unknown key":** make a new key in Settings on that phone and paste it into that phone's shortcuts. Each phone has its own key; the newest 5 keys work. **Stop all keys** turns them all off (e.g. a lost phone).
- **Two phones get the same alert:** set up the automation on both. The app counts each alert once.
- **Nothing arrives:** check the Message automation is set to **Run Immediately**, and that the alert really contains `GHS`.
- **Wrong amount or direction:** you can change it before tapping **Add these**. Send the alert text (with the account number removed) to Claude Code to improve the reader.
