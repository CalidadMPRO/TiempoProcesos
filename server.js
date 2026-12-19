require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const path = require('path');

const required = ['DATABASE_URL', 'JWT_SECRET'];
for (const k of required) if (!process.env[k]) throw new Error(`Falta configurar ${k} en .env`);
if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET debe tener al menos 32 caracteres.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 15 });
const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '8mb' }));

async function init() {
  await pool.query(`CREATE TABLE IF NOT EXISTS app_users (
    id BIGSERIAL PRIMARY KEY, username VARCHAR(60) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL, role VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
    active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS studies (
    id TEXT PRIMARY KEY, owner_id BIGINT NOT NULL REFERENCES app_users(id), data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query('CREATE INDEX IF NOT EXISTS studies_owner_updated_idx ON studies(owner_id, updated_at DESC)');
  if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
    const username = process.env.ADMIN_USERNAME.trim();
    const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await pool.query(`INSERT INTO app_users(username,password_hash,role) VALUES($1,$2,'admin') ON CONFLICT(username) DO NOTHING`, [username, hash]);
  }
}
function auth(req,res,next) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return res.status(401).json({error:'Sesión requerida'});
  try { req.user = jwt.verify(h.slice(7), process.env.JWT_SECRET); next(); }
  catch { return res.status(401).json({error:'Sesión inválida o expirada'}); }
}
function admin(req,res,next) { if (req.user.role !== 'admin') return res.status(403).json({error:'Solo el administrador puede realizar esta acción'}); next(); }
app.post('/api/login', async (req,res) => {
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const q = await pool.query('SELECT id,username,password_hash,role,active FROM app_users WHERE username=$1', [username]);
    const u = q.rows[0];
    if (!u || !u.active || !(await bcrypt.compare(password,u.password_hash))) return res.status(401).json({error:'Usuario o contraseña incorrectos'});
    const token = jwt.sign({id:u.id,username:u.username,role:u.role}, process.env.JWT_SECRET, {expiresIn:'10h'});
    res.json({token,username:u.username,role:u.role});
  } catch(e) { console.error(e); res.status(500).json({error:'No se pudo iniciar sesión'}); }
});
app.get('/api/me', auth, async (req,res) => res.json({id:req.user.id,username:req.user.username,role:req.user.role}));
app.get('/api/studies', auth, async (req,res) => {
  try {
    const q = req.user.role === 'admin'
      ? await pool.query('SELECT data,owner_id FROM studies ORDER BY updated_at DESC')
      : await pool.query('SELECT data,owner_id FROM studies WHERE owner_id=$1 ORDER BY updated_at DESC',[req.user.id]);
    res.json(q.rows.map(r => ({...r.data, owner_id:String(r.owner_id)})));
  } catch(e) { console.error(e); res.status(500).json({error:'No se pudieron cargar los estudios'}); }
});
// Sincroniza la lista visible. El usuario solo afecta sus registros; el administrador puede gestionar todos.
app.post('/api/studies/sync', auth, async (req,res) => {
  const studies = req.body && req.body.studies;
  if (!Array.isArray(studies) || studies.length > 3000) return res.status(400).json({error:'Lista de estudios inválida'});
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // No se borran registros por ausencia en el navegador: otro usuario puede haber creado estudios después de la carga.
    // Las eliminaciones se ejecutan únicamente mediante DELETE /api/studies/:id.
    for (const raw of studies) {
      if (!raw || typeof raw !== 'object' || !raw.id) continue;
      const id = String(raw.id).slice(0,120);
      const clean = {...raw}; delete clean.owner_id;
      const found = await client.query('SELECT owner_id FROM studies WHERE id=$1',[id]);
      if (!found.rowCount) {
        await client.query('INSERT INTO studies(id,owner_id,data,updated_at) VALUES($1,$2,$3,NOW())',[id,req.user.id,clean]);
      } else if (req.user.role === 'admin' || String(found.rows[0].owner_id) === String(req.user.id)) {
        await client.query('UPDATE studies SET data=$2,updated_at=NOW() WHERE id=$1',[id,clean]);
      }
    }
    await client.query('COMMIT'); res.json({ok:true});
  } catch(e) { await client.query('ROLLBACK'); console.error(e); res.status(500).json({error:'No se pudieron guardar los estudios'}); }
  finally { client.release(); }
});
app.delete('/api/studies/:id', auth, async (req,res) => {
  try {
    const q = req.user.role === 'admin'
      ? await pool.query('DELETE FROM studies WHERE id=$1',[req.params.id])
      : await pool.query('DELETE FROM studies WHERE id=$1 AND owner_id=$2',[req.params.id,req.user.id]);
    if (!q.rowCount) return res.status(404).json({error:'Estudio no encontrado o sin permisos'});
    res.json({ok:true});
  } catch(e) { console.error(e); res.status(500).json({error:'No se pudo eliminar el estudio'}); }
});
app.get('/api/users', auth, admin, async (req,res) => {
  const q = await pool.query('SELECT id,username,role,active,created_at FROM app_users ORDER BY username'); res.json(q.rows);
});
app.post('/api/users', auth, admin, async (req,res) => {
  try {
    const username = String(req.body.username || '').trim(); const password = String(req.body.password || '');
    if (!/^[a-zA-Z0-9._-]{3,60}$/.test(username)) return res.status(400).json({error:'El usuario debe tener entre 3 y 60 caracteres (letras, números, punto, guion o guion bajo).'});
    if (password.length < 10) return res.status(400).json({error:'La contraseña debe tener al menos 10 caracteres.'});
    const hash = await bcrypt.hash(password,12);
    const q = await pool.query("INSERT INTO app_users(username,password_hash,role) VALUES($1,$2,'user') RETURNING id,username,role,active",[username,hash]); res.status(201).json(q.rows[0]);
  } catch(e) { if(e.code==='23505') return res.status(409).json({error:'Ese nombre de usuario ya existe'}); console.error(e); res.status(500).json({error:'No se pudo crear el usuario'}); }
});
app.patch('/api/users/:id', auth, admin, async (req,res) => {
  const active = req.body.active;
  if (typeof active !== 'boolean') return res.status(400).json({error:'Estado inválido'});
  if (String(req.user.id) === String(req.params.id) && !active) return res.status(400).json({error:'No puedes desactivar tu propia cuenta'});
  const q = await pool.query('UPDATE app_users SET active=$1 WHERE id=$2 RETURNING id,username,role,active',[active,req.params.id]);
  if(!q.rowCount) return res.status(404).json({error:'Usuario no encontrado'}); res.json(q.rows[0]);
});
app.use('/assets', express.static(path.join(__dirname,'public','assets')));
app.get('/', (req,res) => res.sendFile(path.join(__dirname,'public','login.html')));
app.get('/app', (req,res) => res.sendFile(path.join(__dirname,'public','app.html')));
app.get('/usuarios.html', (req,res) => res.sendFile(path.join(__dirname,'public','usuarios.html')));
app.use(express.static(path.join(__dirname,'public')));
const port = Number(process.env.PORT || 3000); const host = process.env.HOST || '0.0.0.0';
init().then(() => app.listen(port,host,() => console.log(`Impactex disponible en http://${host}:${port}`))).catch(e => { console.error('Error iniciando la aplicación:',e); process.exit(1); });
