'use strict'
// Suivi du jeu une fois lance : il vit sans le lanceur, qui se ferme quand la fenetre du jeu est la.
//  jeu.json    : { pid, debut } de la derniere partie lancee
//  jeu-signal  : ecrit par notre mod (option -Dgodtower.signal) : « pret » au premier ecran affiche, « fin » a une fermeture normale
//  jeu-sortie.log : sortie du jeu (un fichier, pas des tuyaux : le jeu n'a pas besoin du lanceur)
const path = require('path')
const fs = require('fs')
const { execFile } = require('child_process')

const f = (root) => ({ suivi: path.join(root, 'jeu.json'), signal: path.join(root, 'jeu-signal'), sortie: path.join(root, 'jeu-sortie.log') })
const texte = (p) => { try { return fs.readFileSync(p, 'utf8') } catch { return '' } }
function suivi(root) { try { const j = JSON.parse(texte(f(root).suivi)); return Number.isInteger(j.pid) && j.pid > 0 ? j : null } catch { return null } }
const signal = (root) => texte(f(root).signal)

// Un numero de processus peut resservir a un autre programme : on verifie que c'est bien Java
function nomDe(pid) {
  return new Promise((ok) => {
    const [c, a] = process.platform === 'win32' ? ['tasklist', ['/FI', 'PID eq ' + pid, '/FO', 'CSV', '/NH']] : ['ps', ['-p', String(pid), '-o', 'comm=']]
    execFile(c, a, { timeout: 6000, windowsHide: true }, (e, out) => ok(e && !out && e.code !== 1 ? null : String(out)))
  })
}
async function ouvert(root) {
  const j = suivi(root)
  if (!j) return false
  try { process.kill(j.pid, 0) } catch (e) { if (e.code !== 'EPERM') return false }
  const n = await nomDe(j.pid)
  return n == null || /java/i.test(n)
}

// Rapide (sans lancer de programme) : le processus noté existe-t-il encore ?
function vivant(root) {
  const j = suivi(root)
  if (!j) return false
  try { process.kill(j.pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

function preparer(root) {
  const p = f(root)
  fs.mkdirSync(root, { recursive: true })
  fs.rmSync(p.signal, { force: true })
  return { signal: p.signal, sortie: fs.openSync(p.sortie, 'w') }
}
function noter(root, pid, debut) { fs.writeFileSync(f(root).suivi, JSON.stringify({ pid, debut })) }
function oublier(root) { fs.rmSync(f(root).suivi, { force: true }) }

// Rapport de plantage ecrit depuis « debut » (celui du jeu ou celui de Java), sinon null
function rapport(mcDir, debut) {
  let r = null
  const voir = (dir, re) => { try { for (const n of fs.readdirSync(dir)) { if (!re.test(n)) continue; const p = path.join(dir, n), m = fs.statSync(p).mtimeMs; if (m >= debut && (!r || m > r.m)) r = { p, m } } } catch {} }
  voir(path.join(mcDir, 'crash-reports'), /\.txt$/); voir(mcDir, /^hs_err_pid\d+\.log$/)
  return r && r.p
}
// A l'ouverture du lanceur : la derniere partie a-t-elle plante apres sa fermeture ? Dit une seule fois.
function plantage(root, mcDir) {
  const j = suivi(root)
  if (!j) return null
  const r = /fin/.test(signal(root)) ? null : rapport(mcDir, j.debut)
  oublier(root)
  return r
}
// La fenetre du jeu est la : signal du mod ; secours, la ligne « Sound engine started » du journal (fin du chargement) depuis 20 s
let vuSon = 0
function pret(root) {
  if (/pret/.test(signal(root))) return true
  if (!vuSon && /Sound engine started/.test(texte(f(root).sortie))) vuSon = Date.now()
  return vuSon > 0 && Date.now() - vuSon > 20000
}
function remettre() { vuSon = 0 }
module.exports = { ouvert, vivant, preparer, noter, oublier, rapport, plantage, pret, remettre, signal }
