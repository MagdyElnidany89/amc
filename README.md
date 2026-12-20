# AMC — المعلم الخصوصي

A static, installable revision app for Magdy's AMC course. Arabic RTL, no build step,
no dependencies: plain HTML, CSS and JavaScript.

## What is in it

- Home: the eight AMC chapters with their page counts. Ethics is open; the other seven
  are marked قريبًا and each opens a page that says what is being prepared.
- Ethics (chapter 1, Intro + Ethics): ready.
  - the two lesson parts as audio players (speed 1 / 1.25 / 1.5 / 1.57 / 2, −20s, +20s,
    seek bar, and starting one pauses the other);
  - the six questions the lesson ends on, as text;
  - 50 flashcards (tap to reveal, previous / next, position kept);
  - a 34-question exam (instant right or wrong with the explanation, score at the end,
    the questions that were missed, restart);
  - the 9-page summary PDF, with page thumbnails that open the PDF at that page.
- Psychiatry (chapter 2, Psychiatry): ready, built the same way.
  - eight lesson parts as audio players, same controls and the same saved position;
  - the six questions each part ends on, with the model answer behind a tap;
  - 50 flashcards, a 49-question exam, and the 14-page summary PDF with thumbnails.
- The five Arabic chapters (ethics, psychiatry, pediatrics, biostatistics, gynae) carry the
  English name of every disease and condition beside the Arabic one in their summaries.
- Every ready chapter keeps its own cards position, exam answers and audio positions,
  so the two chapters do not overwrite each other.
- Amadex: a daily question set drawn from the question bank. 20 questions a day,
  5 on Wednesday, Thursday and Friday, one at a time with instant right/wrong and the
  explanation, a score at the end, and on Saturday a review of everything missed in
  the past week that can be redone. It reads `amadex.questions` in `data.js` when that
  block exists, and otherwise draws from the chapters' own exam questions.

## Files

    .nojekyll                     stops GitHub Pages from running Jekyll
    index.html                    app shell
    styles.css                    all styling
    app.js                        router, players, cards, exam, storage
    data.js                       the 50 cards, the 34 questions, chapter list
    manifest.json                 web app manifest (standalone, icons, theme)
    sw.js                         service worker: caches the shell for offline use
    icons/                        icon-192, icon-512, apple-touch-icon, favicon
    audio/                        ethics-ch1-part1/2.mp3, psych-ch2-part1..8.mp3
    summary/                      one summary PDF per chapter: amc-ch1-summary (ethics),
                                  amc-ch2-summary (psych), amc-ch4-summary (oph),
                                  amc-ch7-summary (peds), biostat-summary, amc-gynae-summary
                                  pages/ (9 ethics + 7 biostat page images), psych/ (14),
                                  oph/ (6), peds/ (6), gynae/ (5)

Total size is about 80 MB, almost all of it the ten audio files. GitHub Pages allows
1 GB per site and 100 MB per file, so this fits with room to spare.

## Storage

Everything is saved in `localStorage` on the site's own origin, under the `amc.v1.`
prefix:

- `amc.v1.cards.<chapter>.pos` — the card he stopped on in that chapter
- `amc.v1.exam.<chapter>` — his answers, the question he is on, and whether he finished
- `amc.v1.audio.p1` / `amc.v1.audio.p2` — Ethics lesson positions (these keys are kept
  from the first version, so nothing he already had is lost)
- `amc.v1.audio.psychiatry.p1` … `p8` — Psychiatry lesson positions
- `amc.v1.rate` — the playback speed he last chose
- `amc.v1.amadex` — the daily set, which questions he has answered, and the Saturday
  review state

It is per device and per browser: a phone and a laptop keep separate progress, and
clearing site data clears it.

## Routing

Hash routes only, so every screen is a real URL that survives a reload on a static
host: `#/`, `#/ethics`, `#/ethics/cards`, `#/ethics/exam`, `#/ethics/summary`,
`#/psychiatry` … No server rewrite rules are needed.

## Publishing to GitHub Pages

1. Create a repository on github.com (public; the free plan serves Pages publicly).
2. Put the contents of this folder at the repository root — not inside another folder.
   Either drag the files into the GitHub web UI, or from a terminal:

       cd amc
       git init
       git add .
       git commit -m "AMC revision app"
       git branch -M main
       git remote add origin https://github.com/USERNAME/REPO.git
       git push -u origin main

3. Repository → Settings → Pages → Source: "Deploy from a branch",
   Branch: `main`, folder `/ (root)`, Save.
4. After a minute the site is at `https://USERNAME.github.io/REPO/`.

Install it from there: Android Chrome → menu → "Install app" (or "Add to Home screen");
iPhone Safari → Share → "Add to Home Screen".

## Notes

- Audio and the PDF are streamed from the network; the shell (HTML, CSS, JS, icons,
  data) is cached by the service worker, so the app opens offline but the audio needs
  a connection.
- To add a chapter, add it to `chapters` in `data.js` with `ready: true` and give it
  its own `lessons`, `cards`, `exam` and `summary` block. The router, the players, the
  cards, the exam and the summary all read from the chapter data, so no code change is
  needed: any chapter with that data renders as a full chapter, and any chapter without
  it keeps the قريبًا page.
