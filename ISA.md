---
name: "Lumina Card"
task: "Projet Lumina Card : état idéal"
slug: lumina-card
phase: scoping
progress: 0/28
started: 2026-12-27T14:30:00Z
updated: 2026-12-27T14:30:00Z
---

# Lumina Card

> Proposition du 27 décembre 2026, tirée du dépôt. La phrase de destination (L3) est validée ; L2, L1 et les critères restent à relire.

## Ideal State

### L3 · One sentence

Un coup d'œil à la carte suffit à toute la maisonnée pour savoir ce que fait la pièce, pourquoi, et ce qui va suivre, et un seul geste pour en décider autrement.

### L2 · Summary

La carte dit la pièce en une phrase et met chaque geste utile sous le doigt.

- Les occupants comprennent la situation sans connaître Lumina ni son vocabulaire.
- Celui qui touche la carte voit l'effet tout de suite, au doigt comme au clavier.
- Celui qui compose un tableau de bord obtient une carte juste en choisissant seulement la pièce.
- Celui qui maintient sait où vit chaque rôle : calcul, dessin ou geste.

### L1 · Full articulation

La carte ouvre sur une phrase : ce qui se passe et ce qui va suivre, avec d'abord ce qui demande attention. Une extinction imminente compte les secondes ; un contrôle manuel donne son heure de fin et un bouton pour rendre la main.

Dessous, un panneau par groupe présent dans la pièce, et rien pour ceux qui manquent. Chacun montre son état, se règle sur place et annonce sa prochaine action.

Un geste se voit aussitôt, part une seule fois et ne saute pas en arrière en attendant la réponse. Un échec est dit clairement.

Tous les réglages de la pièce tiennent dans la carte, avec des pas qui tombent sur des valeurs rondes. Elle suit le thème, clair ou sombre, et la langue de Home Assistant.

Le code suit le même chemin : lire la pièce, calculer la vue, la dessiner, transmettre le geste. Un module n'importe que ceux qui le précèdent.

## Problem

Une pièce Lumina expose des dizaines d'entités. Affichées telles quelles, elles ne disent ni ce qui se passe, ni pourquoi, ni comment reprendre la main.

## Out of Scope

- Décider à la place de Lumina : la carte montre et transmet.
- Piloter une pièce que Lumina ne gère pas.
- Remplacer les cartes de commande générales du tableau de bord.
- D'autres langues que le français et l'anglais.

## Language

**Vue** : Ce qui est affiché d'une pièce à un instant donné, calculé sans toucher à la page.

**Phrase « maintenant »** : La ligne principale de la carte.

**Panneau** : La zone d'un groupe : lumière, ventilateur ou clim.

**Rendre la main** : Mettre fin au contrôle manuel et laisser Lumina reprendre.

## Constraints

- Un seul fichier livré, `dist/lumina-card.js`, sans dépendance à l'exécution.
- Compatible avec Lumina 0.6.0 et plus : une donnée absente masque sa fonction, sans erreur.
- Le fichier livré correspond toujours aux sources ; la CI le vérifie.
- Le dépôt est public : aucune donnée de la maison dans le code, les tests ou les captures.

## Not yet specified

- fog: La carte doit-elle viser d'autres langues si Lumina est adopté ailleurs ? — À trancher avec l'ambition du projet.
- fog: Faut-il un essai commun carte et intégration, sur de vrais attributs ? — Aujourd'hui, la carte est testée sur une pièce simulée.

## Test Strategy

| isc | type | check | threshold | tool | anchors_to |
|---|---|---|---|---|---|
| ISC-1 | bash | la commande réussit | code 0 | `npm test` | literal |
| ISC-2 | bash | la commande réussit | aucune différence | `npm run build && git diff --exit-code dist` | literal |
| ISC-3 | bash | la commande réussit | code 0 | `npm run build` | literal |
| ISC-4 | bash | la commande réussit | code 0 | `npm run typecheck && npm run lint` | literal |
| ISC-5 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="Lumina 0\|avant Lumina\|à défaut" test/model.test.mjs` | literal |
| ISC-6 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="avertissement\|sommeil\|contrôle manuel\|confirmation" test/model.test.mjs` | literal |
| ISC-7 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="détecteur" test/model.test.mjs` | literal |
| ISC-8 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="compte à rebours" test/card.test.mjs` | literal |
| ISC-9 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="sans ventilateur\|clim seule\|en pause" test/model.test.mjs` | literal |
| ISC-10 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="clim\|délai affiché\|hystérésis" test/model.test.mjs` | literal |
| ISC-11 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="une seule fois\|une fois\|envoi groupé\|un seul envoi" test/card.test.mjs` | literal |
| ISC-12 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="gestes" test/card.test.mjs` | literal |
| ISC-13 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="appel en échec" test/card.test.mjs` | literal |
| ISC-14 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="clavier\|focus\|onglets" test/card.test.mjs` | literal |
| ISC-15 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="réglages" test/model.test.mjs` | literal |
| ISC-16 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="configuration YAML" test/model.test.mjs` | literal |
| ISC-17 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="controls\|compact" test/card.test.mjs` | literal |
| ISC-18 | manual | montrer 5 cartes réelles à un proche et noter ses réponses | 4 situations sur 5 | manual | literal |
| ISC-19 | manual | captures dans un vrai navigateur aux deux largeurs et dans les deux thèmes | aucun débordement | manual | literal |
| ISC-20 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="hors de la pièce" test/card.test.mjs` | literal |
| ISC-21 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="pendant la saisie" test/card.test.mjs` | literal |
| ISC-22 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="glisser interrompu" test/card.test.mjs` | literal |
| ISC-23 | bash | taille du fichier livré | < 100 000 octets | `npm run build && test $(wc -c < dist/lumina-card.js) -lt 100000` | literal |
| ISC-24 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="les styles restent en place" test/card.test.mjs` | literal |
| ISC-25 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="muet" test/model.test.mjs` | literal |
| ISC-26 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="dernière action" test/model.test.mjs test/card.test.mjs` | literal |
| ISC-27 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="celui de Lumina\|à peine arrêtée" test/model.test.mjs` | literal |
| ISC-28 | bash | la commande réussit | 0 échec | `npm run build && node --test --test-name-pattern="Réactiver\|bouton d'une note\|réactiver son groupe" test/model.test.mjs test/card.test.mjs` | literal |

