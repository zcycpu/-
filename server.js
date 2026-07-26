const express = require('express');
const session = require('express-session');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { nanoid } = require('nanoid');
const { Parser } = require('json2csv');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123456';
const SESSION_SECRET = process.env.SESSION_SECRET || 'survey-system-dev-secret';
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('缺少 DATABASE_URL。PostgreSQL 正式版需要设置 DATABASE_URL 环境变量。');
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false
});

function now() { return new Date().toISOString(); }
async function q(text, params = []) { const r = await pool.query(text, params); return r; }
function defaultSchema(title = '未命名问卷') {
  return {
    version: 1,
    title,
    description: '请根据实际情况填写以下问题。',
    pages: [
      { id: 'p1', title: '基本信息', questions: [
        { id: 'Q1', variable: 'gender', type: 'single', title: '您的性别是？', required: true, options: [{label:'男', value:'male'}, {label:'女', value:'female'}] },
        { id: 'Q2', variable: 'age', type: 'number', title: '您的年龄是？', required: true, validation: { min: 1, max: 120 } },
        { id: 'Q3', variable: 'has_training', type: 'single', title: '您是否参加过相关培训？', required: true, options: [{label:'是', value:'yes'}, {label:'否', value:'no'}] }
      ]},
      { id: 'p2', title: '培训情况', showIf: { all: [{ question: 'Q3', op: 'eq', value: 'yes' }] }, questions: [
        { id: 'Q4', variable: 'training_score', type: 'scale', title: '您对培训的满意度如何？', required: true, scale: { min: 1, max: 5, minLabel: '很不满意', maxLabel: '很满意' } }
      ]},
      { id: 'p3', title: '结束', questions: [
        { id: 'Q5', variable: 'comment', type: 'text', title: '您还有其他补充意见吗？', required: false }
      ]}
    ],
    logicRules: []
  };
}

