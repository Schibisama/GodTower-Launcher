const $ = (id) => document.getElementById(id)
const salle = new Salle($('toile')), musique = new Musique()
// e : pret | occupe | lance | anon | erreur | ouvert (le jeu tourne deja)
const S = { e: 'pret', user: null, serveur: null, totalGo: 0, max: 16, ram: 6, mus: 20, coupe: false, auto: true, err: null, menu: false, mods: false }

function afficher() {
  const anon = !S.user, e = S.e, libre = e === 'pret' || e === 'erreur'
  $('pret').hidden = !libre; $('occupe').hidden = libre
  $('connecte').hidden = anon; $('sortir').hidden = !libre
  if (S.user) $('nom').textContent = S.user.name
  $('erreur').hidden = !S.err || !libre
  if (S.err) { $('errT').textContent = S.err.titre; $('errP').textContent = S.err.phrase; $('errD').textContent = S.err.detail || ''; $('errD').hidden = !S.err.detail }
  $('grandT').textContent = anon ? 'Se connecter' : e === 'erreur' ? 'Réessayer' : 'Jouer'
  const s = S.serveur
  $('etat').hidden = anon || e === 'erreur'
  $('etat').className = !s ? 'attente' : s.enLigne ? '' : 'absent'
  $('petitT').textContent = anon ? 'Avec ton compte Microsoft' : e === 'erreur' ? S.err.petit
    : !s ? 'Recherche du serveur…' : !s.enLigne ? 'Serveur hors ligne' : 'Serveur en ligne' + (s.joueurs == null ? '' : ', ' + (s.joueurs === 0 ? 'personne' : s.joueurs + (s.joueurs > 1 ? ' joueurs' : ' joueur')))
  $('panneau').hidden = !S.menu; $('vueReglages').hidden = S.mods; $('vueMods').hidden = !S.mods
  $('titrePanneau').textContent = S.mods ? 'Mes mods' : 'Réglages'
  const r = S.ram
  $('ram').max = S.max; $('ram').value = r; $('ram').style.setProperty('--p', (r - 2) / Math.max(1, S.max - 2) * 100 + '%'); $('ramV').textContent = r
  $('ramT').style.color = r < 6 || r > 12 ? '#f0b27a' : '#b6bec8'
  $('ramT').textContent = r < 6 ? 'Trop peu : le jeu risque de saccader. Conseillé : 6 à 8 Go.' : r > 12 ? 'Plus que nécessaire. Conseillé : 6 à 8 Go.' : 'Conseillé : 6 à 8 Go. Ton ordinateur en a ' + S.totalGo + '.'
  $('mus').value = S.mus; $('mus').style.setProperty('--p', S.mus + '%'); $('musV').textContent = S.mus && !S.coupe ? S.mus + ' %' : 'Non'
  const t = S.coupe ? 'Remettre la musique' : 'Couper la musique'
  $('couper').title = t; $('couper').setAttribute('aria-label', t); $('couper').style.color = S.coupe ? '#7b8591' : '#c9ae6a'; $('barre').style.opacity = S.coupe ? 1 : 0
  $('auto').setAttribute('aria-checked', String(S.auto)); $('autoB').style.background = S.auto ? '#c9ae6a' : '#4b5663'; $('autoF').style.background = S.auto ? '#3a3320' : '#0c0f13'
  $('autoG').style.background = S.auto ? '#f0dca0' : '#7b8591'; $('autoG').style.transform = 'translateX(' + (S.auto ? 30 : 0) + 'px) rotate(45deg)'
  salle.arret = e === 'lance' || e === 'ouvert'
}
// etape en cours ; part : 0 a 1 quand elle est mesuree, sinon la barre respire
function etape(titre, compte, part) {
  $('etape').textContent = titre; $('compte').textContent = compte || ''
  $('avance').style.width = part == null ? '100%' : Math.max(0, Math.min(1, part)) * 100 + '%'
  $('avance').classList.toggle('sans', part == null)
}
let fermeAvis
function dire(t) { clearTimeout(fermeAvis); $('avis').firstElementChild.textContent = t; $('avis').style.opacity = 1; fermeAvis = setTimeout(() => { $('avis').style.opacity = 0 }, 2600) }
function erreur(err) { S.e = 'erreur'; S.err = err; musique.reprendre(); afficher() }
const mo = (n) => Math.round(Math.max(0, n) / 1048576)