## Harness

None — la carte s'exécute dans un tableau de bord Home Assistant ; les tests la pilotent dans une page simulée.

## Features

### F0 · Transversal
Why: livrer un fichier sûr, à jour et compatible.

- [ ] ISC-1: Toute la suite de tests passe après un assemblage neuf.
- [ ] ISC-2: Le fichier livré est identique à celui que produisent les sources.
- [ ] ISC-3: Aucun module n'importe un module placé après lui ; l'assemblage échoue sinon.
- [ ] ISC-4: Types, lint et mise en forme passent.
- [ ] ISC-5: Face à une version plus ancienne de Lumina, les fonctions absentes disparaissent sans erreur.
- [ ] ISC-23: Le fichier livré est compacté et pèse moins de 100 Ko.
- [ ] ISC-24: Un redessin ne recharge pas les styles.

### F1 · Phrase et notes
Why: comprendre la pièce sans interpréter des états bruts.

- [ ] ISC-6: La phrase donne la priorité à ce qui demande attention : avertissement, sommeil, manuel, absence.
- [ ] ISC-7: Un détecteur muet est signalé avec son nom et sa conséquence.
- [ ] ISC-25: Un capteur de température ou d'humidité muet est signalé, et aucun seuil qui en dépend n'est annoncé.
- [ ] ISC-26: La dernière action de Lumina s'affiche avec son heure et sa raison.
- [ ] ISC-8: Un compte à rebours avance sans recréer les panneaux.

### F2 · Panneaux
Why: voir et régler chaque groupe, et savoir ce qu'il fera ensuite.

- [ ] ISC-9: Seuls les groupes présents et gérés ont un panneau.
- [ ] ISC-27: Les délais affichés sont ceux que Lumina appliquera, relance différée de la clim comprise.
- [ ] ISC-10: Chaque panneau annonce la prochaine action de Lumina.

### F3 · Gestes
Why: agir une fois et voir l'effet aussitôt.

- [ ] ISC-11: Une valeur réglée s'affiche tout de suite et part une seule fois après la pause.
- [ ] ISC-12: Chaque bouton appelle le service attendu.
- [ ] ISC-28: Chaque groupe en pause se réactive seul, par un bouton toujours visible.
- [ ] ISC-13: Un appel en échec affiche une erreur.
- [ ] ISC-14: Curseurs et onglets se manient au clavier, et le focus survit à un redessin.
- [ ] ISC-22: Un glisser interrompu par la disparition de la carte n'envoie rien et ne la fige pas.

### F4 · Réglages et configuration
Why: adapter la pièce et la carte sans quitter le tableau de bord.

- [ ] ISC-15: Les onglets ne montrent que les réglages qui existent pour la pièce.
- [ ] ISC-16: Une configuration YAML fausse reçoit une erreur claire.
- [ ] ISC-17: Les affichages complet, compact et ligne d'état suivent l'option `controls`.

### F5 · Vie réelle
Why: vérifier le sommet visé auprès de ceux qui regardent la carte.

- [ ] ISC-18: Une personne qui ne connaît pas Lumina dit en 5 s ce que fait la pièce et ce qui va suivre.
- [ ] ISC-19: La carte se lit sans débordement en thèmes clair et sombre, à 320 et 480 px de large.

## Anti-criteria

- [ ] ISC-20: Anti: un changement d'état hors de la pièce ne redessine jamais la carte.
- [ ] ISC-21: Anti: une saisie en cours n'est jamais effacée par un nouvel état.

## Decisions

- 2026-12-27 : critères tirés du README, du code et des tests existants ; aucun n'est encore ratifié.
- 2026-12-27 : la phrase L3, déduite du dépôt, a été validée ; L2 et L1 en sont le développement, encore à relire.
- 2026-12-27 : l'hystérésis vient de l'attribut `temperature_hysteresis` ; 1 °C reste la valeur de repli.
- 2026-12-27 : `<ha-card>` est toujours recréé à chaque redessin, seuls les styles restent ; le redessin partiel est écarté, trop risqué pour le gain.
- 2026-12-27 : le début d'une panne de température vient de Lumina ; `last_changed` de Home Assistant repart à zéro au redémarrage et donnerait une date fausse.

## Remaining Work

- [ ] À examiner : La liste des états « inactifs » est recopiée de l'intégration, sans contrôle de concordance.
- [ ] À examiner : Les attributs lus par la carte sont décrits à la main dans la pièce simulée : un renommage côté Lumina ne ferait échouer aucun test de la carte.

## Articulation Log

### 2026-12-27 14:26 · restate
« les deux phrases de destination me conviennent » (validation de la phrase L3 de Lumina et de celle de Lumina Card)
