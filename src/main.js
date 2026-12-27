'use strict'
const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const config = require('../config.json')
const auth = require('./auth')
const { syncFiles } = require('./sync')
const game = require('./game')
const jeu = require('./jeu')
const { etatServeur } = require('./etat')
const { fetchJson } = require('./util')
const maj = require('./maj')

const root = path.join(app.getPath('appData'), config.launcherName)
const storeFile = path.join(root, 'launcher.json')
let win = null
let busy = false

// Le fichier launcher.json contient le jeton de rafraîchissement Microsoft : il est chiffré par le trousseau du système
// (safeStorage) quand c'est possible. Un ancien fichier en clair est encore lu, puis réécrit chiffré.
const CHIFFRE = 'chiffre:'
function chiffrable() { try { return app.isReady() && safeStorage.isEncryptionAvailable() } catch { return false } }
function load() {
  try {
    const brut = fs.readFileSync(storeFile, 'utf8')
    let d
    if (brut.startsWith(CHIFFRE)) d = JSON.parse(safeStorage.decryptString(Buffer.from(brut.slice(CHIFFRE.length), 'base64')))
    else d = JSON.parse(brut)
    if (!d.session && sessionMemoire) d.session = sessionMemoire
    return d
  } catch { return sessionMemoire ? { session: sessionMemoire } : {} }
}
// Sans chiffrement disponible (Linux sans trousseau) : la session (jetons Microsoft) reste en mémoire, jamais écrite en clair
let sessionMemoire = null
function save(d) {
  fs.mkdirSync(root, { recursive: true })
  if (!chiffrable()) { sessionMemoire = d.session || null; d = { ...d }; delete d.session }
  const texte = JSON.stringify(d, null, 1)
  const contenu = chiffrable() ? CHIFFRE + safeStorage.encryptString(texte).toString('base64') : texte
  fs.writeFileSync(storeFile, contenu, { mode: 0o600 })
}
function describe(e, depth = 0) {
  if (!e || depth > 3) return ''
  const parts = []
  if (e.message) parts.push(e.message)
  if (e.code) parts.push('[' + e.code + ']')
  if (e.url) parts.push(String(e.url))
  if (e.source) parts.push(String(e.source))
  if (Array.isArray(e.errors)) for (const x of e.errors.slice(0, 3)) parts.push(describe(x, depth + 1))
  if (e.error) parts.push(describe(e.error, depth + 1))
  if (e.cause) parts.push(describe(e.cause, depth + 1))
  return parts.filter(Boolean).join(' | ')
}
function logLine(t) {
  try { fs.mkdirSync(root, { recursive: true }); fs.appendFileSync(path.join(root, 'launcher.log'), '[' + new Date().toISOString() + '] ' + t + '\n') } catch {}
}
function emit(d) {
  if (d && d.text && d.phase !== 'log') logLine(d.phase + ': ' + d.text)
  if (win && !win.isDestroyed()) win.webContents.send('evt', d) }

function createWindow() {
  win = new BrowserWindow({
    width: 980, height: 600, resizable: false, frame: false, backgroundColor: '#07090b',
    icon: path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'logo.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' },
  })
  win.setMenu(null)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.on('closed', () => { win = null })
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'))
}

function microsoftLogin() {
  return new Promise((resolve, reject) => {
    const part = 'login-' + Date.now() // session temporaire, rien n'est gardé dans le navigateur
    const w = new BrowserWindow({
      width: 520, height: 680, parent: win, modal: true, autoHideMenuBar: true, title: 'Connexion Microsoft',
      webPreferences: { partition: part, contextIsolation: true },
    })
    let finished = false
    const check = (url) => {
      if (finished || !url.startsWith(auth.REDIRECT)) return false
      finished = true
      const u = new URL(url)
      const code = u.searchParams.get('code')
      w.destroy()
      code ? resolve(code) : reject(new Error(u.searchParams.get('error_description') || 'Connexion annulée'))
      return true
    }
    w.webContents.on('will-redirect', (e, url) => { if (check(url)) e.preventDefault() })
    w.webContents.on('will-navigate', (e, url) => { if (check(url)) e.preventDefault() })
    w.on('closed', () => { if (!finished) { finished = true; reject(new Error('Connexion annulée')) } })
    w.loadURL(auth.authorizeUrl())
  })
}

