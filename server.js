const express = require('express');
const Kahoot = require('kahoot.js-latest');

const app = express();
app.use(express.json());
app.use(express.static('public'));

const sessions = new Map();
const DEF = {
  key: process.env.FREELLMAPI_KEY || '',
  baseUrl: process.env.FREELLMAPI_BASE_URL || 'https://api.freellmapi.ai/v1',
  model: process.env.FREELLMAPI_MODEL || 'glm-5.2',
};

function log(s, msg) {
  s.log.push(new Date().toLocaleTimeString() + ' ' + msg);
  if (s.log.length > 100) s.log.shift();
}

app.post('/api/join', (req, res) => {
  const { pin, name, apiKey, baseUrl, model } = req.body || {};
  if (!pin || !name) return res.status(400).json({ error: 'pin and name required' });
  const id = Math.random().toString(36).slice(2, 10);
  const client = new Kahoot();
  const s = {
    client, status: 'connecting', name, pin, question: null, log: [],
    cfg: {
      key: apiKey || DEF.key,
      baseUrl: (baseUrl || DEF.baseUrl).replace(/\/$/, ''),
      model: model || DEF.model,
    },
  };
  sessions.set(id, s);

  client.on('Joined', () => { s.status = 'joined'; log(s, 'Joined as ' + name); });
  client.on('QuizStart', () => log(s, 'Quiz started'));
  client.on('QuestionStart', (q) => {
    s.question = { q, count: (q.quizQuestionAnswers || [])[q.questionIndex] || q.numberOfChoices || 4, type: q.type, answered: false, at: Date.now() };
    log(s, 'Question: ' + s.question.count + ' choices (' + q.type + ')');
  });
  client.on('QuestionEnd', (e) => {
    log(s, e.isCorrect ? 'Correct' : 'Wrong / no answer');
    s.question = null;
  });
  client.on('QuizEnd', () => { s.status = 'ended'; log(s, 'Quiz ended'); });
  client.on('Disconnect', (reason) => { s.status = 'disconnected'; log(s, 'Disconnected: ' + reason); });

  client.join(String(pin), String(name)).catch((err) => {
    s.status = 'error';
    log(s, 'Join failed: ' + (err && err.description ? err.description : err));
  });
  res.json({ id });
});

app.get('/api/state/:id', (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'unknown session' });
  const q = s.question;
  res.json({
    status: s.status, name: s.name, pin: s.pin, log: s.log,
    question: q ? { count: q.count, type: q.type, answered: q.answered } : null,
  });
});

function submit(s, index) {
  const q = s.question;
  if (!q) throw new Error('No active question');
  if (q.answered) throw new Error('Already answered');
  q.q.answer(index);
  q.answered = true;
  log(s, 'Answered ' + (index + 1));
}

app.post('/api/answer/:id', (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'unknown session' });
  try { submit(s, Number(req.body.index)); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/ask/:id', async (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'unknown session' });
  const text = String((req.body || {}).text || '').trim();
  if (!text) return res.status(400).json({ error: 'text required' });
  if (!s.cfg.key) return res.status(400).json({ error: 'FreeLLMAPI key missing' });
  const count = s.question ? s.question.count : 4;
  try {
    const r = await fetch(s.cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.cfg.key },
      body: JSON.stringify({
        model: s.cfg.model,
        temperature: 0,
        messages: [
          { role: 'system', content: 'You answer multiple-choice quiz questions. The choices are numbered 1 to ' + count + ' in the order given. Reply with ONLY the number of the correct choice.' },
          { role: 'user', content: text },
        ],
      }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error((data.error && data.error.message) || 'LLM error ' + r.status);
    const out = (data.choices[0].message.content || '').match(/\d+/);
    const n = out ? parseInt(out[0], 10) : NaN;
    if (!(n >= 1 && n <= count)) throw new Error('Unusable LLM reply');
    log(s, 'LLM chose ' + n);
    if (s.question && !s.question.answered) submit(s, n - 1);
    res.json({ choice: n });
  } catch (e) {
    log(s, 'Ask failed: ' + e.message);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/leave/:id', (req, res) => {
  const s = sessions.get(req.params.id);
  if (s) { try { s.client.leave(); } catch (_) {} sessions.delete(req.params.id); }
  res.json({ ok: true });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('kbot on http://localhost:' + port));
