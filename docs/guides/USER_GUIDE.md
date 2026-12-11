# Sitare user guide

A walkthrough of the product from the point of view of a business owner, marketer or creator.

> **MVP scope:** `main` ships Business & brand profile, Brand Assets, Content Ideas and Create Post
> (`/generator`), Video Studio (`/editor`), Customer Follow-ups (`/retention`) and WhatsApp Campaigns (`/whatsapp`). Publishing is built but off until its flag is turned on. The Overview, Analytics, Trends, Predict, Competitors, Calendar and Strategist
> sections below are on `feature/*` branches ([MVP_SCOPE.md](../MVP_SCOPE.md)); buttons that lead to
> them (Predict, Add to calendar, Ask Strategist) only appear when those modules are merged.

## Getting in

- **Landing page** (`/`) explains the product. **Try Demo** takes you into the SmileCare Dental Clinic workspace, read-only.
- **Sign in** (`/login`): sign in or **Create Account** with email and password. A new account goes through **onboarding** (business name, industry, city, social handle, platforms and a short overview), which creates your workspace and lands on Create Post. Fill in the rest of the brand profile (audience, goals, tone, fonts, colours, logo) in **Settings**. If you belong to several workspaces, switch between them from the account menu.
- **Sidebar** (left) lists the sections. It collapses with the button at the bottom; on phones it becomes a slide-in menu (☰).
- **Top bar** shows the current page, a *Demo mode* badge, a search/command palette (click or press **⌘K / Ctrl+K**) to jump to any page or common action, an **Ask Strategist** shortcut and the account menu.
- **AI badges**: every AI-generated block shows a small pill — *Offline AI (mock)* when no key is configured, or the provider and model that produced it. Hover for details; click to open AI settings.

---

## Overview (`/dashboard`)

Your account at a glance.

1. **Period selector** (top right): 7 days, 30 days, 90 days, 6 months. All numbers and charts update.
2. **Four headline metrics**: Total Reach, Engagement Rate, Follower Growth, Content Performance Score. Each shows the change against the previous period and a sparkline.
3. **Growth charts**: toggle between reach + engagement and follower count.
4. **Best performing posts**: top five by performance score. Click one to open it in Analytics.
5. **AI Content Score**: an overall 0–100 grade with strengths and weaknesses.
6. **AI insights**: data-backed statements such as *"Educational content performs 42% better than promotional content"*, each tagged with impact and category.
7. **Recommended actions**: prioritised next steps with expected lift and a link to the page where you do it.
8. **Content mix** and **Best time to post**: what you publish and when it works.

*Tip:* the insights and actions load from the AI service after the page appears; the refresh button re-runs the analysis.

## Analytics (`/analytics`)

Every post you have published.

- **Charts** at the top: reach by category, engagement by format, performance over time, weekday performance.
- **Filters**: search by title or hashtag, platform, format, category, date range chips.
- **Table**: thumbnail, title, platform, format, category, date, reach, likes, comments, shares, saves, engagement rate, score. Click any numeric column header to sort. A totals row summarises the visible posts.
- **Post details**: click a row. The panel shows the full caption, hashtags, metrics and a **Analyze with AI** button that explains why the post worked, what to improve and how to repurpose it.

## Content Ideas (`/ideas`)

A ranked board of things to make next.

- **AI recommendations**: ideas grouped by trend with a hook, format and "why now". **Regenerate** for a fresh set.
- **Trend-backed ideas**: curated ideas for every active trend, each with a predicted score.
- Filter by format or search. On every idea: **Make post** for image/carousel/story ideas, **Make video** for reels and videos when the server can render videos (otherwise **Script it**, which opens the Reel script tab) — all open Create Post prefilled — **Predict** (opens the predictor prefilled), **Add to calendar** (creates an Idea for tomorrow evening).

## Trends (`/trends`)

The trend intelligence engine.

- **Label chips** (Exploding, Early Opportunity, Growing, Rising) show counts and filter the grid.
- **Type filters**: Topics, Hashtags, Reel formats, Industry trends, Seasonal opportunities. **Sort** by opportunity, trend score, growth or lowest competition.
- **Opportunity map**: each bubble is a trend — right means more competition, up means faster growth, size is volume. Low-competition, high-growth bubbles (top-left) are your best bets. Click a bubble to open it.
- **Trend cards** show a 12-week interest curve and five meters: Trend Score, Growth Rate, Competition, Industry Relevance, Opportunity Score, plus platforms, peak window for seasonal trends and related hashtags.
- **Trend details** (click a card): the AI proposes three tailored content ideas. Each can be scripted, predicted or added to the calendar.
- **Generate ideas for top 5** produces a headline and ideas for the five best opportunities at once.

## Predict Performance (`/predict`)

