# Launcher Android (sauvegarde)

Le launcher Android vit dans le dépôt `Schibisama/GodTower-Android` (fork d'Amethyst, LGPL-3.0).
Ce dossier garde une copie des modifications GodTower (sans la clé de signature, qui n'est que dans
le secret GitHub `GODTOWER_CLE_P12` du fork) :

```bash
git clone --depth 1 https://github.com/AngelAuraMC/Amethyst-Android && cd Amethyst-Android
git am ../godtower-android.patch   # base : commit 9423d60 d'Amethyst
```
