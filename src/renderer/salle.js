// Fond du lanceur (code de la maquette) : salle + deux calques de lumiere, poussiere, brume et flammes, 30 images par seconde.
// Pour changer le decor : remplacer images/salle.webp, gauche.webp et droite.webp.
class Salle {
  // flammes : x, y du pied, taille d'un bloc a cette distance, echelle
  FL = [[417.0, 284.9, 71.3, 1.45], [504.5, 323.4, 68.9, 1.45], [461.5, 274.0, 69.3, 1.45], [828.1, 295.1, 67.5, 1.45], [938.0, 315.1, 72.7, 1.45], [876.1, 274.4, 69.2, 1.45], [495.4, 464.2, 78.8, 1.1], [570.6, 460.5, 79.1, 1.1], [430.9, 497.8, 86.5, 1.1], [487.1, 514.6, 87.3, 1.1], [508.5, 492.8, 85.4, 1.1], [814.1, 458.4, 78.7, 1.1], [838.9, 467.6, 78.1, 1.1], [914.1, 502.2, 86.3, 1.1], [966.5, 514.3, 85.6, 1.1], [388.2, 551.9, 93.9, 1.1], [360.0, 541.9, 97.4, 1.1], [1079.9, 539.5, 94.9, 1.1], [513.1, 434.1, 72.3, 1.1], [845.5, 446.0, 72.3, 1.1], [832.2, 441.5, 73.3, 1.1]];
  arret = false; // vrai quand le jeu est lance
  constructor(cv) {
    this._cv = cv; this._g = cv.getContext('2d', { alpha: false }); this._t = 0; this._av = 0; this._im = {}
    for (const k of ['salle', 'gauche', 'droite']) { const i = new Image(); i.onload = () => { this._im[k] = i }; i.src = 'images/' + k + '.webp' }
    this._lu = this.tache('rgba(255,170,80,.55)', 'rgba(255,120,30,0)')
    this.calme = matchMedia('(prefers-reduced-motion: reduce)')
    requestAnimationFrame(this.image)
  }
  // requestAnimationFrame ne tourne pas quand la fenetre est reduite ; animations reduites : une seule image, fixe
  image = (n) => {
    requestAnimationFrame(this.image); const I = this._im
    if (document.hidden || !I.salle || !I.gauche || !I.droite || n - this._av < 31) return
    const calme = this.calme.matches, dt = this._av ? Math.min(60, n - this._av) : 31; this._av = n
    if (this._t && (this.arret || calme)) return
    this._t += dt; this.salle(this._g, this._cv.width / 980, this._t / 1000)
  }
  h(i, k) { const n = Math.sin(i * 91.7 + k * 37.3) * 43758.5; return n - Math.floor(n); }
  tache(a, b) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, a); d.addColorStop(1, b); g.fillStyle = d; g.fillRect(0, 0, 64, 64); return c; }
  salle(g, k, t) {
    const I = this._im, br = (i, v) => .5 + .23 * Math.sin(t * 2.3 * v + i * 1.9) + .16 * Math.sin(t * 5.9 * v + i * 4.1) + .11 * Math.sin(t * 13.1 * v + i * 7.7), pal = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    g.setTransform(k, 0, 0, k, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.drawImage(I.salle, 0, 0, 980, 600);
    // la lumiere des cierges bouge sur les murs, chaque cote a son rythme
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = .15 + .85 * br(1, .8); g.drawImage(I.gauche, 0, 0, 980, 600); g.globalAlpha = .15 + .85 * br(5, .9); g.drawImage(I.droite, 0, 0, 980, 600);
    // poussiere dans le rayon de lune
    for (let i = 0; i < 46; i++) { const p = (t / (17 + 16 * this.h(i, 1)) + this.h(i, 2)) % 1, y = 20 + 390 * p, x = 610 + (this.h(i, 3) - .5) * 420 + 16 * Math.sin(t * .35 + i * 2.1), s = 1 + Math.round(this.h(i, 4)); g.globalAlpha = (.18 + .3 * this.h(i, 5)) * pal(p / .15) * pal((1 - p) / .2); g.fillStyle = '#b9cbea'; g.fillRect(x, y, s, s); }
    // nappe de brume froide qui rampe au pied du trone et passe devant lui
    if (!this._bm) this._bm = this.tache('rgba(120,150,200,.30)', 'rgba(90,120,170,0)');
    for (let i = 0; i < 15; i++) { const p = (t / (46 + 40 * this.h(i, 6)) + this.h(i, 7)) % 1, l = 240 + 220 * this.h(i, 8), x = 180 + 900 * p - l / 2, y = (i < 10 ? 520 : 400) + 60 * this.h(i, 9) + 8 * Math.sin(t * .3 + i); g.globalAlpha = (i < 10 ? .55 : .28) * pal(p / .25) * pal((1 - p) / .25); g.drawImage(this._bm, x, y - l * .16, l, l * .32); }
    // flammes en trois etages qui penchent, avec leur halo
    this.FL.forEach((f, i) => { const u = f[2] * f[3] / 16, b = br(i + 9, 1.1), H = 1 + .5 * (b - .5), pen = u * (.9 * Math.sin(t * 1.7 + i * 2.7) + .5 * Math.sin(t * 4.3 + i)), x = f[0], y = f[1] + .5; g.globalCompositeOperation = 'lighter'; g.globalAlpha = .2 + .22 * b; const r = u * 10; g.drawImage(this._lu, x - r, y - u * 2 - r, 2 * r, 2 * r); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      [[0, 1.5, .72, '#ff9234', 0], [1.4, 1.45, .52, '#ffd070', .3], [2.75, 1.15, .27, '#fff0ba', .75]].forEach((q) => { g.fillStyle = q[3]; g.fillRect(x - q[2] * u + pen * q[4], y - (q[0] + q[1]) * u * H, 2 * q[2] * u, q[1] * u * H + .4); }); });
  }
}
