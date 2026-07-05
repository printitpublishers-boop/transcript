# Campus Hub Transcript Engine — Deployment & Integration Guide

This guide explains how to run the transcript generator and how to connect the four
server-side pieces that a browser file cannot do safely on its own:
**Remita payment**, **Google Form trigger**, **Google Sheet sync**, and **automatic email to the admin for vetting**.

---

## 1. What you already have (works today, no server needed)

`Campus Hub_Transcript_Generator.html` is a **single self-contained file**. The Excel/CSV
reader and the PDF engine are embedded inside it, so it works offline with no internet.

**To use it right now:**

1. Double-click the file — it opens in any browser (Chrome, Edge, Firefox).
2. **Upload the master score sheet** (`RCM Students Score Sheet ...xlsx`). It expects the
   columns you already use: `matric_no, semester, academic_session, registration_level, course_code, score, status`.
3. Type a **matriculation number** (autocomplete suggests them).
4. Pick **RCM** or **RUN** format.
5. Tick the **session-semesters** to include (or use a PGD preset — see §3).
6. Click **Generate**, then **Download PDF** or **Print**.

The signatory (**Pastor Oyedeji Sanmi, The Registrar**) is pre-filled and editable in the panel.
Course titles and credit units come from the built-in **Course Catalog** (363 codes / 526 variants,
seeded from your official RCM course list and past transcripts). Because the curriculum has changed over
time (BMAS → CCMAS, PGD CRS vs PGD Cross-Cultural), **one code can mean different things**. The catalog
stores each as a separate *variant* tagged by programme + curriculum, and the generator auto-picks the
correct one from the **Programme** and **Curriculum** selectors. Any course missing a title shows
`— set title —` on the transcript; open **Edit Course Catalog**, fix it once, and it is saved in that browser.

### Handling curriculum contradictions (important)
The same code can carry different titles/units across curricula — e.g. `CRS 101` is *Intro to History of
Israel* (2 units) under BMAS but *Sources of Christianity* (3 units) under CCMAS. Set **Programme = B.A**
and choose **BMAS** or **CCMAS**, and the transcript fills the right title/unit automatically. For
Advanced Diploma, old codes (e.g. `ADM 110`) resolve to their new codes automatically.

> **Updating each semester:** after exams, update your master sheet (Excel or Google Sheet → download as .xlsx)
> and re-upload it. No code changes needed.

---

## 2. RUN vs RCM — what differs (already built in)

| | **RCM format** | **RUN format** |
|---|---|---|
| Header | THE REDEEMED COLLEGE OF MISSIONS + logo | REDEEMER'S UNIVERSITY |
| Address | P.M.B. 220, rcm.edu.ng | P.M.B. 230, run.edu.ng |
| Affiliation line | — | "IN AFFILIATION WITH THE REDEEMED COLLEGE OF MISSIONS" |
| PGD semesters | **All 3** (1st+2nd of entry session, + 1st of following session) | **1st & 2nd only** |

## 3. The PGD rule (automated)

You explained that for the dual PGD programme:

- **PRS** courses are the **1st and 2nd semester** of the entry session.
- **PDM / GNS** courses are the **1st semester of the following session**.

When a student has 700/800-level records, two preset buttons appear:

- **PGD→RUN preset** → ticks only the first two session-semesters (PRS-heavy). Send this to RUN.
- **PGD→RCM preset** → ticks all three. Use this for RCM.

You can always override the presets by ticking/unticking semesters manually. Records are always
ordered by **session → semester**.

---

## 4. Hosting it online (so students reach it via a link)

The file is static, so hosting is trivial and free:

- **Netlify / Vercel / Cloudflare Pages / GitHub Pages** — drag the HTML file in, you get a public URL.
- Or place it on your own `gradeverse.com` server in any folder.

