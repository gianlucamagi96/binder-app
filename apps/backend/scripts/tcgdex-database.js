/*
 * Lettura statica del repository dei dati di TCGdex
 * (github.com/tcgdex/cards-database, licenza MIT).
 *
 * I file delle carte sono moduli TypeScript: non si eseguono. Il parser di
 * TypeScript ne produce l'albero sintattico e se ne prendono solo i valori
 * letterali (stringhe, numeri, liste, oggetti).
 */
const os = require('os');
const path = require('path');
const fs = require('fs');
const ts = require('typescript');
const { ensureRepo } = require('./supplement-common');

const REPO = 'https://github.com/tcgdex/cards-database.git';
const DB_DIR = process.env.TCGDEX_DB_DIR || path.join(os.tmpdir(), 'binder-tcgdex-db');
const EXCLUDED_SERIES = new Set(['Pokémon TCG Pocket']);

/** Clona (o aggiorna) il repository, solo le cartelle dei dati. */
function ensureTcgdexDatabase() {
  ensureRepo(REPO, DB_DIR, { sparse: ['data', 'data-asia'] });
  return DB_DIR;
}

function literal(node) {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node)) {
    const out = {};
    for (const prop of node.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : null;
      if (key) out[key] = literal(prop.initializer);
    }
    return out;
  }
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return literal(node.expression);
  return undefined;
}

/** L'oggetto principale di un file: la prima variabile inizializzata con un oggetto letterale. */
function mainObject(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (decl.initializer && ts.isObjectLiteralExpression(decl.initializer)) return literal(decl.initializer);
    }
  }
  return null;
}

/** Tutte le carte di una cartella dati: { setId, localId, card }. */
function readCards(root) {
  const cards = [];
  const setIds = new Map();
  for (const serie of fs.readdirSync(root, { withFileTypes: true })) {
    if (!serie.isDirectory() || EXCLUDED_SERIES.has(serie.name)) continue;
    const serieDir = path.join(root, serie.name);
    for (const set of fs.readdirSync(serieDir, { withFileTypes: true })) {
      if (!set.isDirectory()) continue;
      const setFile = path.join(serieDir, `${set.name}.ts`);
      if (!setIds.has(setFile)) setIds.set(setFile, fs.existsSync(setFile) ? (mainObject(setFile)?.id ?? null) : null);
      const setId = setIds.get(setFile);
      if (!setId) continue;
      const setDir = path.join(serieDir, set.name);
      for (const file of fs.readdirSync(setDir)) {
        if (!file.endsWith('.ts')) continue;
        const card = mainObject(path.join(setDir, file));
        if (card) cards.push({ setId, localId: decodeURIComponent(file.slice(0, -3)), card });
      }
    }
  }
  return cards;
}

module.exports = { DB_DIR, ensureTcgdexDatabase, literal, mainObject, readCards };
