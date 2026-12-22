'use strict'
// Synchronise le dossier de jeu avec le manifest publié sur GitHub.
// manifest.json: { version, minecraft, neoforge, files:[{path,sha1,size,url?}], ordinateur:[...] }
// Les fichiers sous "managed" (mods/, kubejs/, config/...) sont gérés : tout ce qui n'est pas dans le
// manifest est supprimé, sauf les dossiers "keep" (saves, screenshots, options.txt, etc.).
const path = require('path')
const fsp = require('fs/promises')
const { sha1File, exists, downloadTo, fetchJson, pool, walk } = require('./util')

function safeJoin(root, rel) {
  const p = path.resolve(root, rel)
  if (!p.startsWith(path.resolve(root) + path.sep)) throw new Error('Chemin invalide dans le manifest: ' + rel)
  return p
}

// Hôtes depuis lesquels le launcher accepte de télécharger un fichier du manifest (en https seulement).
const HOTES = new Set(['raw.githubusercontent.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com',
  'cdn.modrinth.com', 'api.modrinth.com', 'maven.neoforged.net', 'maven.minecraftforge.net'])
function safeUrl(url) {
  let u
  try { u = new URL(url) } catch { throw new Error('URL invalide dans le manifest: ' + url) }
  if (u.protocol !== 'https:' || !HOTES.has(u.hostname)) throw new Error('Hôte refusé dans le manifest: ' + u.hostname)
  return u.href
}
// Un dossier géré doit être un sous-dossier simple du dossier de jeu (jamais "..", "/" ni les sauvegardes).
function safeManaged(gameDir, dir) {
  if (typeof dir !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(dir) || dir === '.' || dir === '..' || dir === 'saves') throw new Error('Dossier géré invalide dans le manifest: ' + dir)
  return safeJoin(gameDir, dir)
}

async function syncFiles(manifestUrl, gameDir, onProgress) {
  const manifest = await fetchJson(manifestUrl)
  const base = manifestUrl.replace(/manifest\.json(\?.*)?$/, '')
  const managed = manifest.managed || ['mods', 'kubejs', 'shaderpacks', 'resourcepacks']
  // « ordinateur » : fichiers réservés à ce lanceur (Iris, Sodium) ; l'application Android lit le même manifest et ignore cette liste.
  const files = [...(manifest.files || []), ...(Array.isArray(manifest.ordinateur) ? manifest.ordinateur : [])]
  const wanted = new Map(files.map((f) => [path.resolve(gameDir, f.path), f]))

  // 1) Supprimer ce qui est géré mais plus listé.
  let removed = 0
  for (const dir of managed) {
    for (const f of await walk(safeManaged(gameDir, dir))) {
      if (!wanted.has(path.resolve(f)) && !f.endsWith('.part')) {
        await fsp.rm(f, { force: true }); removed++
      }
    }
  }

  // 2) Déterminer ce qu'il faut télécharger.
  const todo = []
  for (const f of files) {
    const dest = safeJoin(gameDir, f.path)
    if (!/^[0-9a-f]{40}$/.test(String(f.sha1 || ''))) throw new Error('Empreinte manquante dans le manifest pour ' + f.path)
    // Fichiers "config" marqués once: ne pas écraser si déjà présents (réglages joueur).
    if (f.once && (await exists(dest))) continue
    if ((await exists(dest)) && (await sha1File(dest)) === f.sha1) continue
    todo.push({ f, dest })
  }
  const total = todo.reduce((a, t) => a + (t.f.size || 0), 0)
  let done = 0
  onProgress && onProgress({ phase: 'files', done: 0, total, count: todo.length, removed })
  await pool(todo, 3, async ({ f, dest }) => {
    const url = safeUrl(f.url || base + f.path.split('/').map(encodeURIComponent).join('/'))
    await downloadTo(url, dest, {
      sha1: f.sha1,
      onBytes: (n) => { done += n; onProgress && onProgress({ phase: 'files', done, total, count: todo.length, removed, file: f.path }) },
    })
  })
  return { manifest, downloaded: todo.length, removed }
}

module.exports = { syncFiles, safeUrl }
