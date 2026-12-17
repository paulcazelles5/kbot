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

async function findQuizByTitle(title, count) {
  const url = `https://create.kahoot.it/rest/kahoots/?query=${encodeURIComponent(title)}&limit=25&cursor=0&searchCluster=1&includeExtendedCounters=false&inventoryItemId=ANY`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const cards = ((await res.json()).entities || []).map((e) => e.card).filter(Boolean);
  const norm = (t) => String(t || "").trim().toLowerCase();
  const hit = cards.find((c) => norm(c.title) === norm(title) && (!count || c.number_of_questions === count))
    || cards.find((c) => norm(c.title) === norm(title));
  return hit ? loadQuiz(hit.uuid) : null;
}

app.post("/api/join", async (req, res) => {
  const { pin, name, quizId, apiKey, model, baseUrl } = req.body || {};
  if (!pin || !name || !apiKey) {
    return res.status(400).json({ error: "pin, name et apiKey sont requis" });
  }
  const id = crypto.randomUUID();
  const bot = { name, pin, status: "connexion", log: [], client: null };
  bots.set(id, bot);

  try {
    let questions = quizId ? await loadQuiz(quizId) : null;
    const base = (baseUrl || process.env.ANTHROPIC_BASE_URL || "").trim();
    const anthropic = new Anthropic({ apiKey, ...(base ? { baseURL: base } : {}) });
    const client = new Kahoot();
    bot.client = client;
    let counter = 0;

    client.on("Joined", () => { bot.status = "en jeu"; log(bot, `${name} a rejoint la partie`); });
    client.on("QuizStart", async (quiz) => {
      counter = 0;
      log(bot, "Le quiz démarre");
      if (questions) return;
      const title = quiz && quiz.name;
      if (!title) return log(bot, "Nom du quiz inconnu : réponses au hasard");
      try {
        questions = await findQuizByTitle(title, quiz.questionCount);
        log(bot, questions ? `Quiz trouvé : ${title}` : `Quiz « ${title} » introuvable (privé ?) : réponses au hasard`);
      } catch (e) { log(bot, `Recherche du quiz échouée : ${e.message}`); }
    });

    client.on("QuestionStart", async (q) => {
      const idx = typeof q.index === "number" ? q.index : counter;
      counter++;
      const data = questions && questions[idx];
      if (!data || !data.choices) {
        const nb = (q.quizQuestionAnswers && q.quizQuestionAnswers[idx]) || 4;
        const r = Math.floor(Math.random() * nb);
        q.answer(r);
        return log(bot, `Q${idx + 1} : quiz inconnu, réponse au hasard (${r})`);
      }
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
