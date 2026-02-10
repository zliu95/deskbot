const path = require('path');
const Database = require('better-sqlite3');
const { app } = require('electron');

let db = null;

function getDbPath() {
  return path.join(app.getPath('userData'), 'deskbot.db');
}

function getDb() {
  if (db) return db;
  db = new Database(getDbPath());
  initDb(db);
  return db;
}

function initDb(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

function getSetting(key) {
  const database = getDb();
  const row = database.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return null;
  try {
    return JSON.parse(row.value);
  } catch (_error) {
    return row.value;
  }
}

function setSetting(key, value) {
  const database = getDb();
  const payload = JSON.stringify(value);
  database
    .prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(key, payload, Date.now());
}

module.exports = {
  getDb,
  getSetting,
  setSetting
};