You only need the steps below (§5–§8) once you want **payment, form intake, sheet sync, and auto-email**.
Those require a tiny backend. The cheapest reliable option is a single serverless function
(Cloudflare Workers, Vercel Functions, or a small Node/Express app). All four integrations can live in one small service.

---

## 5. Remita payment (student pays for the transcript)

**Why a server is required:** Remita signing uses your **secret API key + merchant ID**. If those
sit in the browser, anyone can read them and generate fraudulent payments. The key must stay server-side.

### Flow
1. Student submits the request form → your backend creates a Remita **RRR** (Remita Retrieval Reference).
2. Student is redirected to Remita to pay (card/transfer/USSD).
3. Remita calls your **webhook** on success → backend marks the request **PAID** → unlocks transcript generation.

### Generate an RRR (server-side, Node example)
```js
import crypto from "crypto";

const MERCHANT_ID = process.env.REMITA_MERCHANT_ID;     // from Remita dashboard
const API_KEY     = process.env.REMITA_API_KEY;         // SECRET — server only
const SERVICE_TYPE_ID = process.env.REMITA_SERVICE_TYPE_ID;

async function createRRR({orderId, amount, payerName, payerEmail, payerPhone}) {
  const hash = crypto.createHash("sha512")
    .update(MERCHANT_ID + SERVICE_TYPE_ID + orderId + amount + API_KEY)
    .digest("hex");

  const res = await fetch(
    "https://login.remita.net/remita/exapp/api/v1/send/api/echannelsvc/merchant/api/paymentinit",
    { method:"POST",
      headers:{
        "Content-Type":"application/json",
        "Authorization":`remitaConsumerKey=${MERCHANT_ID},remitaConsumerToken=${hash}`
      },
      body: JSON.stringify({
        serviceTypeId: SERVICE_TYPE_ID,
        amount, orderId,
        payerName, payerEmail, payerPhone,
        description: "Official Transcript Fee"
      })
    });
  return res.json(); // contains the RRR
}
```
> Use `https://remitademo.net/...` while testing, then switch to `https://login.remita.net/...` for live.
> The transcript fee on your RUN form is **₦15,000** — set `amount` accordingly.

### Verify a payment (webhook handler)
```js
// Remita calls this URL after payment. Verify status before releasing the transcript.
app.post("/remita/webhook", async (req, res) => {
  const { rrr } = req.body;
  const hash = crypto.createHash("sha512").update(rrr + API_KEY + MERCHANT_ID).digest("hex");
  const check = await fetch(
    `https://login.remita.net/remita/exapp/api/v1/send/api/echannelsvc/${MERCHANT_ID}/${rrr}/${hash}/status.reg`,
    { headers:{ "Authorization":`remitaConsumerKey=${MERCHANT_ID},remitaConsumerToken=${hash}` }});
  const data = await check.json();
  if (data.status === "00" || data.message === "Approved") {
    await markRequestPaid(rrr);   // your DB / sheet update
  }
  res.sendStatus(200);
});
```

---

## 6. Google Form trigger (intake without writing your own form)

You have two intake forms (the Campus Hub form and the Google Form). To make a Google Form
**trigger** the transcript workflow, add an Apps Script to the form's linked sheet:

```js
// Extensions → Apps Script, in the Google Sheet bound to the Form responses
function onFormSubmit(e) {
  const r = e.namedValues;
  const payload = {
    name:      r["FULL NAME"]?.[0],
    matric:    r["MATRICULATION NUMBER"]?.[0],
    programme: r["PROGRAMME OF STUDY"]?.[0],
    institution: r["NAME OF THE INSTITUTION..."]?.[0],  // RCM or RUN destination
    email:     r["Email"]?.[0]
  };
  UrlFetchApp.fetch("https://YOUR-BACKEND/intake", {
    method:"post", contentType:"application/json",
    payload: JSON.stringify(payload)
  });
}
```
Then **Triggers → Add Trigger → onFormSubmit → On form submit**. Every submission now POSTs to your backend,
which can confirm payment, generate the transcript, and email it for vetting.

---

## 7. Google Sheet sync (live scores instead of manual upload)

Keep scores in a Google Sheet and let the backend pull them on demand.

1. Google Cloud Console → enable **Google Sheets API** → create a **Service Account** → download its JSON key.
2. **Share** the score Sheet with the service-account email (Viewer is enough).
3. Backend reads the range:
```js
import { google } from "googleapis";
const auth = new google.auth.GoogleAuth({
  keyFile: "service-account.json",
  scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
});
const sheets = google.sheets({version:"v4", auth});
const { data } = await sheets.spreadsheets.values.get({
  spreadsheetId: process.env.SCORE_SHEET_ID,
  range: "RCM Students Scores!A:H"
});
// data.values → same columns the HTML app already understands
```
The admin keeps editing the Sheet after every semester; nothing else changes.

> If you prefer to keep using Excel, you can skip this entirely — just re-upload the .xlsx in the app each semester.

---

## 8. Auto-email to the admin for vetting

**Why a server:** sending email needs SMTP/API credentials that must not live in a browser.

The HTML app already prepares a **mailto draft + downloaded PDF** (button: *Send to Admin for Vetting*).
For fully automatic sending, have the backend email the generated PDF:

```js
import nodemailer from "nodemailer";
const tx = nodemailer.createTransport({
  host: "smtp.your-host.com", port: 587,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});
