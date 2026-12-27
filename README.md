<p align="center"><img src=".github/readme/banner.webp" width="100%" alt="NoteNinja: Seniors' notes and a smart timetable, in one place"></p>

<p align="center"><a href="https://noteninja-alpha.vercel.app"><img src=".github/readme/live.webp" width="290" alt="Open the live site"></a></p>

**IT HAPPENS @ RAALE #14** · Centre of Excellence, Rathinam Technical Campus · 19 Nov 2026
**Team GOD PROMO:** Lohith K (Team Lead) · Keshav Pranav M R · Harini C N

## What it does

### Challenge 01 — Senior-to-Junior Knowledge Sharing
- Seniors upload **notes, previous question papers and tips** with title, type, subject and semester.
- Juniors **search and filter** by department, semester, subject and type, and sort by top rated.
- New uploads are **Pending** until a moderator approves them; only approved items show **Verified**.
- PDF and image **preview**, download, **1–5 stars, like/dislike** and comments, **bookmarks**, **reports** and a per-resource **history**.

### Challenge 02 — Smart Student Timetable & Reminders
- Weekly **classes and labs** with subject, time and venue; **clashes** and end-before-start times are rejected.
- **Assignments** with due date and time, done/overdue status, no duplicates.
- **Reminders** 15 minutes before a class or lab and 24 h / 1 h before a deadline — **each sent only once**.
- **Import a timetable from a PDF or photo**: NoteNinja reads the period times, days and subjects (codes are matched to the subject legend, multi-period labs are joined), shows an editable preview with clash warnings, then builds your week. Text PDFs use pdf.js; scans and photos use Tesseract OCR. Everything runs in the browser, the file is never uploaded.
- **Visual week view** with a live "now" line and the current class highlighted.

### Also included
- **Google and GitHub sign-in** with a profile (department, year, senior/junior, GitHub, LinkedIn).
- **Subject communities** grouped by semester, **connections** (connect / accept / reject) and **personal chat** with emoji and image/PDF attachments.
- **Notification panel**, **dark and light mode**, landing page.
- **Moderator panel**: live counts, pending approvals, all reports and a moderator-only chat.
- **Subject communities** in 13 departments: Discord-style rooms with Threads-style posts (doubt / tip / resource tags, images, replies, likes, pinned posts).
- **Help search**: a search-engine style help page with instant suggestions, a quick answer, "People also ask" and matching verified notes.
- **Ask Ninja** assistant: answers live questions with Gemini through a Supabase Edge Function (`supabase/functions/nn-ask`, key kept as a server secret), and instantly answers "next class", "what's due", "find notes for…" and "study plan" from the student's own data. Without the key it falls back to the FAQ.

## How it works

```
Browser (HTML/CSS/JS on Vercel)
   │  every action calls a validated database function (nn_*)
   ▼
Supabase ── Auth (Google, GitHub)
        ├─ Postgres functions: check fields, roles, file type/size, duplicates,
        │  clashes, past dates, moderator-only actions, chat only after connecting
        ├─ Postgres tables (row-level security on)
        └─ Storage buckets: 10 MB limit + allowed file types enforced on the server
```

The browser never writes to tables directly, so the rules hold even if someone skips the website.

## Rules

| Rule | Where it is enforced |
|---|---|
| Title, type and subject required; empty files rejected | Browser + database function |
| Only PDF, DOCX, PPTX, PNG, JPG; max 10 MB | Browser + database function + storage bucket |
| Duplicate files blocked (SHA-256 fingerprint) | Database function |
| Pending items hidden from other students; only moderators approve | Database function |
| One review per student; no reviewing your own upload | Database function |
| No timetable clashes; end after start; due dates in the future | Database function |
| Personal chat only after a connection is accepted | Database function |
| Uploader emails never shown | Database function |

<details>
<summary><b>Testing</b></summary>

27 server-side tests run directly against the database functions — **27 / 27 pass** (uploads, search, reviews, communities, connections, chat, timetable, moderation).

</details>

## Try it

1. Open **https://noteninja-alpha.vercel.app** → **Sign in**.
2. **Continue with Google / GitHub** and fill in your profile, or use **Judge access** with the PIN given by the team (Moderator, Senior and Junior demo accounts).
   - Upload a PDF on **Upload** (try `virus.exe` — rejected), a moderator approves it, then find it with the filters, preview, rate and download it.
3. Open **Timetable** → **Try our sample timetable** (or drop your own PDF/photo) → check the preview → **Add to my timetable**. Then add an overlapping class to see the clash check.

<details>
<summary><b>Ask Ninja live AI (one-time setup)</b></summary>

Supabase dashboard → **Edge Functions → Secrets** → add `GEMINI_API_KEY` (free key from Google AI Studio). Optional: `GEMINI_MODEL` (default `gemini-2.5-flash`).

</details>

<details>
<summary><b>Run locally</b></summary>

No build step is needed:
```
npx serve .
```
Then open http://localhost:3000.

</details>

## Team

| Member | Role |
|---|---|
| **Lohith K** (Team Lead) | Idea, front end and back end |
| **Keshav Pranav M R** | Features and AI tools (Ask Ninja) |
| **Harini C N** | Design and testing |

## Tech

HTML · CSS · JavaScript · Supabase (Postgres, Auth, Storage) · pdf.js · Tesseract.js · Vercel · Built with the help of Google Antigravity and Claude.

---

<p align="center">
  <a href="https://github.com/Amulpappu"><img src=".github/readme/more.webp" width="290" alt="More projects by Lohith"></a>
  <a href="https://lohith-portfolio-ten.vercel.app"><img src=".github/readme/portfolio.webp" width="290" alt="See my portfolio"></a>
</p>

<p align="center">Built by <b>Lohith K</b>, B.E. CSE (Cyber Security) student at Rathinam Technical Campus. <a href="https://www.linkedin.com/in/lohith-k-b1331a3a8">LinkedIn</a></p>
