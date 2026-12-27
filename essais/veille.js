// Essai de la veille du lanceur, avec Electron et un faux jeu : npx electron --no-sandbox essais/veille.js
// Le faux jeu est un programme nommé « java » qui écrit « pret », vit 9 s, écrit « fin ». Attendu : la fenêtre se ferme, le lanceur reste,
// la fenêtre revient à la fermeture du jeu ; une deuxième ouverture pendant la partie montre « Le jeu est déjà ouvert ».
const { app, BrowserWindow } = require('electron'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process')
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'veille-')); app.setPath('appData', T)
const config = require('../config.json'), root = path.join(T, config.launcherName); fs.mkdirSync(root, { recursive: true })
fs.writeFileSync(path.join(root, 'launcher.json'), JSON.stringify({ session: { name: 'Essai', uuid: '0'.repeat(32) } }))
const java = path.join(T, 'java'); fs.writeFileSync(java, '#!/bin/sh\nsleep 1; printf pret > "$1"; sleep 9; printf fin > "$1"\n'); fs.chmodSync(java, 0o755)
require('../src/auth').refresh = async (s) => s
require('../src/sync').syncFiles = async () => ({ manifest: { minecraft: '1.21.1', neoforge: '21.1.268', server: '' } })
const game = require('../src/game'); game.ensureGame = async () => ({ mcDir: path.join(root, 'jeu') }); game.javaUrlFor = () => ''
game.start = async ({ signal, sortie, onExit }) => { const p = spawn(java, [signal], { detached: true, stdio: ['ignore', sortie, sortie] }); p.on('exit', (c) => onExit(c)); p.unref(); return p }
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms)), fen = () => BrowserWindow.getAllWindows().length
let faux = 0; const dit = (n, bon, plus = '') => { console.log((bon ? '  ok   ' : '  FAUX ') + n, plus); if (!bon) faux++ }
const page = (js) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(js)
require('../src/main.js')
;(async () => {
  await app.whenReady(); await attendre(2500)
  dit('fenêtre ouverte', fen() === 1)
  const fini = page('window.api.play()'); await attendre(1500)
  dit('pendant le lancement la fenêtre reste', fen() === 1)
  dit('jeu lancé', await fini === true); await attendre(2600)
  dit('fenêtre fermée, lanceur vivant', fen() === 0)
  app.emit('second-instance'); await attendre(2000)
  dit('deuxième ouverture : la fenêtre revient', fen() === 1, await page('document.body.innerText.includes("déjà ouvert")') ? '(« Le jeu est déjà ouvert »)' : '(sans le message)')
  BrowserWindow.getAllWindows()[0].destroy(); await attendre(500)
  dit('fenêtre refermée pendant la partie : le lanceur attend toujours', fen() === 0)
  await attendre(8000)
  dit('jeu fermé : la fenêtre du lanceur revient', fen() === 1)
  dit('prêt à rejouer, sans erreur', await page('document.body.innerText.includes("déjà ouvert")') === false && !/ERREUR|Plantage/.test(fs.readFileSync(path.join(root, 'launcher.log'), 'utf8')))
  console.log(fs.readFileSync(path.join(root, 'launcher.log'), 'utf8').trim().split('\n').slice(-4).join('\n')); console.log('ratés', faux)
  let quitte = false; app.on('quit', () => { quitte = true }); BrowserWindow.getAllWindows()[0].close(); await attendre(1500)
  console.log(quitte ? '' : '  FAUX  fenêtre fermée par le joueur : le lanceur devait se fermer'); fs.rmSync(T, { recursive: true, force: true }); app.exit(faux || !quitte ? 1 : 0)
})()
