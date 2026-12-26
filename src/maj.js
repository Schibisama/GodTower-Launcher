'use strict'
// Le lanceur se met à jour lui-même : à l'ouverture, puis toutes les 20 min tant qu'il reste ouvert, et quand on le demande dans les réglages. Règles :
//  - dépôt fixé ici, https, empreinte SHA-512 vérifiée avant d'installer, jamais de version plus ancienne ;
//  - jamais bloquant : sans réponse en 6 s, ou téléchargement arrêté 20 s, le lanceur continue comme si de rien n'était ;
//  - pas de boucle : une version qui ne s'est pas installée n'est retentée que le lendemain ;
//  - jamais pendant qu'une partie se lance ou tourne.
// Windows : installation silencieuse au même endroit, puis réouverture. Mac : l'application n'est pas signée, macOS refuse
// qu'elle se remplace seule ; le nouveau fichier est téléchargé et ouvert, avec une phrase claire.
const fs = require('fs')
const path = require('path')
const { downloadTo, hashFile } = require('./util')

const DEPOT = { provider: 'github', owner: 'Schibisama', repo: 'GodTower-Launcher' }
const RECHERCHE = 6000, SILENCE = 20000, UN_JOUR = 24 * 3600 * 1000
const muets = new WeakSet()
const VERSION = /^\d+\.\d+\.\d+$/

// a > b, versions « 1.2.3 »
function plusRecente(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}
function delai(p, ms, quoi) {
  let t
  return Promise.race([p, new Promise((_, non) => { t = setTimeout(() => non(new Error(quoi)), ms) })]).finally(() => clearTimeout(t))
}
function lire(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')) || {} } catch { return {} } }

/**
 * Cherche puis installe une version plus récente. Rend « rien » (le lanceur continue) ou « ferme » (il se ferme pour s'installer).
 * o : { updater, jeton, version, plateforme, arm, root, telechargements, emit, log,  occupe(), prevenir(version, fichier), force }
 * force : demandé par le joueur (attente plus longue, une version déjà essayée est retentée). Écrit o.raison : « a-jour », « occupe », « essayee », « echec » ou « mac ».
 */
async function chercher(o) {
  const note = path.join(o.root, 'maj-lanceur.json')
  let montre = false
  try {
    const vu = lire(note)
    if (vu.version && !(VERSION.test(vu.version) && plusRecente(vu.version, o.version))) {
      o.log('lanceur à jour : ' + o.version); fs.rmSync(note, { force: true })
    }
    if (await o.occupe()) { o.raison = 'occupe'; return 'rien' }
    const u = o.updater
    u.autoDownload = false; u.autoInstallOnAppQuit = false; u.allowDowngrade = false; u.allowPrerelease = false; u.disableWebInstaller = true
    u.logger = { info: () => {}, debug: () => {}, warn: (m) => o.log('mise à jour du lanceur : ' + m), error: () => {} }
    if (!muets.has(u)) { muets.add(u); u.on('error', () => {}) }                                     // chaque erreur revient aussi par les promesses
    u.setFeedURL(DEPOT)
    const r = await delai(u.checkForUpdates(), o.force ? 15000 : RECHERCHE, 'pas de réponse')
    const info = r && r.updateInfo, v = info && String(info.version)
    if (!v || !VERSION.test(v) || !plusRecente(v, o.version)) { o.raison = 'a-jour'; return 'rien' }
    if (!o.force && vu.version === v && Date.now() - vu.quand < UN_JOUR) { o.log('version ' + v + ' déjà essayée aujourd\'hui : pas de nouvel essai'); o.raison = 'essayee'; return 'rien' }
    if (await o.occupe()) { o.raison = 'occupe'; return 'rien' }
    o.log('lanceur ' + o.version + ' : version ' + v + ' trouvée')
    montre = true
    o.emit({ phase: 'lanceur', part: 0 })
    const noter = () => { fs.mkdirSync(o.root, { recursive: true }); fs.writeFileSync(note, JSON.stringify({ version: v, quand: Date.now() })) }
    if (o.plateforme === 'darwin') {
      const nom = 'Nemrath-' + (o.arm ? 'arm64' : 'x64') + '.dmg'
      const f = (info.files || []).find((x) => x.url === nom)
      if (!f || !f.sha512) throw new Error('fichier Mac absent de la version ' + v)
      const dest = path.join(o.telechargements, 'Nemrath-' + v + '.dmg')
      const bon = fs.existsSync(dest) && await hashFile(dest, 'sha512', 'base64') === f.sha512
      if (!bon) {
        let fait = 0
        await downloadTo('https://github.com/' + DEPOT.owner + '/' + DEPOT.repo + '/releases/download/v' + v + '/' + nom, dest,
          { sha512: f.sha512, tries: 2, silence: SILENCE, onBytes: (n) => { fait += n; if (f.size) o.emit({ phase: 'lanceur', part: Math.max(0, fait / f.size) }) } })
      }
      noter()
      if (await o.prevenir(v, dest)) return 'ferme'
      o.emit({ phase: 'lanceur-fin' }); o.raison = 'mac'; return 'rien'
    }
    // téléchargement surveillé : 20 s sans un octet = abandon
    let chien, casser
    const muet = new Promise((_, non) => { casser = non })
    muet.catch(() => {})
    const veille = () => { clearTimeout(chien); chien = setTimeout(() => { try { o.jeton.cancel() } catch {} casser(new Error('téléchargement arrêté')) }, SILENCE) }
    const suivre = (p) => { veille(); o.emit({ phase: 'lanceur', part: p.percent / 100 }) }
    u.on('download-progress', suivre); veille()
    try { const t = u.downloadUpdate(o.jeton); t.catch(() => {}); await Promise.race([t, muet]) } finally { clearTimeout(chien); u.removeListener('download-progress', suivre) }
    if (await o.occupe()) { o.emit({ phase: 'lanceur-fin' }); o.raison = 'occupe'; return 'rien' }
    o.emit({ phase: 'lanceur', part: 1 })
    noter()
    o.log('installation de la version ' + v)
    u.quitAndInstall(true, true)                                // sans question, puis réouverture
    // l'installation n'a pas démarré : le lanceur reste utilisable
    await new Promise((ok) => setTimeout(ok, 15000))
    throw new Error('l\'installation n\'a pas démarré')
  } catch (e) {
    o.log('mise à jour du lanceur impossible (' + String(e && e.message || e).split('\n')[0].slice(0, 300) + ') : on continue')
    if (montre) o.emit({ phase: 'lanceur-fin' })
    o.raison = 'echec'; return 'rien'
  }
}
module.exports = { chercher, plusRecente, DEPOT }