async function initDb() {
  await q(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS surveys (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  schema_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  survey_id TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  survey_version INTEGER NOT NULL DEFAULT 1,
  answers_json JSONB NOT NULL,
  meta_json JSONB NOT NULL,
  started_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER
);
CREATE INDEX IF NOT EXISTS idx_surveys_slug ON surveys(slug);
CREATE INDEX IF NOT EXISTS idx_responses_survey_id ON responses(survey_id);
`);
  const pw = await q('SELECT value FROM settings WHERE key=$1', ['admin_password_hash']);
  if (pw.rowCount === 0) {
    await q('INSERT INTO settings(key,value) VALUES($1,$2)', ['admin_password_hash', bcrypt.hashSync(ADMIN_PASSWORD, 10)]);
    console.log(`Admin password initialized. Default/env password: ${ADMIN_PASSWORD}`);
  }
}

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({ secret: SESSION_SECRET, resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true' } }));
app.use(express.static(path.join(__dirname, 'public')));

function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) return next();
  return res.status(401).json({ error: 'unauthorized' });
}
function parseSurvey(row) {
  if (!row) return null;
  return { ...row, schema: typeof row.schema_json === 'string' ? JSON.parse(row.schema_json) : row.schema_json, response_count: Number(row.response_count || 0) };
}

app.get('/', (req, res) => res.redirect('/admin'));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/s/:slug', (req, res) => res.sendFile(path.join(__dirname, 'public', 'survey.html')));

app.post('/api/admin/login', async (req, res) => {
  const { password } = req.body;
  const row = (await q('SELECT value FROM settings WHERE key=$1', ['admin_password_hash'])).rows[0];
  if (password && row && bcrypt.compareSync(password, row.value)) {
    req.session.admin = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: '密码错误' });
});
app.post('/api/admin/logout', requireAdmin, (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/admin/me', (req, res) => res.json({ admin: !!(req.session && req.session.admin) }));

app.get('/api/admin/surveys', requireAdmin, async (req, res) => {
  const rows = (await q(`SELECT s.*, COUNT(r.id) AS response_count FROM surveys s LEFT JOIN responses r ON s.id=r.survey_id GROUP BY s.id ORDER BY s.updated_at DESC`)).rows;
  res.json(rows.map(parseSurvey));
});
app.post('/api/admin/surveys', requireAdmin, async (req, res) => {
  const id = nanoid(10);
  const slug = (req.body.slug || nanoid(8)).replace(/[^a-zA-Z0-9_-]/g, '');
  const title = req.body.title || '未命名问卷';
  const schema = defaultSchema(title);
  const t = now();
  await q(`INSERT INTO surveys(id,slug,title,description,status,schema_json,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [id, slug, title, schema.description, 'draft', schema, t, t]);
  const row = (await q('SELECT * FROM surveys WHERE id=$1', [id])).rows[0];
  res.json(parseSurvey(row));
});
app.get('/api/admin/surveys/:id', requireAdmin, async (req, res) => {
  const row = (await q('SELECT * FROM surveys WHERE id=$1', [req.params.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'not found' });
  res.json(parseSurvey(row));
});
app.put('/api/admin/surveys/:id', requireAdmin, async (req, res) => {
  const row = (await q('SELECT * FROM surveys WHERE id=$1', [req.params.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'not found' });
  const currentSchema = typeof row.schema_json === 'string' ? JSON.parse(row.schema_json) : row.schema_json;
  const schema = req.body.schema || currentSchema;
  const title = req.body.title || schema.title || row.title;
  const description = req.body.description ?? schema.description ?? row.description;
  schema.title = title; schema.description = description; schema.version = (schema.version || 1) + 1;
  await q('UPDATE surveys SET title=$1, description=$2, schema_json=$3, updated_at=$4 WHERE id=$5', [title, description, schema, now(), req.params.id]);
  const updated = (await q('SELECT * FROM surveys WHERE id=$1', [req.params.id])).rows[0];
  res.json(parseSurvey(updated));
});
app.post('/api/admin/surveys/:id/status', requireAdmin, async (req, res) => {
  const status = req.body.status === 'published' ? 'published' : req.body.status === 'closed' ? 'closed' : 'draft';
  const published_at = status === 'published' ? now() : null;
  await q('UPDATE surveys SET status=$1, published_at=COALESCE($2, published_at), updated_at=$3 WHERE id=$4', [status, published_at, now(), req.params.id]);
  res.json({ ok: true, status });
});
app.delete('/api/admin/surveys/:id', requireAdmin, async (req, res) => {
  await q('DELETE FROM surveys WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
});

app.get('/api/surveys/slug/:slug', async (req, res) => {
  const row = (await q('SELECT * FROM surveys WHERE slug=$1', [req.params.slug])).rows[0];
  if (!row) return res.status(404).json({ error: '问卷不存在' });
  if (row.status !== 'published') return res.status(403).json({ error: '问卷未发布或已关闭' });
  const survey = parseSurvey(row);
  res.json({ id: survey.id, slug: survey.slug, title: survey.title, description: survey.description, schema: survey.schema });
});
app.post('/api/surveys/:id/responses', async (req, res) => {
  const row = (await q('SELECT * FROM surveys WHERE id=$1', [req.params.id])).rows[0];
  if (!row || row.status !== 'published') return res.status(403).json({ error: '问卷不可提交' });
  const id = nanoid(12);
  const schema = typeof row.schema_json === 'string' ? JSON.parse(row.schema_json) : row.schema_json;
  const meta = { userAgent: req.get('user-agent') || '', ipHash: bcrypt.hashSync(req.ip || '', 4) };
  await q(`INSERT INTO responses(id,survey_id,survey_version,answers_json,meta_json,started_at,submitted_at,duration_seconds) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [id, row.id, schema.version || 1, req.body.answers || {}, meta, req.body.started_at || null, now(), req.body.duration_seconds || null]);
  res.json({ ok: true, response_id: id });
});

app.get('/api/admin/surveys/:id/responses', requireAdmin, async (req, res) => {
  const rows = (await q('SELECT * FROM responses WHERE survey_id=$1 ORDER BY submitted_at DESC', [req.params.id])).rows;
  res.json(rows.map(r => ({ ...r, answers: typeof r.answers_json === 'string' ? JSON.parse(r.answers_json) : r.answers_json, meta: typeof r.meta_json === 'string' ? JSON.parse(r.meta_json) : r.meta_json })));
});
app.get('/api/admin/surveys/:id/stats', requireAdmin, async (req, res) => {
  const survey = parseSurvey((await q('SELECT * FROM surveys WHERE id=$1', [req.params.id])).rows[0]);
  if (!survey) return res.status(404).json({ error: 'not found' });
  const responses = (await q('SELECT answers_json, submitted_at, duration_seconds FROM responses WHERE survey_id=$1', [req.params.id])).rows.map(r => ({...r, answers: typeof r.answers_json === 'string' ? JSON.parse(r.answers_json) : r.answers_json}));
  const questions = survey.schema.pages.flatMap(p => (p.questions || []).map(q => ({...q, pageTitle: p.title})));
  const stats = questions.map(qs => {
    const vals = responses.map(r => r.answers[qs.id]).filter(v => v !== undefined && v !== null && v !== '');
    const base = { id: qs.id, variable: qs.variable, title: qs.title, type: qs.type, count: vals.length };
    if (['single','scale'].includes(qs.type)) {
      const counts = {};
      vals.forEach(v => { counts[v] = (counts[v] || 0) + 1; });
      base.counts = counts;
    } else if (qs.type === 'multi') {
      const counts = {};
      vals.flat().forEach(v => { counts[v] = (counts[v] || 0) + 1; });
      base.counts = counts;
    } else if (qs.type === 'number') {
      const nums = vals.map(Number).filter(Number.isFinite);
      base.mean = nums.length ? nums.reduce((a,b)=>a+b,0)/nums.length : null;
      base.min = nums.length ? Math.min(...nums) : null;
      base.max = nums.length ? Math.max(...nums) : null;
    } else {
      base.samples = vals.slice(0, 20);
    }
    return base;
  });
  const durations = responses.filter(r=>r.duration_seconds).map(r=>Number(r.duration_seconds));
  const avgDuration = durations.reduce((a,b)=>a+b,0) / (durations.length || 1);
  res.json({ total: responses.length, avgDuration, stats });
});
app.get('/api/admin/surveys/:id/export.csv', requireAdmin, async (req, res) => {
  const survey = parseSurvey((await q('SELECT * FROM surveys WHERE id=$1', [req.params.id])).rows[0]);
  const responses = (await q('SELECT * FROM responses WHERE survey_id=$1 ORDER BY submitted_at', [req.params.id])).rows;
  const questions = survey.schema.pages.flatMap(p => p.questions || []);
  const rows = responses.map(r => {
    const answers = typeof r.answers_json === 'string' ? JSON.parse(r.answers_json) : r.answers_json;
    const out = { response_id: r.id, submitted_at: r.submitted_at, duration_seconds: r.duration_seconds };
    questions.forEach(qs => out[qs.variable || qs.id] = Array.isArray(answers[qs.id]) ? answers[qs.id].join('|') : (answers[qs.id] ?? ''));
    return out;
  });
  const parser = new Parser();
  res.header('Content-Type', 'text/csv; charset=utf-8');
  res.attachment(`${survey.slug}_responses.csv`);
  res.send('\ufeff' + (rows.length ? parser.parse(rows) : ''));
});

initDb()
  .then(() => app.listen(PORT, () => console.log(`Survey system running: http://localhost:${PORT}`)))
  .catch(err => { console.error('数据库初始化失败：', err); process.exit(1); });
