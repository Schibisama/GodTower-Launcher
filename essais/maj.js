// Essais de la mise à jour du lanceur, sans Electron : node essais/maj.js
const { chercher, plusRecente } = require('../src/maj'), fs = require('fs'), os = require('os'), path = require('path'), { EventEmitter } = require('events')
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms))
function monde(p = {}) {
  const u = new EventEmitter(); u.installe = 0
  u.setFeedURL = (d) => { u.depot = d }
  u.checkForUpdates = p.verif || (async () => ({ updateInfo: { version: p.v || '1.2.1', files: [] } }))
  u.downloadUpdate = p.charge || (async () => { u.emit('download-progress', { percent: 50 }) })
  u.quitAndInstall = (...a) => { u.installe++; u.args = a; if (p.ferme) p.ferme() }
  const ev = [], log = []
  return { u, ev, log, o: { updater: u, jeton: { cancel() { u.coupe = true } }, version: '1.2.0', plateforme: 'win32', root: p.root || fs.mkdtempSync(path.join(os.tmpdir(), 'maj-')), telechargements: os.tmpdir(),
    emit: (d) => ev.push(d.phase), log: (t) => log.push(t), occupe: p.occupe || (async () => false), prevenir: async () => true } }
}
let faux = 0
const dit = (n, bon, plus = '') => { console.log((bon ? '  ok   ' : '  FAUX ') + n, plus); if (!bon) faux++ }
;(async () => {
  dit('ordre des versions', plusRecente('1.10.0', '1.9.9') && !plusRecente('1.2.0', '1.2.0') && !plusRecente('1.1.9', '1.2.0'))
  let m = monde(); let fini = false; chercher(m.o).then(() => { fini = true }); await attendre(100)
  dit('version plus récente : installée en silence puis rouverte', m.u.installe === 1 && m.u.args[0] === true && m.u.args[1] === true && m.u.allowDowngrade === false && m.u.depot.repo === 'GodTower-Launcher', m.ev.join(','))
  const root = m.o.root
  m = monde({ root }); dit('même version déjà essayée : pas de boucle', await chercher(m.o) === 'rien' && m.u.installe === 0 && !m.ev.length)
  m = monde({ root }); m.o.version = '1.2.1'; dit('installée : la note est effacée', await chercher(m.o) === 'rien' && !fs.existsSync(path.join(root, 'maj-lanceur.json')))
  m = monde({ v: '1.1.9' }); dit('version plus ancienne refusée', await chercher(m.o) === 'rien' && !m.u.installe && !m.ev.length)
  m = monde({ v: '../9.9.9' }); dit('version illisible refusée', await chercher(m.o) === 'rien' && !m.u.installe)
  m = monde({ verif: async () => { throw new Error('net::ERR_NAME_NOT_RESOLVED') } }); dit('pas d\'internet : on continue', await chercher(m.o) === 'rien' && !m.ev.length, m.log[0])
  let t = Date.now(); m = monde({ verif: () => new Promise(() => {}) }); dit('GitHub muet : on continue en 6 s', await chercher(m.o) === 'rien' && Date.now() - t < 6500)
  t = Date.now(); m = monde({ charge: () => new Promise(() => {}) }); dit('téléchargement coupé : abandon en 20 s', await chercher(m.o) === 'rien' && Date.now() - t < 21000 && m.u.coupe && m.ev.at(-1) === 'lanceur-fin' && !m.u.installe)
  m = monde({ charge: async () => { throw new Error('sha512 checksum mismatch') } }); dit('empreinte fausse : pas installé', await chercher(m.o) === 'rien' && !m.u.installe && m.ev.at(-1) === 'lanceur-fin')
  m = monde({ occupe: async () => true }); dit('jeu ouvert : rien', await chercher(m.o) === 'rien' && !m.ev.length)
  let n = 0; m = monde({ occupe: async () => ++n > 2 }); dit('jeu lancé pendant le téléchargement : pas installé', await chercher(m.o) === 'rien' && !m.u.installe && m.ev.at(-1) === 'lanceur-fin')
  dit('raison dite : jeu ouvert', m.o.raison === 'occupe')
  m = monde({ v: '1.2.0' }); await chercher(m.o); dit('raison dite : à jour', m.o.raison === 'a-jour')
  m = monde({ verif: async () => { throw new Error('net') } }); m.o.force = true; await chercher(m.o); dit('raison dite : échec', m.o.raison === 'echec')
  { const p = root + '-b'; fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, 'maj-lanceur.json'), JSON.stringify({ version: '1.2.1', quand: Date.now() }))
    m = monde({ root: p }); m.o.force = true; m.ev.length = 0; chercher(m.o); await attendre(100); dit('demandée par le joueur : retentée le même jour', m.u.installe === 1) }
  dit('installation qui ne démarre pas : on continue', fini === true, 'après 15 s')
  console.log(faux ? faux + ' FAUX' : 'tout est bon'); process.exit(faux ? 1 : 0)
})()
