// ==UserScript==
// @name         Cockpit EDN : envoi des corrections EDN au Cockpit
// @namespace    cockpit-edn-local
// @version      0.3.0
// @description  Sur une page de correction d'edn.fr, un clic envoie toute la session (énoncés, tes réponses, corrections) à ton Cockpit EDN local, qui crée les erreurs du carnet.
// @match        https://www.edn.fr/*
// @match        https://edn.fr/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      127.0.0.1
// @connect      localhost
// @run-at       document-idle
// ==/UserScript==

/*
 * Principe : le script lit la page de correction affichée (session déjà ouverte), sans rien
 * réécrire, puis envoie le lot au Cockpit local (127.0.0.1). C'est le Cockpit qui repère les questions
 * ratées, demande les fiches courtes à l'IA configurée et remplit le carnet. Aucun identifiant n'est lu ni stocké.
 *
 * Structure d'une page de correction EDN (relevée sur une page enregistrée, décembre 2026) :
 *  - une question = un <app-question-header> suivi de son contenu, dans le même parent ;
 *  - en-tête : « Question N », « x% répondent juste », « a/b pts », type (QRM…), badges (matière,
 *    « Q discriminante »), rang (app-notion-rank), notions (app-notions-list : « Item 146 : … ») ;
 *  - propositions = mat-checkbox / mat-radio-button avec les classes question-…-win (cochée et juste),
 *    question-…-should (à cocher, oubliée), question-…-should-not (fausse) ; « -checked » = cochée.
 */
