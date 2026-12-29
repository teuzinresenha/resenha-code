// Limpa o estado persistido `free-limit` do renderer (Persist.global("free-limit")) no
// SQLite de estado do app. O painel de limite grátis nativo ocupa o lugar do compositor
// enquanto resetAt > agora; limpar o registro e recarregar o renderer devolve o compositor
// e deixa a continuação do AutoWARP aparecer na sessão.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const STORAGE_NAME = 'opencode.global.dat';
const FREE_LIMIT_KEY = 'free-limit';

function profileRoot() {
  return process.env.RESENHA_PROFILE_ROOT || path.join(
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
    'ai.resenha.desktop'
  );
}

function clearFreeLimit(options = {}) {
  const dbFile = options.db || path.join(options.profileRoot || profileRoot(), 'drafts.sqlite');
  if (!fs.existsSync(dbFile)) return { cleared: 0, db: dbFile, exists: false };
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); }
  catch (error) { return { cleared: 0, db: dbFile, error: 'node:sqlite indisponível: ' + (error?.message || error) }; }
  let db;
  try {
    db = new DatabaseSync(dbFile);
    try { db.exec('PRAGMA busy_timeout = 3000'); } catch {}
    const hasTable = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'state'").get();
    if (!hasTable) return { cleared: 0, db: dbFile, exists: true, error: 'tabela state ausente' };
    const result = db.prepare('DELETE FROM state WHERE name = ? AND key = ?').run(STORAGE_NAME, FREE_LIMIT_KEY);
    return { cleared: Number(result?.changes || 0), db: dbFile, exists: true };
  } catch (error) {
    return { cleared: 0, db: dbFile, exists: true, error: error?.message || String(error) };
  } finally {
    try { db?.close(); } catch {}
  }
}

module.exports = { clearFreeLimit, profileRoot, STORAGE_NAME, FREE_LIMIT_KEY };

if (require.main === module) {
  const result = clearFreeLimit();
  console.log(JSON.stringify(result));
  process.exitCode = result.error ? 1 : 0;
}