ipcMain.handle('info', async () => {
  const s = load()
  const jeuOuvert = busy ? false : await jeu.ouvert(root)
  if (jeuOuvert) attendreFin()
  const r = jeuOuvert || busy ? null : jeu.plantage(root, mcDirOf())
  if (r) logLine('Plantage de la partie précédente : ' + r)
  return {
    jeuOuvert, plantage: r && erreurPlantage(r),
    musique: Number.isInteger(s.musique) ? s.musique : 20, coupee: s.coupee === true,
    name: config.launcherName,
    user: s.session ? { name: s.session.name, uuid: s.session.uuid } : null,
    ramMb: s.ramMb || config.defaultRamMb,
    totalMb: Math.floor(os.totalmem() / 1048576),
    autoJoin: s.autoJoin !== false,
    version: app.getVersion(),
  }
})

// Mise à jour du lanceur : une recherche à l'ouverture, puis toutes les 20 min (neuf), et par le bouton des réglages (neuf + force)
let recherche = null, cherche = false, raisonMaj = 'a-jour'
function majLanceur(neuf = false, force = false) {
  if (recherche && (cherche || !neuf)) return recherche
  if (!app.isPackaged || !['win32', 'darwin'].includes(process.platform)) return (recherche = Promise.resolve('rien'))
  const { autoUpdater, CancellationToken } = require('electron-updater')
  const o = {
    force,
    updater: autoUpdater, jeton: new CancellationToken(), version: app.getVersion(), plateforme: process.platform,
    arm: process.arch === 'arm64' || app.runningUnderARM64Translation === true, root, telechargements: app.getPath('downloads'),
    emit, log: logLine, occupe: async () => busy || jeu.ouvert(root),
    prevenir: async (v, f) => {
      const x = await shell.openPath(f)
      if (x) throw new Error(x)
      if (!win) return false
      const r = await dialog.showMessageBox(win, { type: 'info', noLink: true, buttons: ['Fermer le lanceur', 'Plus tard'], defaultId: 0, cancelId: 1,
        message: 'Une nouvelle version du lanceur est prête', detail: 'Ferme le lanceur. Dans la fenêtre qui vient de s’ouvrir, fais glisser Nemrath sur Applications et choisis « Remplacer ». Puis rouvre Nemrath.' })
      if (r.response !== 0) return false
      app.quit(); return true
    },
  }
  cherche = true
  return (recherche = maj.chercher(o).then((r) => { raisonMaj = o.raison || 'a-jour'; return r }).finally(() => { cherche = false }))
}
ipcMain.handle('maj', () => majLanceur())
ipcMain.handle('maj-chercher', async () => await majLanceur(true, true) === 'ferme' ? 'ferme' : raisonMaj)
setInterval(() => { if (win && !busy && BrowserWindow.getAllWindows().length === 1) majLanceur(true).catch(() => {}) }, 20 * 60 * 1000)

ipcMain.handle('login', async () => {
  if (await majLanceur() === 'ferme') return null
  const code = await microsoftLogin()
  const sess = await auth.loginWithCode(code)
  const s = load(); s.session = sess; save(s)
  return { name: sess.name, uuid: sess.uuid }
})

ipcMain.handle('logout', () => { const s = load(); delete s.session; save(s); return true })
ipcMain.handle('settings', (_e, v) => {           // seuls les réglages connus, vérifiés (la page ne peut rien écrire d'autre, ni la session)
  if (!v || typeof v !== 'object') return false
  const s = load()
  if ('ramMb' in v) { const r = Math.round(Number(v.ramMb)); if (Number.isFinite(r)) s.ramMb = Math.min(32768, Math.max(1024, r)) }
  if ('musique' in v) { const m = Math.round(Number(v.musique)); if (Number.isFinite(m)) s.musique = Math.min(100, Math.max(0, m)) }
  if ('coupee' in v) s.coupee = v.coupee === true
  if ('autoJoin' in v) s.autoJoin = v.autoJoin === true
  save(s); return true
})
const userModsDir = path.join(root, 'mods-perso')
function listUserMods() {
  try { return fs.readdirSync(userModsDir).filter((f) => f.toLowerCase().endsWith('.jar')).sort() } catch { return [] }
}
function copyUserMods(mcDir) {
  const dest = path.join(mcDir, 'mods')
  fs.mkdirSync(dest, { recursive: true })
  let n = 0
  for (const f of listUserMods()) {
    const target = path.join(dest, f)
    if (fs.existsSync(target)) continue // même nom qu'un mod du serveur : celui du serveur gagne
    fs.copyFileSync(path.join(userModsDir, f), target); n++
  }
  return n
}
function mcDirOf() { return path.join(root, 'minecraft') }
ipcMain.handle('open-folder', () => shell.openPath(path.join(root, 'minecraft')))
ipcMain.on('win', (_e, a) => { if (!win) return; a === 'min' ? win.minimize() : a === 'close' ? win.close() : 0 })

