# Plein Pilote

Appli personnelle qui conseille le meilleur moment pour faire le plein dans le Grand Montréal.

- `collecte/` : lit toutes les 15 minutes le fichier public des prix de la [Régie de l’énergie](https://regieessencequebec.ca/) et n’enregistre que les variations.
- `donnees/` : prix actuels, registre des stations et historique (Grand Montréal élargi, environ 70 km autour du centre-ville).
- `moteur/` : règles de conseil, communes à l’appli et aux alertes.
- `routes/` : réseau routier compact du Grand Montréal, tiré d’[OpenStreetMap](https://www.openstreetmap.org/copyright) (© les contributeurs, licence ODbL 1.0) et reconstruit chaque trimestre par `outils/reseau.mjs`. Les trajets se calculent sur l’appareil : le point de départ n’est envoyé à aucun service.
- `index.html` et `app/` : l’appli web, publiée par GitHub Pages.

Les prix appartiennent à la Régie de l’énergie du Québec, qui les publie comme données publiques.