Score an idea before you post it.

1. Describe the idea, optionally add the exact hook (first line), and choose platform, format, category (or auto-detect), posting hour and weekday.
2. As you type, an **instant score** previews the heuristic result.
3. Click **Predict**. You get:
   - **Content Potential Score** (0–100) with a letter grade.
   - **Expected reach** (low–mid–high), **expected engagement rate**, **virality probability**.
   - **Factor breakdown**: Hook Strength, Trend Relevance, Industry Relevance, Audience Interest, Competition, Format, Posting Time — each with its weight, a score bar, a plain-language explanation and a suggestion. A radar chart shows the shape at a glance.
   - **Matched trends** the idea aligns with.
   - **AI narrative**: summary, an improved hook (click **Use this hook** to adopt it), concrete improvements and risks.
4. **Script this idea** sends it to the Generator; **Add to calendar** saves it as an Idea with its score.

The empty state offers three example ideas to try.

## Competitors (`/competitors`)

- **Add competitor**: name, handle, platform, location, followers. In the MVP a realistic profile is synthesised from the handle so comparisons work immediately (live platform data is a roadmap item).
- **Competitor cards**: followers with a 26-week trend, posts per week, engagement rate, average reach, trend adoption, top topics. *Remove* asks for confirmation.
- **Comparison**: grouped bars (engagement, cadence), follower growth lines for you and every competitor, a format-mix radar for up to four selected competitors, and the most popular topics across the market.
- **Drill-down** (click a card): KPIs versus you, growth pattern, category mix and best performing content.
- **AI content gap analysis**: where you stand, the gaps competitors exploit (with opportunity level and a suggested piece of content you can script in one click), threats, advantages and recommendations. Use the refresh icon to re-run.

## Content Calendar (`/calendar`)

Plan and schedule.

- **Views**: Month and Week tabs; previous / next / **Today** (the demo is anchored on September 2026).
- **Status strip**: counts for Idea, Draft, Ready, Scheduled, Published. Click a status to filter; filter by platform too.
- **Add**: click **Add idea** or any empty day.
- **Move**: drag an item to another day. The change is saved immediately.
- **Edit**: click an item to open the editor — title, date, time, platform, format, category, status, notes and predicted score. **Mark as <next status>** advances it through Idea → Draft → Ready → Scheduled → Published. Delete asks for confirmation.
- **Generate Monthly Content Strategy**: choose start date, length (14/21/30 days), posts per week, goals and platforms. The AI returns a theme, content pillars with their share, a weekly cadence and a full day-by-day plan with hooks and predicted scores. **Add all to calendar** drops them in as Ideas.

## Create Post (`/generator`)

Made for someone who has never used a tool like this: one question, one box, one button. The screen
shows one thing at a time (the form, then the post you made), and the browser's Back button, or a phone's
back gesture, goes from a post back to the form.

**Making a post**