// Serveur : adresse du manifeste, demandée une fois par ouverture ; sinon la dernière connue
const ADRESSE = /^[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/
let adresse = null
ipcMain.handle('serveur', async () => {
  if (!adresse) {
    try { const m = await fetchJson(config.manifestUrl); if (ADRESSE.test(String(m.server || ''))) { adresse = String(m.server); const s = load(); if (s.serveur !== adresse) { s.serveur = adresse; save(s) } } } catch {}
  }
  const a = adresse || load().serveur || config.serverAddress
  return ADRESSE.test(String(a || '')) ? etatServeur(String(a)) : { enLigne: false }
})

// Skin du joueur connecté, lu chez Mojang : adresse, taille et en-tête vérifiés avant d'aller à la page
ipcMain.handle('skin', async () => {
  const s = load().session
  if (!s || !/^[0-9a-f]{32}$/i.test(String(s.uuid).replace(/-/g, ''))) return null
  try {
    const o = { signal: AbortSignal.timeout(8000) }
    const p = await (await fetch('https://sessionserver.mojang.com/session/minecraft/profile/' + s.uuid.replace(/-/g, ''), o)).json()
    const t = JSON.parse(Buffer.from(p.properties.find((x) => x.name === 'textures').value, 'base64').toString('utf8'))
    const u = new URL(t.textures.SKIN.url)
    if (u.hostname !== 'textures.minecraft.net') return null
    u.protocol = 'https:'
    const b = Buffer.from(await (await fetch(u, { ...o, redirect: 'error' })).arrayBuffer())
    if (b.length < 33 || b.length > 100000 || b.toString('latin1', 1, 4) !== 'PNG' || b.readUInt32BE(16) !== 64 || ![32, 64].includes(b.readUInt32BE(20))) return null
    return 'data:image/png;base64,' + b.toString('base64')
  } catch { return null }
})

const journal = () => path.join(root, 'launcher.log')
const erreurPlantage = (r) => ({ titre: 'Le jeu s’est arrêté', phrase: 'Il s’est fermé à cause d’une erreur.', petit: 'Le jeu s’est arrêté', detail: 'Rapport : ' + r })
// Le jeu tournait déjà quand le lanceur s'est ouvert : on attend sa fin, sans toucher à ses fichiers
let guet = null
function attendreFin() {
  if (guet) return
  guet = setInterval(async () => {
    if (await jeu.ouvert(root)) return
    clearInterval(guet); guet = null
    const r = jeu.plantage(root, mcDirOf())
    if (r) emit({ phase: 'error', erreur: erreurPlantage(r) }); else emit({ phase: 'ferme' })
  }, 3000)
}

// Pendant la partie le lanceur n'a plus de fenêtre : il attend, et se rouvre quand le jeu est fermé (Schibi 27/12).
// Le jeu ne dépend toujours pas de lui : s'il est arrêté de force, la partie continue.
let veille = null
function veiller() {
  if (veille) return
  busy = false
  let n = 0
  veille = setInterval(async () => {
    try {
      // toutes les 2 s : le processus existe-t-il encore ? ; toutes les 30 s, vérification complète (un numéro peut resservir à un autre programme)
      if (++n % 15 ? jeu.vivant(root) : await jeu.ouvert(root)) return
      clearInterval(veille); veille = null
      logLine('Le jeu est fermé : le lanceur se rouvre')
      if (process.platform === 'darwin' && app.dock) app.dock.show().catch(() => {})
      if (!win) createWindow(); else { win.show(); win.focus() }
    } catch (e) { logLine('veille : ' + e) }
  }, 2000)
  if (win && !win.isDestroyed()) win.destroy()
  if (process.platform === 'darwin' && app.dock) app.dock.hide()
}

ipcMain.handle('play', async () => {
  if (await majLanceur() === 'ferme') return false // le joueur a été plus rapide que la recherche : on finit d'abord
  if (busy) return false
  busy = true
  let etape = 'maj'
  try {
    if (await jeu.ouvert(root)) { busy = false; emit({ phase: 'ouvert' }); attendreFin(); return false }
    let s = load()
    if (!s.session) throw new Error('Connecte-toi d\'abord.')
    emit({ phase: 'auth', text: 'Connexion au compte…' })
    s.session = await auth.refresh(s.session); save({ ...load(), session: s.session })

    emit({ phase: 'manifest', text: 'Recherche de mises à jour…' })
    const mcDir = mcDirOf()
    let annonce = false
    const r = await syncFiles(config.manifestUrl, mcDir, (p) => { emit(annonce ? p : { ...p, text: 'Mise à jour des fichiers…' }); annonce = true })
    const m = r.manifest
    // le manifeste vient du réseau : versions et adresse vérifiées avant de servir dans des chemins, des URL et la ligne de commande
    if (!/^\d+\.\d+(\.\d+)?$/.test(String(m.minecraft)) || !/^\d+(\.\d+){1,3}(-beta)?$/.test(String(m.neoforge))) throw new Error('Manifeste invalide (versions)')
    if (m.server != null && m.server !== '' && !ADRESSE.test(String(m.server))) throw new Error('Manifeste invalide (serveur)')
    // Anti-triche (Schibi 27/12) : le jeu ne part qu'avec les fichiers du manifeste ; les mods de « mods-perso » ne sont plus copiés (ils restent dans leur dossier).
    if (listUserMods().length) logLine('mods perso laissés de côté : ' + listUserMods().length)
    const g = await game.ensureGame({
      root, mcVersion: m.minecraft, neoVersion: m.neoforge, javaUrl: game.javaUrlFor(config), emit,
    })
    // l'installation du jeu a pu durer : les fichiers sont revérifiés juste avant le lancement (rien d'ajouté ni de modifié entre-temps)
    emit({ phase: 'manifest', text: 'Vérification des fichiers…' })
    await syncFiles(config.manifestUrl, mcDir, () => {})
    etape = 'jeu'
    emit({ phase: 'launch', text: 'Lancement du jeu…' })
    s = load() // la mise à jour a pu durer : réglages du moment
    const server = s.autoJoin === false ? '' : (m.server || config.serverAddress)
    // l'accueil du jeu lit l'adresse ici : à jour même sans « rejoindre directement » (le serveur a changé d'adresse le 24/12)
    if (m.server) try { fs.mkdirSync(path.join(mcDir, 'config'), { recursive: true }); fs.writeFileSync(path.join(mcDir, 'config', 'bestiaire_serveur.json'), JSON.stringify({ adresse: String(m.server) })) } catch {}
    // l'icône du Dock doit être un vrai fichier (les fichiers du lanceur sont dans une archive)
    const icone = path.join(root, 'icone.png')
    try { fs.writeFileSync(icone, fs.readFileSync(path.join(__dirname, '..', 'build', 'logo.png'))) } catch {}
    const { signal, sortie } = jeu.preparer(root)
    const debut = Date.now()
    let fini = null
    const proc = await game.start({
      ...g, session: s.session, ramMb: s.ramMb || config.defaultRamMb, server, signal, sortie, icone, onExit: (code) => { fini = { code } },
    })
    fs.closeSync(sortie)
    jeu.noter(root, proc.pid, debut); jeu.remettre()
    // le lanceur reste là tant que la fenêtre du jeu n'est pas affichée
    while (!fini && !jeu.pret(root)) await new Promise((ok) => setTimeout(ok, 250))
    if (fini) {
      jeu.oublier(root); busy = false
      const rap = jeu.rapport(mcDir, debut)
      logLine('Le jeu s\'est fermé avant son premier écran (code ' + fini.code + ')' + (rap ? ' : ' + rap : ''))
      if (fini.code || rap) emit({ phase: 'error', erreur: { titre: 'Le jeu ne s’est pas lancé', phrase: 'Il s’est fermé avant de s’afficher.', petit: 'Le jeu s’est fermé', detail: 'Le jeu s\'est fermé (code ' + fini.code + ').  (détails : ' + (rap || path.join(root, 'jeu-sortie.log')) + ')' } })
      else emit({ phase: 'ferme' })
      return false
    }
    emit({ phase: 'running', text: 'Le jeu est lancé. Bon jeu !' })
    setTimeout(veiller, 1600) // le temps que la musique s'éteigne ; le jeu continue sans la fenêtre du lanceur, qui revient à sa fermeture
    return true
  } catch (e) {
    busy = false
    const msg = describe(e) || String(e)
    logLine('ERREUR: ' + msg + '\n' + (e && e.stack || ''))
    emit({ phase: 'error', erreur: {
      ...(etape === 'jeu' ? { titre: 'Le jeu ne s’est pas lancé', phrase: 'Relance, ou redémarre ton ordinateur.', petit: 'Le jeu ne s’est pas lancé' }
        : { titre: 'Mise à jour impossible', phrase: 'Vérifie ta connexion internet, puis relance.', petit: 'Le jeu n’est pas à jour' }),
      detail: msg.slice(0, 400) + '  (détails : ' + journal() + ')' } })
    return false
  }
})

// Une seule fenêtre de lanceur à la fois : la deuxième ouverture montre la première
if (process.platform === 'win32') app.setAppUserModelId('fr.godtower.launcher')
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus() } else if (app.isReady()) createWindow() }) // en veille : la fenêtre revient (« Le jeu est déjà ouvert »)
  app.whenReady().then(createWindow)
}
app.on('window-all-closed', () => { if (!veille) app.quit() })
app.on('activate', () => { if (!win && app.isReady()) createWindow() }) // Mac : clic sur l'icône pendant la veille