(function () {
  'use strict';

  // Remplis par le Cockpit quand il fournit ce script (Réglages › Connecteur) : code secret propre à
  // l'installation (sans lui, le Cockpit refuse l'envoi) et port local.
  const TOKEN = '__COCKPIT_TOKEN__';
  const PORT = () => GM_getValue('port', Number('__COCKPIT_PORT__') || 5173);
  const txt = (el) => (el ? (el.textContent || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim() : '');
  const num = (s) => Number(String(s).replace(',', '.'));
  const isCorrectionPage = () => /\/correction\//.test(location.pathname) || !!document.querySelector('app-question-header');

  function blocks() {
    return [...document.querySelectorAll('app-question-header')].map((h) => h.parentElement).filter(Boolean);
  }

  // La liste des questions se charge au défilement : on descend jusqu'à ce que le nombre ne bouge plus.
  async function loadAll() {
    const box = document.getElementById('session-questions-container');
    let last = -1, stable = 0;
    for (let i = 0; i < 60 && stable < 3; i++) {
      (box || document.scrollingElement).scrollTop = 1e9;
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 500));
      const n = blocks().length;
      stable = n === last ? stable + 1 : 0;
      last = n;
    }
    if (box) box.scrollTop = 0;
  }

  function proposition(el) {
    const cls = String(el.className || '');
    const label = txt(el.querySelector('label')) || txt(el);
    const m = label.match(/^([A-Z])\.\s*(.*)$/);
    let body = m ? m[2] : label;
    const inacceptable = /^\(Inacceptable\)\s*/i.test(body);
    body = body.replace(/^\(Inacceptable\)\s*/i, '');
    const ticked = /-checked\b/.test(cls) || !!el.querySelector('input:checked');
    const expected = /question-[a-z-]*-(win|should)\b/.test(cls) && !/should-not\b/.test(cls);
    return { letter: m ? m[1] : '', text: body, ticked, expected, inacceptable };
  }

  function question(block) {
    const head = block.querySelector('app-question-header');
    const headText = txt(head);
    const n = headText.match(/Question\s*(\d+)/i);
    const pts = headText.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)\s*pts?/i);
    const pct = headText.match(/(\d+)\s*%\s*répondent juste/i);
    const type = headText.match(/\b(QRM|QRU|QRP|QROC|QZONE|QI|KFP|TCS|DP|LCA)\b/);
    const badges = [...head.querySelectorAll('app-info-badge')].map((b) => txt(b.querySelector('span.hidden') || b)).filter(Boolean);
    const rank = txt(head.querySelector('app-notion-rank'));
    const items = [...head.querySelectorAll('app-notions-list a')].map((a) => {
      const t = txt(a);
      const im = t.match(/Item\s*(\d+)\s*:?\s*(.*)$/i);
      const notions = [];
      let sib = a.nextElementSibling, section = '';
      while (sib && sib.tagName !== 'A') {
        section = section || txt(sib.querySelector('strong'));
        sib.querySelectorAll('.grid').forEach((g) => {
          const r = txt(g.querySelector('app-notion-rank'));
          const tx = txt(g).replace(new RegExp('^' + r + '\\s*'), '');
          if (tx) notions.push({ rang: r, text: tx });
        });
        sib = sib.nextElementSibling;
      }
      return { item: im ? im[1] : '', title: im ? im[2].trim() : t, section, notions };
    });
    const content = block.querySelector('app-question-content');
    const props = [...block.querySelectorAll('mat-checkbox, mat-radio-button')].map(proposition);
    // QROC / zone : réponse libre affichée dans un champ
    const free = [...block.querySelectorAll('app-question-correction-form input[type="text"], app-question-correction-form textarea')].map((i) => i.value).filter(Boolean);
    const all = (block.innerText || block.textContent || '').replace(/ /g, ' ');
    const ci = all.search(/\n\s*Correction\s*\n/);
    let correction = ci >= 0 ? all.slice(ci).replace(/^\s*Correction\s*/, '') : '';
    correction = correction.replace(/\s*Ajouter une note personnelle[\s\S]*$/, '').replace(/^\s*Fiche de cours\s*/, '').trim();
    return {
      num: n ? Number(n[1]) : null,
      type: type ? type[1] : '',
      score: pts ? num(pts[1]) : null,
      maxScore: pts ? num(pts[2]) : null,
      pctRight: pct ? Number(pct[1]) : null,
      rang: /^A{1,2}$|^B$/.test(rank) ? rank : '',
      badges,
      items,
      text: txt(content),
      propositions: props,
      freeAnswer: free.join(' | '),
      correction
    };
  }

  function sessionInfo() {
    const t = (document.body.innerText || '').replace(/ /g, ' ');
    const m = t.match(/\n\s*Training\s*\n\s*([^\n]+?)\s*\n\s*(Item[^\n]+?)\s*\n\s*Score/i);
    const s = t.match(/Score\s*\n?\s*(\d+(?:[.,]\d+)?)\s*\n?\s*\/\s*\n?\s*(\d+(?:[.,]\d+)?)/i);
    return { matiere: m ? m[1].trim() : '', title: m ? m[2].trim() : document.title, score: s ? `${s[1]}/${s[2]}` : null };
  }

  async function capture() {
    await loadAll();
    const qs = blocks().map(question);
    const nums = qs.map((q) => q.num).filter((x) => x != null);
    const max = nums.length ? Math.max(...nums) : 0;
    const info = sessionInfo();
    return {
      v: 2,
      site: 'EDNi',
      url: location.href,
      title: info.title,
      sessionMatiere: info.matiere,
      pageScore: info.score,
      capturedAt: new Date().toISOString(),
      expectedCount: max || null, // les questions sont numérotées 1..N : un trou = une question manquante
      questions: qs
    };
  }

  function send(payload) {
    GM_xmlhttpRequest({
      method: 'POST',
      url: `http://127.0.0.1:${PORT()}/api/import`,
      headers: { 'Content-Type': 'application/json', 'X-Cockpit-Token': TOKEN },
      data: JSON.stringify(payload),
      timeout: 30000,
      onload: (r) => {
        if (r.status === 403) return fallback(payload, 'Le Cockpit a refusé l\'envoi (code du connecteur). Réinstalle ce script depuis Cockpit › Réglages › Carnet d\'erreurs et IA');
        if (r.status !== 200) return fallback(payload, 'réponse ' + r.status);
        const c = JSON.parse(r.responseText).check || {};
        if (c.duplicate) return ui.toast('Cette session a déjà été envoyée au Cockpit : rien n\'a été ajouté en double.');
        ui.toast(c.complete === false
          ? `⚠ Envoyé, mais ${c.received} questions lues pour ${c.expected} numérotées : vérifie dans le Cockpit.`
          : `✓ ${c.received} question${c.received > 1 ? "s" : ""} envoyée${c.received > 1 ? "s" : ""}. Le Cockpit prépare les erreurs.`, c.complete === false);
      },
      onerror: () => fallback(payload, 'Cockpit injoignable (est-il lancé ?)'),
      ontimeout: () => fallback(payload, 'délai dépassé')
    });
  }

  function fallback(payload, why) {
    GM_setClipboard(JSON.stringify(payload), 'text');
    ui.toast(`${why} : la session est copiée. Colle-la dans Cockpit › Réglages › Connecteur.`, true);
  }

  // ---------- Bouton flottant (Shadow DOM : aucun conflit de style) ----------
  const ui = (() => {
    const host = document.createElement('div');
    host.id = 'cockpit-capture-host';
    host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      button{border:0;border-radius:999px;padding:10px 16px;font:600 13px system-ui,sans-serif;cursor:pointer;background:#0a84ff;color:#fff;box-shadow:0 8px 30px rgba(0,0,0,.35)}
      button[disabled]{opacity:.6;cursor:wait}
      .t{position:fixed;right:18px;bottom:70px;max-width:360px;padding:10px 14px;border-radius:14px;background:rgba(28,30,38,.94);color:#fff;font:13px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35)}
      .t.bad{outline:2px solid #ff9f0a}
    </style><button id="go">Envoyer au Cockpit</button>`;
    document.documentElement.appendChild(host);
    let toastEl;
    return {
      root,
      show(on) { host.style.display = on ? '' : 'none'; },
      toast(msg, bad) {
        toastEl?.remove();
        toastEl = document.createElement('div');
        toastEl.className = 't' + (bad ? ' bad' : '');
        toastEl.textContent = msg;
        root.appendChild(toastEl);
        setTimeout(() => toastEl?.remove(), 9000);
      }
    };
  })();

  const go = ui.root.getElementById('go');
  go.onclick = async () => {
    go.disabled = true;
    go.textContent = 'Lecture de la session…';
    try {
      const p = await capture();
      if (!p.questions.length) ui.toast('Aucune question trouvée sur cette page. Ouvre la correction de la session.', true);
      else send(p);
    } catch (e) {
      ui.toast('Erreur de lecture : ' + e.message, true);
    } finally {
      go.disabled = false;
      go.textContent = 'Envoyer au Cockpit';
    }
  };

  // Application monopage : le bouton n'apparaît que sur une page de correction
  ui.show(isCorrectionPage());
  setInterval(() => ui.show(isCorrectionPage()), 1500);

  GM_registerMenuCommand('Cockpit : changer le port local', () => {
    const p = prompt('Port du Cockpit EDN', PORT());
    if (p && /^\d+$/.test(p)) GM_setValue('port', Number(p));
  });
})();
