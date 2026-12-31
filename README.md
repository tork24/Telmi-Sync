![Total Download](https://img.shields.io/github/downloads/DantSu/Telmi-Sync/total.svg) [![v0.19.0 download](https://img.shields.io/github/downloads/DantSu/Telmi-Sync/0.19.0/total.svg)](https://github.com/DantSu/Telmi-Sync/releases/tag/0.19.0)

<p align="center"><img = src="https://dantsu.com/files/Telmi_MiyooPC.jpg" alt="Telmi OS - Telmi Sync" /></p>

# Telmi Sync - Synchronize your stories and music with Telmi OS

This application is for installing Telmi OS and synchronized stories and music with Telmi OS.

You can install Telmi Sync on Windows 10+ (x64), MacOS (x64, arm64), Linux (x64).

[Learn more about Telmi](https://telmi.fr)

## Dossiers de catégories & mise à jour FLAM

### Comment utiliser les dossiers de catégories

1. **Attribuer une catégorie aux histoires** :
   - Les histoires **FLAM** reçoivent automatiquement la catégorie `Flam` à l'import.
   - Pour les histoires classiques (FAH / STUdio), sélectionne une ou plusieurs histoires → **Éditer** → renseigne le champ **Catégorie**, puis transfère-les sur la carte SD.
2. **Configurer les dossiers sur la carte SD** :
   - Branche ta carte SD et clique sur l'icône grille **« Dossiers de catégories »** dans l'en-tête de Telmi OS (à côté des paramètres et d'éjecter).
   - Bascule l'interrupteur sur **`Dossier`** pour regrouper la catégorie sur la console, ou **`À plat`** pour laisser ses histoires visibles à la racine.
   - **`PNG`** : choisir une image de couverture pour le dossier (convertie automatiquement en 640×480).
   - **Champ texte + `TTS`** : personnaliser la phrase lue par Piper (ex. *« Aventures interactives »* à la place de *« Flam »*).
   - **`MP3`** : importer un fichier audio personnalisé (`.mp3`, `.wav`, `.ogg`, `.m4a`) et utiliser **`▶ / ■`** pour pré-écouter.
   - **Poubelle rouge** : affichée uniquement sur les catégories à `0 histoire` pour supprimer une ancienne configuration orpheline sans jamais toucher aux histoires.
3. **Sauvegarde automatique** : chaque bascule **`Dossier` / `À plat`** et chaque texte TTS est enregistré immédiatement dans `Categories/config.json` (aucun bouton *Enregistrer* nécessaire — ferme simplement la fenêtre avec la croix `✕`).
4. **Interrupteur global** : l'option *« Regrouper les histoires par catégorie »* dans les paramètres Telmi OS permet d'activer ou de désactiver tous les dossiers en un clic.
5. **Sur la console** : toutes les histoires restent à plat dans `/Stories/` (compatibilité et sauvegardes FAH/FLAM préservées). Appuie sur **`A` / `B`** pour entrer dans un dossier et **`X` / `Y`** pour revenir à la racine.

### Détection de mise à jour FLAM de la carte SD

- Le suffixe `-flam` des versions de Telmi OS est pris en compte lors de la détection de la carte SD (une carte SD en version officielle non-FLAM est bien détectée comme obsolète face à une version FLAM équivalente ou supérieure).
- Une fenêtre de confirmation s'affiche automatiquement au branchement de la carte SD lorsqu'une mise à jour (ou migration FLAM) est disponible, en préservant les histoires, musiques et sauvegardes.
