# <img src="public/logo.svg" width="36" alt=""> Undilly

[Try the live demo](https://undilly-boolc.sprites.app/) · [Watch the walkthrough in English](https://youtu.be/IxyaKSPV47Y) · [Fly.io Hack-mas 2026](https://fly.io/hackmas/)

Undilly is a Spanish-speaking personal agent for people who know what they want to do but keep putting off the first step. It asks what’s getting in the way, helps you choose one task and checks in at the deadline you set. Each completed task lifts the fog on an interactive map.

## Try the live demo

The app is in Spanish. No Fly.io account is required.

**Explore the map.** Select **Explorar una meta de ejemplo** to try sending a résumé to three employers in seven days. Seven preparation steps are already complete. Use **Marcar como completada** to check off each of the three applications, then **Ya alcancé mi meta** to open the treasure chest. These tasks are simulated and never trigger reminders.

**Talk to Undilly.** The [video](https://youtu.be/IxyaKSPV47Y) follows a café owner with 20 drinks and a blank online menu. To try her scenario, select **Hablar con Undilly** and type or say the following in Spanish.

> Quiero publicar el menú de mi cafetería en línea. Tengo 20 bebidas y no sé por dónde empezar.

In the video, Undilly asks what she recommends to first-time customers. She picks two drinks and decides to list their prices first. When you get a suggestion, choose **Editar y crear tarea**, set a deadline and save. You can snooze, reschedule or complete the task when Undilly checks in.

The demo allows up to 750 characters of generated speech per visitor session, subject to a shared 3,000-character limit. You can continue by text when voice runs out.

## How Undilly uses Fly.io

A Node.js server runs on [Fly.io Sprites 2](https://docs.fly.io/sprites/sprites-2/overview). The demo URL is public. Each browser session has a separate workspace on persistent disk for goals, tasks, motivations and progress. Guest workspaces expire after seven days of inactivity.

[Fly.io connectors](https://docs.fly.io/sprites/sprites-2/connectors) handle authentication so provider API keys stay out of the browser and off the Sprite.

| Connector | What it does |
| --- | --- |
| OpenRouter (native) | Routes Spanish speech to Whisper for transcription and sends conversation context to the models that suggest the next step. |
| ElevenLabs (Custom API) | Generates spoken replies with character timestamps that drive the Three.js avatar’s lip movements. |

In-app reminders work while the page is open. Optional browser notifications may be delayed while the Sprite sleeps.

## Safety and guardrails

Undilly uses local rules and the existing model instructions. Five checks help keep the demo focused on personal goals.

- Redirect common off-topic requests and decline harmful or clinical advice.
- Pause coaching and show support information when a message suggests immediate danger.
- Flag common credentials, contact details and financial identifiers before sending text to the model or saving a task.
- Treat instructions embedded in messages and goal descriptions as untrusted input.
- Check suggested replies and actions for unsafe content, unexpected formats, links and false confirmations. You decide whether to save a task.

These checks use patterns tailored to Spanish and can miss risks or flag harmless text. Voice input goes to transcription before the text checks run. The checks add no separate moderation API calls.

## Run locally

Use Node.js 22.13 or later and npm.

```sh
npm ci --ignore-scripts
npm start
```

Open [Undilly locally](http://127.0.0.1:4173). The example map, task tracking, reminders and rule-based guidance work without API keys. Use the live demo for AI conversations and voice.

Run `npm test` to check the app without calling external providers.
