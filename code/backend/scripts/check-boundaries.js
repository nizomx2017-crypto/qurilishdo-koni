/**
 * Modul chegaralarini tekshirish:  npm run check:boundaries
 *
 *  1. Modul boshqa modulning faqat index.js iga murojaat qiladi (require('../shop')), ichki fayllariga emas,
 *     va u modul index.js dagi dependsOn ro'yxatida bo'lishi shart.
 *  2. Modul boshqa modul jadvallariga SQL yozmaydi (jadvallar egasi — index.js dagi tables).
 *  3. Hodisa nomi e'lon qiluvchi modul nomi bilan boshlanadi: bus.publish(..., 'shop.order_created') faqat shop'dan.
 * Buzilish bo'lsa exit code 1. Testlar ham shu skriptni ishga tushiradi (test/modules.test.js).
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const MODULES_DIR = path.join(SRC, 'modules');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return e.name.endsWith('.js') ? [p] : [];
  });
}

/** SQL ichida jadval nomi ishlatilganmi (FROM/JOIN/INTO/UPDATE/TABLE dan keyin) */
function sqlTables(src) {
  const found = new Set();
  const re = /\b(?:FROM|JOIN|INTO|UPDATE|TABLE(?:\s+IF\s+(?:NOT\s+)?EXISTS)?)\s+([a-z_][a-z0-9_]*)\b/gi;
  for (const m of src.matchAll(re)) found.add(m[1].toLowerCase());
  return found;
}

function check() {
  const { ORDER } = require('../src/core/modules');
  const manifests = Object.fromEntries(ORDER.map((n) => [n, require(path.join(MODULES_DIR, n))]));
  const owner = new Map();
  const problems = [];
  for (const [name, m] of Object.entries(manifests)) {
    for (const t of m.tables || []) {
      if (owner.has(t)) problems.push(`"${t}" jadvali ikki modulda e'lon qilingan: ${owner.get(t)} va ${name}`);
      owner.set(t, name);
    }
  }

  for (const name of ORDER) {
    const deps = new Set(manifests[name].dependsOn || []);
    for (const file of walk(path.join(MODULES_DIR, name))) {
      const rel = path.relative(path.join(__dirname, '..'), file);
      const src = fs.readFileSync(file, 'utf8');

      for (const m of src.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
        const target = path.resolve(path.dirname(file), m[1]);
        const fromModules = path.relative(MODULES_DIR, target);
        if (fromModules.startsWith('..')) continue; // core/ va boshqalar — mumkin
        const [other, ...rest] = fromModules.split(path.sep);
        if (other === name) continue;
        const isIndex = !rest.length || (rest.length === 1 && /^index(\.js)?$/.test(rest[0]));
        if (!isIndex) problems.push(`${rel}: "${other}" modulining ichki faylini require qilyapti (${m[1]}) — faqat require('../${other}').api`);
        else if (!deps.has(other)) problems.push(`${rel}: "${other}" ishlatilgan, lekin ${name}/index.js dependsOn da yo'q`);
      }

      for (const t of sqlTables(src)) {
        const o = owner.get(t);
        if (o && o !== name) problems.push(`${rel}: "${t}" jadvali "${o}" moduliga tegishli — uning public API'si orqali oling`);
      }

      for (const m of src.matchAll(/publish\([^,]+,\s*['"]([a-z]+)\.[a-z_]+['"]/g)) {
        if (m[1] !== name) problems.push(`${rel}: '${m[1]}.*' hodisasini e'lon qilyapti (faqat '${name}.*')`);
      }
    }
  }
  return problems;
}

module.exports = { check };

if (require.main === module) {
  const problems = check();
  if (problems.length) {
    console.error(`❌ Modul chegaralari buzilgan (${problems.length}):`);
    problems.forEach((p) => console.error(`   • ${p}`));
    process.exit(1);
  }
  console.log('✅ Modul chegaralari toza (user, shop, chat, tgbot, ops)');
}
