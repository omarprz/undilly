import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApp } from "../src/server.js";
import { issueCode } from "../src/spaces.js";
import { allowance } from "../src/allowance.js";

const directory = () => mkdtempSync(join(tmpdir(), "undilly-spaces-"));
async function setup(t, dir = directory()) {
  let time = Date.UTC(2026, 11, 30, 12);
  const calls = [];
  const api = {
    info: async () => ({ connected: ["openrouter", "elevenlabs"] }),
    speak: async (text) => {
      calls.push(text);
      return { audio: "simulado" };
    },
    chat: async () => {
      calls.push("chat");
      return { reply: "Bien" };
    },
    listen: async () => {
      calls.push("listen");
      return "prueba";
    },
  };
  const s = createApp({ directory: dir, clock: () => time, api });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  t.after(() => s.close());
  const port = s.address().port;
  function client(token = "") {
    let attrs = "";
    const send = async (path, data, headers = {}) => {
      const res = await fetch("http://127.0.0.1:" + port + "/api/" + path, {
        method: data ? "POST" : "GET",
        headers: {
          "x-undilly": "1",
          "content-type": "application/json",
          cookie: "undilly_" + port + "=" + token,
          ...headers,
        },
        body: data && JSON.stringify(data),
      });
      if (res.headers.has("set-cookie")) {
        attrs = res.headers.get("set-cookie");
        token = attrs.split(";")[0].split("=")[1];
      }
      return { status: res.status, data: await res.json() };
    };
    const get = async () => (await send("state")).data;
    const post = async (path, data = {}) =>
      send(path, { revision: (await get()).revision, ...data });
    return { send, get, post, token: () => token, attrs: () => attrs };
  }
  return { client, dir, advance: (n) => (time += n), calls };
}
test("Sesiones independientes en proyectos, notas, perfil, avisos, borrado y reinicio", async (t) => {
  const { client, dir } = await setup(t);
  const a = client(),
    b = client();
  assert.equal((await b.send("profile", {})).status, 401);
  const start = await a.get();
  assert.match(a.attrs(), /HttpOnly; SameSite=Strict/);
  assert(!JSON.stringify(start).includes(a.token()));
  assert.equal((await a.post("examples")).status, 200);
  await a.post("profile", { goal: "Objetivo personal" });
  await a.post("task", {
    action: "add",
    title: "Tarea con avisos",
    project: "Para mí",
    due: Date.now() + 60000,
  });
  const { tasks, history, revision } = await a.get();
  const second = await b.get();
  assert.deepEqual(second.tasks, []);
  assert.deepEqual(second.history, []);
  assert.equal(second.profile.goal, "");
  assert.notEqual(a.token(), b.token());
  assert.equal(
    (await b.send("state", null, { "x-undilly-space": start.space.id })).status,
    401,
  );
  assert.equal((await b.send("reset", { revision })).status, 409);
  assert.equal(
    (await b.post("task", { action: "complete", taskId: tasks[0].id })).status,
    409,
  );
  assert.equal(
    (await b.post("progress", { recordId: history[0].id, progress: "Mío" }))
      .status,
    404,
  );
  assert.equal(
    (
      await b.post("chat", {
        project: tasks[0].project,
        taskId: tasks[0].id,
        turns: [{ role: "user", content: "Hola" }],
      })
    ).status,
    409,
  );
  const ka = (await a.post("push-key")).data.key;
  const kb = (await b.post("push-key")).data.key;
  assert.notEqual(ka, kb);
  await a.post("push", {
    subscription: {
      endpoint: "https://fcm.googleapis.com/test",
      keys: { auth: "x".repeat(25), p256dh: "y".repeat(32) },
    },
  });
  const reminder = { "x-undilly-reminder": tasks[0].id };
  assert.equal((await a.send("reminder", null, reminder)).data.enabled, true);
  assert.equal((await b.send("reminder", null, reminder)).data.enabled, false);
  await b.post("reset");
  assert.equal((await a.get()).tasks.length, tasks.length);
  assert.equal((await a.post("push-key")).data.key, ka);
  const restart = await setup(t, dir);
  assert.equal(
    (await restart.client(a.token()).get()).profile.goal,
    "Objetivo personal",
  );
  assert.equal((await restart.client(b.token()).get()).tasks.length, 0);
});
test("Los datos anteriores requieren código administrativo, de uso único, con vencimiento y rotación", async (t) => {
  const dir = directory();
  writeFileSync(
    join(dir, "sessions.json"),
    JSON.stringify({
      tasks: [],
      history: [],
      profile: { name: "Solo dueño" },
      revision: "antigua",
    }),
  );
  const { client } = await setup(t, dir);
  const a = client(),
    b = client();
  assert.equal((await a.get()).profile.name, "");
  const initial = a.token();
  const expired = issueCode(dir, Date.UTC(2026, 11, 30, 12) - 310000);
  assert.equal((await a.post("link", { code: expired })).status, 403);
  const code = issueCode(dir, Date.UTC(2026, 11, 30, 12));
  assert.equal((await a.post("link", { code })).status, 200);
  assert.notEqual(a.token(), initial);
  assert.equal((await a.get()).profile.name, "Solo dueño");
  assert.equal((await client(initial).get()).profile.name, "");
  assert.equal((await b.post("link", { code })).status, 403);
  assert.equal((await b.get()).profile.name, "");
  const old = a.token();
  assert.equal(
    (await b.post("link", { code: issueCode(dir, Date.UTC(2026, 11, 30, 12)) }))
      .status,
    200,
  );
  assert.equal((await client(old).get()).profile.name, "");
  assert.equal((await b.get()).space.owner, true);
  assert.equal((await b.post("logout")).status, 200);
  assert.equal((await b.get()).space.owner, false);
  assert.equal(
    JSON.parse(readFileSync(join(dir, "sessions.json"))).profile.name,
    "Solo dueño",
  );
});
test("Al expirar se limpia solo la demo inactiva. La salida revoca la cookie", async (t) => {
  const { client, dir, advance } = await setup(t);
  const a = client(),
    b = client();
  await a.post("examples");
  const id = (await a.get()).space.id;
  advance(6 * 86400000);
  await b.post("examples");
  advance(2 * 86400000);
  assert.equal(
    (await a.send("state", null, { "x-undilly-space": id })).status,
    401,
  );
  assert.equal((await a.get()).tasks.length, 0);
  assert.equal((await b.get()).tasks.length, 10);
  assert.equal(readdirSync(join(dir, "visitors")).length, 2);
  const token = b.token();
  assert.equal((await b.post("logout")).status, 200);
  assert.equal((await client(token).get()).tasks.length, 0);
});
test("La caché se separa por visitante. El borrado mantiene el límite, las reservas simultáneas respetan el tope global", async (t) => {
  const dir = directory();
  writeFileSync(join(dir, "voice-usage.json"), JSON.stringify({ used: 5240 }));
  const { client, calls } = await setup(t, dir);
  const a = client(),
    b = client();
  const speak = (c, text) => c.post("speak", { text });
  for (const c of [a, a, b]) await speak(c, "Hola");
  assert.deepEqual(calls, ["Hola", "Hola"]);
  await speak(a, "A".repeat(500));
  await speak(a, "B".repeat(246));
  await a.post("reset");
  assert.equal((await speak(a, "z")).status, 402);
  assert.equal((await a.get()).budget.visitor.used, 750);
  assert.equal((await b.get()).budget.remaining, 6);
  const results = await Promise.all([speak(b, "123456"), speak(b, "789012")]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 402]);
  assert.equal((await b.get()).budget.used, 6000);
  assert.equal(calls.length, 5);
});
test("Topes persistentes por visitante y globales de texto y audio. Recuperación al siguiente día UTC", () => {
  let now = Date.UTC(2026, 11, 30);
  const dir = directory();
  const u = allowance(dir, () => now);
  for (const [kind, n] of [
    ["text", 30],
    ["audio", 60],
  ]) {
    for (const user of ["a", "b", "c", "d"]) {
      for (let i = 0; i < n; i++) u.reserve(user, kind);
      assert.throws(
        () => allowance(dir, () => now).reserve(user, kind),
        /daily/,
      );
    }
    assert.throws(() => allowance(dir, () => now).reserve("e", kind), /daily/);
  }
  now += 86400000;
  u.reserve("a", "text");
  u.reserve("a", "audio");
});
test("Al alcanzar el límite diario la API evita llamadas extra aunque el visitante borre sus datos", async (t) => {
  const { client, calls, advance } = await setup(t);
  const a = client(),
    b = client();
  const turns = [{ role: "user", content: "Hola" }];
  for (let i = 0; i < 30; i++) {
    if (i % 7 === 0) advance(61000);
    assert.equal((await a.post("chat", { turns })).status, 200);
  }
  await a.post("reset");
  assert.equal((await a.post("chat", { turns })).data.error, "daily");
  assert.equal(
    (await a.post("plan", { task: "Moverme", block: "lost", ai: true })).status,
    429,
  );
  assert.equal(calls.length, 30);
  assert.equal((await b.post("chat", { turns })).status, 200);
  assert.equal((await a.post("examples")).status, 200);
});

