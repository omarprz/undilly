# <img src="public/logo.svg" width="36" alt=""> Undilly

[Try the live demo](https://undilly-boolc.sprites.app/) · [Watch the walkthrough in English](https://youtu.be/IxyaKSPV47Y) · [Fly.io Hack-mas 2026](https://fly.io/hackmas/)

Undilly is a bilingual personal agent for people who know what they want to do but keep putting off the first step. It asks what’s getting in the way, helps you choose one task and checks in at the deadline you set. Each completed task lifts the fog on an interactive map.

## Try the live demo

No Fly.io account is required. Undilly opens in the first supported language in your browser preferences. Use **ES** for Spanish or **EN** for English **(Beta)**. If neither is available, the app starts in Spanish. Your selection stays in this browser. Choose **Settings → Use browser language** to return to automatic detection.

The language applies to the interface, new conversations, dictation, spoken replies, reminders and the sample map. Your own task titles, notes and previous messages stay as written. Changing languages during a voice conversation closes the microphone. Start voice again to continue in the new language.

English is in beta. Automated tests cover both languages with simulated speech services. A short live test covered English transcription, conversation and playback. Broader listening tests are still needed.

**Explore the map.** Select **Explore a sample goal** to try sending a résumé to three employers in seven days. Seven preparation steps are already complete. Use **Mark as complete** to check off each of the three applications, then **I’ve reached my goal** to open the treasure chest. These tasks are simulated and never trigger reminders.

**Talk to Undilly.** The [video](https://youtu.be/IxyaKSPV47Y) follows a café owner with 20 drinks and a blank online menu. To try her scenario, select **Talk to Undilly** and type or say the following in English.

> I want to put my coffee shop’s menu online. I have 20 drinks and I don’t know where to start.

In the video, Undilly asks what she recommends to first-time customers. She picks two drinks and decides to list their prices first. When you get a suggestion, choose **Edit and create task**, set a deadline and save. You can snooze, reschedule or complete the task when Undilly checks in.

In voice conversations, Undilly checks the entire response before shortening it to fit 110 characters. It can omit a follow-up question or use the suggested action on its own. This requires no extra model or speech requests.

The demo allows up to 750 characters of generated speech per visitor session, subject to a shared 3,000-character limit. You can continue by text when voice runs out.

## How Undilly uses Fly.io

A Node.js server runs on [Fly.io Sprites 2](https://docs.fly.io/sprites/sprites-2/overview). The demo URL is public. Each browser session has a separate workspace on persistent disk for goals, tasks, motivations and progress. Guest workspaces expire after seven days of inactivity.

[Fly.io connectors](https://docs.fly.io/sprites/sprites-2/connectors) handle authentication so provider API keys stay out of the browser and off the Sprite.

| Connector | What it does |
| --- | --- |
| OpenRouter (native) | Passes the selected language to Whisper and uses localized instructions for chat and task suggestions. |
| ElevenLabs (Custom API) | Uses Multilingual v2 to read the reply in its original language, with character timestamps that drive the Three.js avatar’s lip movements. |

In-app reminders work while the page is open. Optional browser notifications may be delayed while the Sprite sleeps.

## Safety and guardrails

Undilly uses local rules and the existing model instructions. Five checks help keep the demo focused on personal goals.

- Redirect common off-topic requests and decline harmful or clinical advice.
- Pause coaching and show support information when a message suggests immediate danger.
- Flag common credentials, contact details and financial identifiers before sending text to the model or saving a task.
- Treat instructions embedded in messages and goal descriptions as untrusted input.
- Check suggested replies and actions for unsafe content, unexpected formats, links and false confirmations. You decide whether to save a task.

These checks use patterns for Spanish and English and can miss risks or flag harmless text. Voice input goes to transcription before the text checks run. The checks add no separate moderation API calls.

## Run locally

Use Node.js 22.13 or later and npm.

```sh
npm ci --ignore-scripts
npm start
```

Open [Undilly locally](http://127.0.0.1:4173). The example map, task tracking, reminders and rule-based guidance work without API keys. Use the live demo for AI conversations and voice.

Run `npm test` for the server and translation checks. For browser tests, install Chromium with `npx playwright install chromium` or set `CHROME_PATH` to a local executable, then run `npm run test:ui`. Both suites use simulated providers.

## Adding another language

Copy the [Spanish message catalog](src/locales/es.json) and [server prompts](src/prompts/es.json) to files named for the new language. Keep the same keys, plural forms and named placeholders such as `{count}` and `{day}`. Register the catalog, locale and optional `beta` flag in [i18n.js](src/i18n.js) and the prompts in [gateway.js](src/gateway.js). The selector reads this registry. Review the language-specific deadline, action and safety rules and verify speech support before release.
