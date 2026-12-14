// ============================================================
//  Chapitres 4 à 7 — version « rough » (14 nov.) pour valider le jeu en entier.
//
//  Chaque chapitre a ses dialogues, son gag et ses 4 fins, mais réutilise les activités
//  déjà codées : recette, bouillon, étagère ou coffrets, bulles. Les mini-jeux d'auscultation
//  et de fin réutilisent la secousse (chapitre 1), la poursuite (chapitre 2) ou le lance-chat
//  (chapitre 3). Les manipulations des maquettes (tablette, miroir, balance, colonne)
//  viendront ensuite, une par une.
//
//  Les 4 fins (voir GDD, section 8) :
//    explosée (0 vie) : tout noir (<sprite>_burned)
//    ratée (5 vies ou moins) : look.states.failed
//    réussie… mais pas parfaite : il passe dans l'état look.states.mid, puis le jeu de fin
//      (le mini-jeu de l'auscultation, en plus dur) : raté = il reste « mid », réussi = « healed »
//
//  Sprites provisoires : chats de Assets/sprites/cat, agrandis en 64 px ; les variantes
//  (gris, arc-en-ciel, à colorier, fantôme, tout noir) sont fabriquées par filtre.
//  Dialogues : assets/data/clients/<client>.json (look.game = "rough", look.mini = le mini-jeu)
// ============================================================

RM.roughChapter = (cfg) => ({
  rangement: cfg.rangement, // 'etagere' ou 'coffrets'
  chests: cfg.chests, // nombre de coffrets (4 au lieu de 9)
  shelf: cfg.shelf, // limites de l'étagère (grandes tables)

  async run(s)
  {
    await s.clientArrives();
    await s.stepWelcome();

    if (s.go('secouer'))
    {
      const L = s.client.ausculte;

      await s.dialog(s.fill(L.intro)); // Minuit : « Il va falloir… »
      s.say(L.start.who, L.start.text); // Midi lui coupe la parole
      await s.wait(900);
      await this.miniGame(s, L, false);
      await s.dialog(s.fill(L.stop));
      await s.dialog(s.fill(L.done));
    }

    await s.stepRecipe();

    // le gag du chapitre (pas rejoué si un raccourci saute la recette)
    if (s.client.gag && s.go('recette'))
    {
      await s.dialog(s.fill(s.client.gag));
    }

    await s.stepBroth();
    await s.stepReview();
    await s.stepStorage();
    await s.stepBubbles();

    if (s.client.tendresse)
    {
      await s.dialog(s.fill(s.client.tendresse));
    }

    await this.potion(s);
  },

  // Le mini-jeu du client (look.mini). final = true : le jeu de fin, en plus dur.
  // Renvoie true si le jeu de fin est réussi.
  async miniGame(s, L, final)
  {
    const lk = s.look,
      mini = lk.mini;

    const key = final && lk.states && lk.states.mid ? lk.states.mid.key : lk.sprite;
    let res;

    s.clientSprite.setVisible(false);

    if (mini === 'shake')
    {
      // la secousse : 3 gestes ; à la fin, il faut les finir à temps (chrono caché)
      res = await s.activity(
        (h) =>
          new RM.ShakeAct(s, s.area, { look: Object.assign({}, lk, { sprite: key, scale: lk.scale * 0.75 }), ausculte: s.client.ausculte }, h, {
            timeLimit: final ? RM.SHAKE_TIME_LIMIT : 0,
            hints: s.client.ausculte.hints,
          }),
      );

      res = !!(res && res.fast);
    }
    else if (mini === 'chase')
    {
      // la poursuite : Midi veut l'attraper ; à la fin, s'il l'attrape, c'est raté
      s.midi.setVisible(false);

      res = await s.activity(
        (h) =>
          new RM.ChaseAct(
            s,
            s.area,
            {
              mode: final ? 'reverse' : 'protect',
              target: { key, scale: 2.2 },
              chaser: { key: 'midi_walk', scale: 2.6, walk: 'midi' },
              lines: final ? { hint: L.hint } : L,
            },
            h,
          ),
      );

      s.midi.setVisible(true);
      res = !(res && res.caught);
    }
    else
    {
      // le lance-chat : on tire un objet et on lâche ; à la fin, ils s'enfuient et il faut faire vite
      res = await s.activity(
        (h) =>
          new RM.SlingAct(s, s.area, h, {
            key: 'junk',
            frames: RM.Mess.FRAMES,
            scale: 6,
            backdrop: { key, scale: 4.5 },
            lines: L,
            demo: !final,
            run: final,
            launches: final ? 4 : 3,
            timeLimit: 14000,
          }),
      );

      res = !!(res && res.ok);
    }

    s.clientSprite.setVisible(true);
    return res;
  },

  // Le client prend le dessin d'une de ses fins (look.states.<st>) ; sans dessin, il garde le sien
  setLook(s, st)
  {
    const lk = s.look,
      o = (lk.states && lk.states[st]) || {},
      c = s.clientSprite;

    c.setTexture(o.key || lk.sprite).setScale(lk.scale * (o.sceneScale || 1));
    RM.Sfx.pop();
    RM.sparkle(s, c.x, c.y - 90, RM.C.gold, 22);

    // il flotte au plafond (Gros-chat en ballon)
    if (o.float)
    {
      c.setDepth(6);
      s.tweens.add({ targets: c, y: 330, duration: 1400, ease: 'Sine.easeOut' });
      s.tweens.add({ targets: c, angle: { from: -10, to: 10 }, duration: 600, yoyo: true, repeat: -1 });
    }
  },

  async potion(s)
  {
    await s.stepPotionIntro();

    // ratée
    if (!s.potionSucceeds())
    {
      RM.Sfx.bad();
      await s.wait(500);
      this.setLook(s, 'failed');
      await s.wait(900);
      await s.dialog(s.fill(s.client.fail));
      s.finishChapter(false, 'failed');
      return;
    }

    // réussie… mais pas parfaite : il reste un petit problème, et un dernier jeu pour le régler
    const F = s.client.finalGame;

    await s.potionWorks();
    this.setLook(s, 'mid');
    await s.dialog(s.fill(s.client.success));
    await s.dialog(s.fill(F.intro));

    if (await this.miniGame(s, F, true))
    {
      this.setLook(s, 'healed');
      RM.Sfx.good();
      await s.dialog(s.fill(F.win));
      s.finishChapter(true, 'healed');
      return;
    }

    await s.dialog(s.fill(F.lose));
    s.finishChapter(true, 'mid');
  },
});

// Chapitre 4 — Chat-va-pas (table de 6) : il voit tout en gris, et c'est contagieux
RM.CHAPTERS[3] = RM.roughChapter({ rangement: 'etagere' });

// Chapitre 5 — Chat-rivari (table de 8) : la rock star qui n'entend plus rien
RM.CHAPTERS[4] = RM.roughChapter({ rangement: 'coffrets', chests: 4 });

// Chapitre 6 — Chat-senbon (table de 7) : chacun sent son souvenir préféré
RM.CHAPTERS[5] = RM.roughChapter({ rangement: 'etagere', shelf: { minK: 3, maxK: 6, minN: 12, maxN: 42 } });

// Chapitre 7 — Gros-chat (table de 9) : il a mangé la Lune
RM.CHAPTERS[6] = RM.roughChapter({ rangement: 'coffrets', chests: 4 });
