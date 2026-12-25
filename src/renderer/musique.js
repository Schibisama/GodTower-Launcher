// Musique du lanceur : une boucle parfaite sur tout le fichier (Web Audio : aucun trou au raccord).
// Pour la changer : remplacer sons/mus_lanceur.ogg par une autre boucle.
class Musique {
  constructor() { this.volume = 20; this.coupee = false; this.finie = false; this.vu = null }
  regler(volume, coupee) { this.volume = volume; this.coupee = coupee; this.accorder() }
  finir() { this.finie = true; this.accorder() }      // le jeu est la : elle s'eteint en 1 s
  reprendre() { this.finie = false; this.accorder() }
  get but() { return this.finie || this.coupee ? 0 : this.volume / 60 * 0.5 }
  async preparer() {
    const x = this.x = new AudioContext({ sampleRate: 44100 }) // celle du fichier : pas de conversion, raccord exact
    this.g = x.createGain(); this.g.gain.value = 0; this.g.connect(x.destination)
    const donnees = await (await fetch('sons/mus_lanceur.ogg')).arrayBuffer()
    // longueur exacte, écrite dans la dernière page du fichier Ogg : le décodeur du navigateur ajoute quelques millièmes de seconde à la fin
    const v = new DataView(donnees); let i = donnees.byteLength - 27
    while (i > 0 && v.getUint32(i) !== 0x4f676753) i--
    this.longueur = i > 0 ? Number(v.getBigInt64(i + 6, true)) / 44100 : 0
    this.tampon = await x.decodeAudioData(donnees)
  }
  async accorder() {
    const v = this.but
    if (v === this.vu) return
    this.vu = v
    if (!v && !this.g) return
    try { await (this.pret = this.pret || this.preparer()) } catch (e) { console.error('musique', e); return }
    const but = this.but, t = this.x.currentTime
    clearTimeout(this.arret)
    if (but && !this.q) { this.q = this.x.createBufferSource(); this.q.buffer = this.tampon; this.q.loop = true; this.q.loopEnd = this.longueur; this.q.connect(this.g); this.q.start() }
    this.g.gain.cancelScheduledValues(t)
    this.g.gain.setTargetAtTime(but, t, but ? 0.9 : 0.25)
    // coupee : on s'arrete vraiment apres le fondu, elle reprendra du debut
    if (!but) this.arret = setTimeout(() => { if (this.q) { this.q.stop(); this.q.disconnect(); this.q = null } }, 1500)
  }
}