test("El ejemplo del CV se agrega una vez, conserva los datos personales y no dispara avisos", async (t) => {
  const { client } = await setup(t);
  const { reminder } = await import("../src/schedule.js");
  const { goals } = await import("../src/projects.js");
  const a = client();
  await a.post("task", {
    action: "add",
    title: "Preparar dos ideas",
    project: "Mi meta",
    due: Date.now() + 60000,
  });
  const own = (await a.get()).tasks[0];
  await a.post("examples");
  const one = await a.get();
  await a.post("examples");
  assert.deepEqual((await a.get()).tasks, one.tasks);
  assert.deepEqual(one.tasks[0], own);
  assert.deepEqual(
    goals(one)
      .filter((g) => g.sample)
      .map((g) => [g.sample, g.advances.length, g.pending.length]),
    [["cv", 7, 3]],
  );
  const cv = goals(one).find((g) => g.sample === "cv");
  assert.match(cv.task, /CV a 3 vacantes en 7 días/);
  assert.ok(!cv.reached);
  const start = Date.UTC(2026, 11, 30, 12);
  assert.ok(cv.advances.every((a) => a.record.ended < start));
  assert.ok(cv.pending.every((task) => task.due > start));
  assert.ok(cv.pending.at(-1).due - cv.advances[0].record.ended < 7 * 86400000);
  assert.equal(new Set(one.tasks.map((task) => task.title)).size, 11);
  assert.deepEqual((await a.get()).reached, one.reached);
  const example = one.tasks.find((t) => t.sample && !t.completed);
  assert.equal(reminder(example, example.due + 60000), null);
  await a.post("task", {
    action: "add",
    title: "Revisar una publicación",
    project: example.project,
    due: Date.now() + 60000,
  });
  const added = (await a.get()).tasks[0];
  assert.equal(added.sample, example.sample);
  assert.equal(reminder(added, added.due), null);
});