1. Type what you want to post about. Not sure? Tap an idea under the box: a topic in season, one of your
   services, or a kind of post such as **Offer** or **Useful tip** (those start the sentence for you to
   finish; the bare starter can't be sent on its own). When the server can make videos, switch from
   **Image post** to **Short video** (15–30 s, 9:16 for Reels, Shorts and TikTok) above the box;
   otherwise only image posts are offered.
2. Optional: tap one of your photos to use it (tap again to un-pick; a video opens with it), or **Add
   photos** to upload some. If you pick none, Sitare chooses the best one. **More options** (closed by
   default) holds an offer, price or date to mention, the language, the tone and, if you use several,
   the platform.
3. **Create my post** / **Create my video**. With nothing typed it asks you to write a few words first.
   One line under the button appears only when something in your profile is worth adding next (for
   example your logo), with a **Set up** link.
4. While it is made you see a progress bar and the step it is on, in plain words. You can leave the
   page: the post waits in **Your posts**, and a post still being made opens by itself when you come back.
5. The finished post appears in a feed-style preview with its caption (a video plays in a 9:16
   frame: an opening line, one line per scene over moving pictures, and a closing card with your
   logo and call to action (your own video clips from Brand Assets can play as scenes); when voiceovers are set up, a narrator speaks each scene; the preview
   starts muted, so unmute it to listen). It says **Ready to post** when every check passed, or lists what to
   look at (with **Let Sitare try to fix it**). If a plain background was used because AI pictures are off or
   didn't answer, it says so, with a link to add your own photos.
6. **Download image** / **Download video** and **Copy caption**. Narrated videos also offer
   **Download subtitles**. On phones, **Share to WhatsApp / Instagram** hands the file to the app and
   copies the caption so you can paste it.
   **Post on Google** (image posts) gives the same post for your Google Business Profile: **Download Google
   image** (the whole post on Google's 1200×900 landscape frame, your brand colour at the sides) and **Copy Google
   text** (headline first, no hashtags or phone numbers, within 1,500 characters), the button to pick, and the
   three steps to post it as an update on Google. Clinics are told to pick "Learn more".
   **WhatsApp link for this post** (when the `waLinks` flag is on) makes a short link, `/w/<code>`. Tapping it opens
   a WhatsApp chat with you, with "Hi! I saw your post "…" and would like to know more. (Ref CODE)" already typed.
   The panel shows how many people tapped it, so you can see which posts bring enquiries. Put it in your Instagram
   bio or a story link sticker (links in Instagram captions cannot be tapped), on Facebook, in your Google update
   or your WhatsApp status. It needs a WhatsApp or phone number in Settings.
   **Publishing (when set up on the server):** under those buttons, **Post to Instagram** (or Facebook,
   YouTube; pick one when there are several) sends it now, and **Choose a time instead** schedules it.
   Each attempt is listed (published, scheduled, or why it failed; a failed one can be sent again).
   An owner links the business's publishing account in **Settings → Publishing** (the provider's profile
   key, stored encrypted). Nothing is shown when publishing isn't set up.
7. **Want to change something?** opens **Change the words** (edit the text yourself, same picture; for a
   video, the opening line, each scene's line and the closing line), **Try a different picture**,
   **Try a new design** (*Plan new scenes* for a video) and **Write it again**, each with an optional
   note. Every change is a new version; the version pills switch between them.
8. **New post** (top left) goes back to the form. **Your posts** (below) shows every post, newest version
   first; tap one to open it. **How this post was made** (a small link under a finished post) shows the
   checks, the steps and the AI cost, for anyone who wants the detail. Demo and viewers can look but not create.

**Reel script tool** (the **Get a script** link at the bottom of Create Post, or `/generator?view=script`;
reel and text ideas from Content Ideas open it directly when this server can't make videos)

1. Choose industry, platform, content type, target audience and tone; optionally give a topic.
2. **Generate** produces a complete content pack: hook (with alternative hooks you can swap in), content idea, script, scene-by-scene breakdown (duration, visual, audio), caption, hashtags, CTA and a predicted score.
3. Copy any block or **Copy all**. **Regenerate** for a variation. **Predict performance** or **Add to calendar** (saved as a Draft with the caption in notes).
4. **History** keeps your recent generations for this session.

**Optimize existing content** (the second tab of the reel script tool)

Paste a caption or script, pick a goal (reach, engagement, saves, conversions) and get a rewritten version, a list of what changed and why, three hook options, hashtags, and the score before and after.

## AI Strategist (`/strategist`)

A chat assistant that knows your numbers. Ask things like:

- What should I post this week?
- Why are my reels not performing?
- Give me content ideas.
- What trends should I use?
- How can I improve engagement?
- What are my competitors doing better?

Answers cite your account's real metrics and end with concrete steps. Suggestion chips get you started; **Enter** sends, **Shift+Enter** adds a line. The conversation is kept in your browser; **New chat** clears it. The side panel shows quick stats and shortcut questions.

## Brand Assets (`/assets`)

Upload your logo and real photos of your business, products and team (PNG, JPEG or WebP, up to 8 MB each). Drop several files at once; the type, description and tags you enter apply to all of them. Good descriptions and tags help the generator pick the right photo for a topic. Hover a card to edit or delete it. Members and owners can upload; the demo workspace and viewers are read-only.

## Settings (`/settings`)

- **Business & brand**: business profile, tone, fonts, colours, guidelines and **logo** (pick from the logos uploaded in Brand Assets). Owners only; read-only in the demo.
- **AI Provider**: choose Claude, OpenAI, Gemini, auto-detect or offline; set a model; paste one or more keys (comma-separated for rotation); optional base URL for gateways. **Test connection** calls the provider once. A status card shows what the server itself has configured (keys are masked).
- **Data**: what the demo dataset contains and **Reset local data**, which clears everything Sitare stored in your browser.
- **Appearance**: dark (default) or light theme.

---

## Reading the scores

| Score | Range | Meaning |
|---|---|---|
| Performance Score (posts) | 0–100 | How a published post did relative to your account: 40% reach, 40% engagement rate, 20% save rate |
| Content Potential Score (predictions) | 0–100 | Predicted outcome for an idea; A ≥ 80, B ≥ 65, C ≥ 50, D below |
| Trend Score | 0–100 | Current interest level of a topic in your industry |
| Opportunity Score | 0–100 | Trend Score, growth, low competition and relevance combined; the number to sort by |
| Competition | 0–100 | Higher means more accounts already publishing on it |
| Trend adoption (competitors) | 0–100 | How quickly a competitor jumps on new formats |