await tx.sendMail({
  from: '"Campus Hub" <transcripts@rcm.edu.ng>',
  to:   process.env.ADMIN_EMAIL,                       // the vetting officer
  subject: `Transcript for vetting — ${name} (${format})`,
  text: `Please vet the attached ${format} transcript for ${name} (${matric}) before release.`,
  attachments: [{ filename:`${matric}.pdf`, content: pdfBuffer }]
});
```
The admin reviews, and only then forwards to the graduate / receiving institution.
(SendGrid, Mailgun, or Amazon SES work the same way if you don't run your own SMTP.)

---

## 9. Recommended end-to-end architecture

```
 Student
   │  fills Campus Hub form OR Google Form
   ▼
 Google Form / Web Form ──(Apps Script / POST)──►  Backend (1 small service)
                                                     │ 1. create Remita RRR  (§5)
   Student pays on Remita ◄───────────────────────── │ 2. redirect to pay
                                                     │ 3. webhook confirms PAID (§5)
                                                     │ 4. pull scores from Google Sheet (§7)
                                                     │ 5. render transcript (reuse this HTML logic)
                                                     │ 6. email PDF to Admin for vetting (§8)
   Admin vets ──► forwards to graduate / institution
```

Everything in steps 4–5 already exists inside `Campus Hub_Transcript_Generator.html`; the backend
can load that same page in a headless browser (Puppeteer) to produce the PDF, so you never rewrite the layout.

---

## 10. Turning it into a Windows .exe (optional)

If you want a desktop program instead of a web page:

1. Install Node.js, then: `npm init -y && npm i electron electron-builder`
2. Put `Campus Hub_Transcript_Generator.html` in the project, point Electron's main window at it.
3. `npx electron-builder --win` → produces a `.exe` installer.

The app runs identically offline; staff just double-click the icon.

---

## 11. Credentials checklist

| Integration | What you need | Where it goes |
|---|---|---|
| Remita | Merchant ID, Secret API Key, Service Type ID | Backend env vars only |
| Google Sheet | Service-account JSON, Sheet ID | Backend |
| Google Form | Apps Script trigger + backend URL | Form's bound script |
| Email | SMTP host/user/pass **or** SendGrid/SES key | Backend env vars |
| Admin vetting address | The officer's email | Backend env var `ADMIN_EMAIL` |

Never place the Remita secret key, the Google service-account JSON, or SMTP passwords in the HTML file
or any client-side code.
