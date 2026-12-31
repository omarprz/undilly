# <img src="public/logo.svg" width="36" alt=""> Undilly

**Undilly is a Spanish-speaking personal agent that helps you take the first step on a goal you keep putting off.** Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

## From 20 drinks to one task

In the scripted demo, a café owner wants to put 20 drinks online. She has no idea where to start. Undilly asks one question.

> What do you recommend to first-time customers?

She picks café de olla and an iced vanilla latte. Undilly suggests listing both drinks and their prices under **House Favorites**.

She can edit the task before setting a deadline. When Undilly checks in, she can snooze the reminder, reschedule or mark the task complete. Checking it off lifts the fog on her map and reveals her next step, photographing both drinks.

## How Undilly uses Fly.io

Undilly runs on a private Sprite using [Sprites 2](https://docs.fly.io/sprites/sprites-2/overview). Its Node.js server saves tasks, motivations and progress on persistent disk in separate workspaces for each browser session. [Fly.io connectors](https://docs.fly.io/sprites/sprites-2/connectors) handle authentication so provider keys stay off the Sprite and out of the browser.

| Connector | Role |
| --- | --- |
| OpenRouter (native) | Routes Spanish audio to Whisper for transcription and sends text to the chat and planning models. Undilly uses the user’s goals and motivations to suggest a next step. |
| ElevenLabs (Custom API) | Returns speech and character timestamps. The browser uses them to animate the Three.js avatar’s mouth. |

Undilly listens again after each spoken reply. Users can interrupt or switch to text. In-app reminders work while the page is open. Optional browser notifications can be delayed while the Sprite sleeps.

## Try it locally

Use Node.js 22.13 or later and npm. Local mode includes rule-based text guidance, tasks, reminders and maps without API keys. The connected Sprite adds AI-generated suggestions and voice conversations.

```sh
npm ci --ignore-scripts
npm start
```

Open [Undilly locally](http://127.0.0.1:4173). The interface is in Spanish.

1. Select **Hablar con Undilly** (talk to Undilly) and send `Voy a anotar los precios del café de olla y del latte de vainilla.`
2. Choose **Editar y crear tarea** (edit and create task). Name the goal, select **1 hora** and click **Guardar tarea** (save task).
3. Open **Mis metas → Explorar mapa** (my goals → explore map). Select **Marcar como completada** (mark complete) to reveal the next stop.

Run `npm test` to verify the app without calling external providers.
