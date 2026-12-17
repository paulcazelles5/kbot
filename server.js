const express = require("express");
const crypto = require("crypto");
const path = require("path");
const Kahoot = require("kahoot.js-updated");
const Anthropic = require("@anthropic-ai/sdk");

const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.APP_PASSWORD || "";
const app = express();
app.use(express.json());

// --- Protection simple par mot de passe (header x-password) ---
app.use("/api", (req, res, next) => {
  if (PASSWORD && req.get("x-password") !== PASSWORD) {
    return res.status(401).json({ error: "Mot de passe incorrect" });
  }
  next();
});
app.use(express.static(path.join(__dirname, "public")));

const bots = new Map(); // id -> { client, log[], status }

function log(bot, msg) {
  bot.log.push({ t: new Date().toISOString(), msg });
  if (bot.log.length > 200) bot.log.shift();
}

async function loadQuiz(id) {
  const res = await fetch(`https://create.kahoot.it/rest/kahoots/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`Quiz introuvable ou privé (HTTP ${res.status})`);
  const data = await res.json();
  return data.questions || [];
}

app.post("/api/join", async (req, res) => {
  const { pin, name, quizId, apiKey, model, baseUrl } = req.body || {};
  if (!pin || !name || !quizId || !apiKey) {
    return res.status(400).json({ error: "pin, name, quizId et apiKey sont requis" });
  }
  const id = crypto.randomUUID();
  const bot = { name, pin, status: "connexion", log: [], client: null };
  bots.set(id, bot);

  try {
    const questions = await loadQuiz(quizId);
    const base = (baseUrl || process.env.ANTHROPIC_BASE_URL || "").trim();
    const anthropic = new Anthropic({ apiKey, ...(base ? { baseURL: base } : {}) });
    const client = new Kahoot();
    bot.client = client;
    let counter = 0;

    client.on("Joined", () => { bot.status = "en jeu"; log(bot, `${name} a rejoint la partie`); });
    client.on("QuizStart", () => { counter = 0; log(bot, "Le quiz démarre"); });

    client.on("QuestionStart", async (q) => {
      const idx = typeof q.index === "number" ? q.index : counter;
      counter++;
      const data = questions[idx];
      if (!data || !data.choices) return log(bot, `Question ${idx + 1} : données absentes`);
      const choices = data.choices.map((c, i) => `${i}: ${c.answer}`).join("\n");
      try {
        const msg = await anthropic.messages.create({
          model: model || "claude-haiku-5-5",
          max_tokens: 10,
          messages: [{
            role: "user",
            content: `${data.question}\n${choices}\nRéponds uniquement par le numéro de la bonne réponse.`,
          }],
        });
        let n = parseInt(msg.content[0].text.trim(), 10);
        if (Number.isNaN(n) || n < 0 || n >= data.choices.length) n = 0;
        q.answer(n);
        log(bot, `Q${idx + 1} : réponse ${n} (${data.choices[n].answer})`);
      } catch (e) {
        log(bot, `Q${idx + 1} : erreur API (${e.message})`);
      }
    });

    client.on("Disconnect", (reason) => { bot.status = "déconnecté"; log(bot, `Déconnecté : ${reason}`); });
    client.on("Podium", () => log(bot, "Partie terminée"));

    await client.join(pin, name);
    res.json({ id });
  } catch (e) {
    bot.status = "erreur";
    log(bot, e.message);
    res.status(500).json({ error: e.message, id });
  }
});

app.get("/api/bots", (req, res) => {
  res.json([...bots].map(([id, b]) => ({ id, name: b.name, pin: b.pin, status: b.status, log: b.log.slice(-30) })));
});

app.post("/api/stop/:id", (req, res) => {
  const bot = bots.get(req.params.id);
  if (!bot) return res.status(404).json({ error: "Bot inconnu" });
  try { bot.client && bot.client.leave(); } catch {}
  bots.delete(req.params.id);
  res.json({ ok: true });
});

app.listen(PORT, () => console.log(`kbot sur http://localhost:${PORT}`));