// Vrai visage du joueur : 8 x 8 pixels du skin, plus la couche du chapeau
async function visage() {
  const g = $('visage').getContext('2d'); g.imageSmoothingEnabled = false
  const tete = [['#e0b596', 0, 0, 8, 8], ['#5a3b22', 0, 0, 8, 2], ['#5a3b22', 0, 2, 1, 3], ['#5a3b22', 7, 2, 1, 3], ['#fff', 1, 4, 1, 1], ['#fff', 6, 4, 1, 1], ['#3a5a8a', 2, 4, 1, 1], ['#3a5a8a', 5, 4, 1, 1], ['#b39178', 3, 5, 2, 1], ['#b39178', 2, 6, 4, 1]]
  for (const [c, ...r] of tete) { g.fillStyle = c; g.fillRect(...r) }
  const qui = S.user && S.user.uuid, url = qui && await window.api.skin().catch(() => null)
  if (!url || !S.user || S.user.uuid !== qui) return
  const i = new Image(); i.onload = () => { g.clearRect(0, 0, 8, 8); g.drawImage(i, 8, 8, 8, 8, 0, 0, 8, 8); g.drawImage(i, 40, 8, 8, 8, 0, 0, 8, 8) }; i.src = url
}
async function serveur() { if (document.hidden && S.serveur) return; const s = await window.api.serveur().catch(() => null); if (s) { S.serveur = s; afficher() } }

window.api.info().then((i) => {
  S.user = i.user; S.totalGo = Math.round(i.totalMb / 1024); S.max = Math.max(4, Math.min(16, Math.floor(i.totalMb / 1024) - 2))
  S.ram = Math.max(2, Math.min(S.max, Math.round(i.ramMb / 1024))); S.auto = i.autoJoin; S.mus = i.musique; S.coupe = i.coupee
  $('versionLanceur').textContent = 'Lanceur ' + i.version
  if (i.jeuOuvert) { S.e = 'ouvert'; etape('Le jeu est déjà ouvert', '', 1); musique.finir() } else if (i.plantage) { S.e = 'erreur'; S.err = i.plantage }
  musique.regler(S.mus, S.coupe); afficher(); visage(); serveur(); setInterval(serveur, 30000)
  window.api.maj().catch(() => {})
})

$('reduire').onclick = () => window.api.winControl('min')
$('quitter').onclick = () => window.api.winControl('close')
$('couper').onclick = () => { S.coupe = !S.coupe; window.api.setSettings({ coupee: S.coupe }); musique.regler(S.mus, S.coupe); afficher() }
$('mus').oninput = (v) => { S.mus = +v.target.value; S.coupe = false; window.api.setSettings({ musique: S.mus, coupee: false }); musique.regler(S.mus, false); afficher() }
$('ram').oninput = (v) => { S.ram = +v.target.value; window.api.setSettings({ ramMb: S.ram * 1024 }); afficher() }
$('auto').onclick = () => { S.auto = !S.auto; window.api.setSettings({ autoJoin: S.auto }); afficher() }
$('reglages').onclick = () => { S.menu = !S.menu; S.mods = false; afficher() }
$('fermer').onclick = () => { S.menu = false; afficher() }
$('dossier').onclick = () => window.api.openFolder()
$('sortir').onclick = async () => { await window.api.logout(); S.user = null; S.e = 'pret'; S.err = null; afficher() }
addEventListener('keydown', (k) => { if (k.key === 'Escape' && S.menu) { if (S.mods) S.mods = false; else S.menu = false; afficher() } })
let occupe = false
$('jouer').onclick = async () => {
  if (occupe) return
  occupe = true
  try {
    if (!S.user) {
      S.err = null; afficher()
      try { S.user = await window.api.login(); if (S.user) { S.e = 'pret'; visage() } } catch (e) {
        const m = String(e.message || e).replace(/^Error invoking remote method '\w+': (Error: )?/, '')
        S.err = { titre: 'Connexion impossible', phrase: /annulée/.test(m) ? 'La fenêtre de connexion a été fermée.' : 'Le compte n’a pas pu être vérifié.', detail: /annulée/.test(m) ? '' : m, petit: '' }
      }
      afficher(); return
    }
    S.e = 'occupe'; S.err = null; etape('Préparation', '', null); afficher()
    await window.api.play()
  } finally { occupe = false }
}

