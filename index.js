const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const connectionString = process.env.DATABASE_URL;
const useSSL = connectionString && connectionString.includes('sslmode=require');
const pool = new Pool({ connectionString, ssl: useSSL ? { rejectUnauthorized: false } : false });

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS clientes (
      id SERIAL PRIMARY KEY,
      nombre VARCHAR(100) NOT NULL,
      email VARCHAR(120) UNIQUE NOT NULL,
      telefono VARCHAR(30) NOT NULL
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ordenes (
      id SERIAL PRIMARY KEY,
      cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
      plato VARCHAR(120) NOT NULL,
      extras VARCHAR(200),
      estado VARCHAR(20) NOT NULL DEFAULT 'created',
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}
init().catch(err => console.error(err));

app.get('/health', (req,res)=> res.json({ok:true}));

app.post('/clientes/registrar', async (req, res) => {
  try {
    const { nombre, email, telefono } = req.body || {};
    if (!nombre || !email || !telefono) return res.status(400).json({error:'Faltan campos'});
    const q = `INSERT INTO clientes(nombre,email,telefono) VALUES ($1,$2,$3) RETURNING *`;
    const { rows } = await pool.query(q, [nombre, email, telefono]);
    res.status(201).json(rows[0]);
  } catch (e) {
    res.status(500).json({error:'Error'});
  }
});

app.post('/clientes/login', async (req, res) => {
  try {
    const { email, telefono } = req.body || {};
    const q = `SELECT * FROM clientes WHERE email=$1 AND telefono=$2`;
    const { rows } = await pool.query(q, [email, telefono]);
    if (rows.length === 0) return res.status(401).json({error:'Credenciales inválidas'});
    res.json(rows[0]);
  } catch (e) {
    res.status(500).json({error:'Error'});
  }
});

app.post('/ordenes', async (req, res) => {
  try {
    const { cliente_id, plato, extras } = req.body || {};
    const q = `INSERT INTO ordenes(cliente_id, plato, extras) VALUES ($1,$2,$3) RETURNING *`;
    const { rows } = await pool.query(q, [cliente_id, plato, extras]);
    res.status(201).json(rows[0]);
  } catch (e) {
    res.status(500).json({error:'Error'});
  }
});

app.get('/ordenes/:clienteId', async (req, res) => {
  const { clienteId } = req.params;
  const { rows } = await pool.query(`SELECT * FROM ordenes WHERE cliente_id=$1`, [clienteId]);
  res.json(rows);
});

app.patch('/ordenes/:id/estado', async (req, res) => {
  const { id } = req.params;
  const { rows } = await pool.query(`SELECT * FROM ordenes WHERE id=$1`, [id]);
  if (rows.length === 0) return res.status(404).json({error:'No encontrada'});
  let next = rows[0].estado === 'created' ? 'preparing' : rows[0].estado === 'preparing' ? 'delivered' : 'delivered';
  const upd = await pool.query(`UPDATE ordenes SET estado=$1 WHERE id=$2 RETURNING *`, [next, id]);
  res.json(upd.rows[0]);
});

app.get('/', (req, res) => {
  const indexPath = path.join(__dirname, 'public', 'index.html');
  if (fs.existsSync(indexPath)) res.sendFile(indexPath);
  else res.send("<h1>API Funcionando</h1>");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor en puerto ${PORT}`));