const ETAPES = { auth: ['Connexion'], manifest: ['Mise à jour'], java: ['Installation de Java'], seed: ['Installation du jeu'], minecraft: ['Installation du jeu'], libs: ['Installation du jeu'], neoforge: ['Installation du jeu', 'quelques minutes'], verify: ['Vérification du jeu'], mirror: ['Installation du jeu', 'autre serveur'], launch: ['Lancement du jeu'] }
window.api.onEvent((d) => {
  if (d.phase === 'error') return erreur(d.erreur)
  if (d.phase === 'ferme') { S.e = 'pret'; S.err = null; musique.reprendre(); return afficher() }     // le jeu s'est ferme normalement
  if (d.phase === 'ouvert') { S.e = 'ouvert'; etape('Le jeu est déjà ouvert', '', 1); musique.finir(); return afficher() }
  if (d.phase === 'lanceur') { S.e = 'occupe'; S.menu = false; etape('Mise à jour du lanceur…', Math.floor(d.part * 100) + ' %', d.part); return afficher() }
  if (d.phase === 'lanceur-fin') { if (occupe) etape('Préparation', '', null); else S.e = 'pret'; return afficher() }   // rien d'installé : on continue
  if (d.phase === 'running') { S.e = 'lance'; etape('Le jeu est lancé', 'Bon jeu !', 1); musique.finir(); return afficher() }
  if (d.phase === 'retry') { $('compte').textContent = 'connexion lente'; return }
  if (d.phase === 'files') { if (d.total) etape('Mise à jour', mo(d.done) + ' sur ' + mo(d.total) + ' Mo', d.done / d.total); return }
  if (ETAPES[d.phase]) etape(...ETAPES[d.phase].concat(['']).slice(0, 2), null)
})

function mods(l) {
  $('modsN').textContent = l.length; const u = $('liste'); u.textContent = ''
  if (!l.length) { const v = document.createElement('span'); v.textContent = 'Aucun mod ajouté.'; v.style.cssText = 'font-size:16px;color:#9aa3ad'; u.append(v) }
  for (const n of l) {
    const li = document.createElement('div'); li.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:36px;padding:0 6px 0 12px;background:#0f1319;border:1px solid #39424d'
    const s = document.createElement('span'); s.textContent = n; s.title = n; s.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px'
    const b = document.createElement('button'); b.className = 'ca'; b.textContent = 'Retirer'; b.setAttribute('aria-label', 'Retirer ' + n); b.style.cssText = 'padding:6px;border:0;background:none;color:#f0b27a;font-size:16px;font-weight:600'
    b.onclick = async () => mods(await window.api.modsRemove(n)); li.append(s, b); u.append(li)
  }
}
window.api.modsList().then(mods)
$('mods').onclick = () => { S.mods = true; afficher() }
$('modsRetour').onclick = () => { S.mods = false; afficher() }
$('modsAjouter').onclick = async () => mods(await window.api.modsAdd())
$('modsDossier').onclick = () => window.api.modsFolder()
