(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TrelloExit = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CONFIG = {
    isPro: false,
    proPriceUsd: 15,
    freeCardLimit: 50,
    unlockPrefix: 'TRELLO-PRO-'
  };

  // Verified official Trello pricing changes (effective on next renewal on or after 2027-02-01)
  // Source: https://support.atlassian.com/trello/docs/trello-pricing-changes/
  const EFFECTIVE_DATE = '2027-02-01';

  const TRELLO_PLANS = {
    standard_annual: { label: 'Standard (Annual)', billing: 'annual', oldAnnual: 60.00, newAnnual: 72.00, oldMoEq: 5.00, newMoEq: 6.00 },
    standard_monthly: { label: 'Standard (Monthly)', billing: 'monthly', oldAnnual: 72.00, newAnnual: 90.00, oldMoEq: 6.00, newMoEq: 7.50 },
    premium_annual: { label: 'Premium (Annual)', billing: 'annual', oldAnnual: 119.99, newAnnual: 144.00, oldMoEq: 10.00, newMoEq: 12.00 },
    premium_monthly: { label: 'Premium (Monthly)', billing: 'monthly', oldAnnual: 150.00, newAnnual: 180.00, oldMoEq: 12.50, newMoEq: 15.00 }
  };

  // Editable comparison placeholders (users can adjust any rate)
  const DEFAULT_ALTERNATIVES = [
    { id: 'planka', name: 'Planka Self-Hosted (VPS Flat Cost)', perSeatMo: 0.00, flatMo: 12.00 },
    { id: 'vikunja', name: 'Vikunja / Focalboard Self-Hosted (Editable)', perSeatMo: 0.00, flatMo: 10.00 },
    { id: 'linear', name: 'Linear / SaaS Alternative (Editable)', perSeatMo: 8.00, flatMo: 0.00 }
  ];

  // Synthetic example Trello board JSON (100% example data, example.invalid links)
  const SAMPLE_BOARD_JSON = JSON.stringify({
    id: 'board_demo_01',
    name: 'Product Roadmap Q1',
    lists: [
      { id: 'l1', name: 'Backlog', closed: false },
      { id: 'l2', name: 'In Progress', closed: false },
      { id: 'l3', name: 'Done', closed: false },
      { id: 'l4', name: 'Archived Old Sprint', closed: true }
    ],
    members: [
      { id: 'm1', fullName: 'Alex Chen', username: 'achen' },
      { id: 'm2', fullName: 'Sam Patel', username: 'spatel' },
      { id: 'm3', fullName: 'Jordan Lee', username: 'jlee' }
    ],
    labels: [
      { id: 'lb1', name: 'P1', color: 'red' },
      { id: 'lb2', name: 'Design', color: 'blue' }
    ],
    checklists: [
      { id: 'ck1', idCard: 'c1', name: 'Launch Steps', checkItems: [
        { id: 'ci1', name: 'Export board JSON', state: 'complete' },
        { id: 'ci2', name: 'Backup attachment files', state: 'incomplete' }
      ] }
    ],
    cards: [
      {
        id: 'c1', idList: 'l2', name: 'Migrate Kanban workflow', closed: false,
        desc: 'Audit Trello board checklists and attachment URLs before next renewal.',
        due: '2027-02-15T12:00:00.000Z',
        idMembers: ['m1', 'm2'],
        labels: [{ name: 'P1' }],
        attachments: [
          { id: 'a1', name: 'architecture-v2.pdf', url: 'https://attachments.example.invalid/architecture-v2.pdf', bytes: 245000 },
          { id: 'a2', name: 'wireframe.png', url: 'https://attachments.example.invalid/wireframe.png', bytes: 98000 }
        ]
      },
      {
        id: 'c2', idList: 'l1', name: 'Compare annual vs monthly billing', closed: false,
        desc: 'Check if next renewal falls on or after 2027-02-01.',
        due: null,
        idMembers: ['m3'],
        labels: [{ name: 'Design' }],
        attachments: []
      },
      {
        id: 'c3', idList: 'l3', name: 'Archive legacy sprint cards', closed: true,
        desc: 'Closed card kept in export.',
        due: null,
        idMembers: ['m1'],
        labels: [],
        attachments: [
          { id: 'a3', name: 'old-spec.docx', url: 'https://attachments.example.invalid/old-spec.docx', bytes: 51200 }
        ]
      }
    ],
    actions: new Array(1000).fill(null).map(function (_, i) { return { id: 'act_' + i, type: 'commentCard' }; })
  }, null, 2);

  function calculateRenewal(seats, planKey, nextRenewalDate, alternatives) {
    const nSeats = Math.max(1, Math.round(Number(seats) || 1));
    const plan = TRELLO_PLANS[planKey] || TRELLO_PLANS.standard_annual;
    const dateStr = String(nextRenewalDate || EFFECTIVE_DATE).slice(0, 10);
    const affectedAtNextRenewal = dateStr >= EFFECTIVE_DATE;

    const oldAnnualTotal = +(nSeats * plan.oldAnnual).toFixed(2);
    const newAnnualTotal = +(nSeats * plan.newAnnual).toFixed(2);
    const annualIncrease = +(newAnnualTotal - oldAnnualTotal).toFixed(2);
    const pctIncrease = oldAnnualTotal > 0 ? +((annualIncrease / oldAnnualTotal) * 100).toFixed(1) : 0;

    // Compare monthly vs annual under NEW pricing (matching official Atlassian guidance)
    const annualCounterpartKey = planKey.startsWith('premium') ? 'premium_annual' : 'standard_annual';
    const annualCounterpartTotal = +(nSeats * TRELLO_PLANS[annualCounterpartKey].newAnnual).toFixed(2);
    const switchToAnnualSavings = plan.billing === 'monthly' ? +(newAnnualTotal - annualCounterpartTotal).toFixed(2) : 0;

    const alts = (alternatives || DEFAULT_ALTERNATIVES).map(function (a) {
      const mo = +(nSeats * (Number(a.perSeatMo) || 0) + (Number(a.flatMo) || 0)).toFixed(2);
      const yr1 = +(mo * 12).toFixed(2);
      return {
        id: a.id,
        name: a.name,
        perSeatMo: Number(a.perSeatMo) || 0,
        flatMo: Number(a.flatMo) || 0,
        annual: yr1,
        diffVsNewTrello: +(newAnnualTotal - yr1).toFixed(2)
      };
    });

    return {
      seats: nSeats,
      planKey: planKey,
      planLabel: plan.label,
      billing: plan.billing,
      nextRenewalDate: dateStr,
      affectedAtNextRenewal: affectedAtNextRenewal,
      oldAnnualTotal: oldAnnualTotal,
      newAnnualTotal: newAnnualTotal,
      annualIncrease: annualIncrease,
      pctIncrease: pctIncrease,
      switchToAnnualSavings: switchToAnnualSavings,
      alternatives: alts
    };
  }

  function auditBoards(jsonTexts) {
    const boards = [];
    const cardsOut = [];
    const attachmentsOut = [];
    let totalLists = 0;
    let openLists = 0;
    let totalCards = 0;
    let openCards = 0;
    let totalChecklists = 0;
    let totalCheckItems = 0;
    let totalAttachments = 0;
    let actionCapHitBoards = 0;

    (jsonTexts || []).forEach(function (txt, bIdx) {
      let data;
      try { data = JSON.parse(txt); } catch (e) { return; }
      const bName = data.name || ('Board #' + (bIdx + 1));
      const lists = Array.isArray(data.lists) ? data.lists : [];
      const listById = {};
      lists.forEach(function (l) {
        listById[l.id] = l.name || '(Unnamed List)';
        totalLists++;
        if (!l.closed) openLists++;
      });

      const checklists = Array.isArray(data.checklists) ? data.checklists : [];
      const ckByCard = {};
      checklists.forEach(function (ck) {
        totalChecklists++;
        const items = Array.isArray(ck.checkItems) ? ck.checkItems : [];
        totalCheckItems += items.length;
        if (!ckByCard[ck.idCard]) ckByCard[ck.idCard] = [];
        ckByCard[ck.idCard].push(ck.name + ' (' + items.filter(function (x) { return x.state === 'complete'; }).length + '/' + items.length + ')');
      });

      const actions = Array.isArray(data.actions) ? data.actions : [];
      const hitCap = actions.length >= 1000;
      if (hitCap) actionCapHitBoards++;

      const cards = Array.isArray(data.cards) ? data.cards : [];
      cards.forEach(function (c) {
        totalCards++;
        if (!c.closed) openCards++;
        const atts = Array.isArray(c.attachments) ? c.attachments : [];
        atts.forEach(function (a) {
          totalAttachments++;
          attachmentsOut.push({
            board: bName,
            list: listById[c.idList] || '(Unknown)',
            card: c.name || '(Untitled)',
            fileName: a.name || '(Attachment)',
            url: a.url || '',
            bytes: Number(a.bytes) || 0
          });
        });
        cardsOut.push({
          board: bName,
          list: listById[c.idList] || '(Unknown)',
          card: c.name || '(Untitled)',
          closed: !!c.closed,
          due: c.due ? String(c.due).slice(0, 10) : '',
          labels: (Array.isArray(c.labels) ? c.labels : []).map(function (lb) { return lb.name || lb.color || ''; }).filter(Boolean).join('; '),
          checklists: (ckByCard[c.id] || []).join(' | '),
          attachmentCount: atts.length
        });
      });

      boards.push({
        name: bName,
        lists: lists.length,
        cards: cards.length,
        checklists: checklists.length,
        actions: actions.length,
        hitActionCap: hitCap
      });
    });

    return {
      boards: boards,
      cards: cardsOut,
      attachments: attachmentsOut,
      summary: {
        boardCount: boards.length,
        totalLists: totalLists,
        openLists: openLists,
        totalCards: totalCards,
        openCards: openCards,
        totalChecklists: totalChecklists,
        totalCheckItems: totalCheckItems,
        totalAttachments: totalAttachments,
        actionCapHitBoards: actionCapHitBoards
      }
    };
  }

  function csvEsc(v) {
    const s = String(v === undefined || v === null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function buildCardsCsv(audit, isPro) {
    const limit = isPro ? audit.cards.length : Math.min(audit.cards.length, CONFIG.freeCardLimit);
    const lines = ['Board,List,Card,Archived,Due,Labels,Checklists,Attachments'];
    audit.cards.slice(0, limit).forEach(function (c) {
      lines.push([c.board, c.list, c.card, c.closed ? 'Yes' : 'No', c.due, c.labels, c.checklists, c.attachmentCount].map(csvEsc).join(','));
    });
    return lines.join('\n');
  }

  function buildAttachmentsCsv(audit) {
    const lines = ['Board,List,Card,AttachmentName,URL,Bytes'];
    audit.attachments.forEach(function (a) {
      lines.push([a.board, a.list, a.card, a.fileName, a.url, a.bytes].map(csvEsc).join(','));
    });
    return lines.join('\n');
  }

  function buildSummaryMd(renewal, audit) {
    const s = audit ? audit.summary : null;
    const lines = [
      '# TrelloExit — Renewal Price Impact & Board Inventory Report',
      '',
      '## 1. Renewal Cost Calculation (' + renewal.seats + ' seats • ' + renewal.planLabel + ')',
      '- Next Renewal Date: ' + renewal.nextRenewalDate + (renewal.affectedAtNextRenewal ? ' (On/after 2027-02-01 — new pricing applies at this renewal)' : ' (Before 2027-02-01 — old pricing stays until the following renewal)'),
      '- Old Annual Equivalent: $' + renewal.oldAnnualTotal.toFixed(2),
      '- New Annual Equivalent: $' + renewal.newAnnualTotal.toFixed(2) + ' (+$' + renewal.annualIncrease.toFixed(2) + ' / +' + renewal.pctIncrease + '%)',
      ''
    ];
    if (s) {
      lines.push('## 2. Offline Trello Board JSON Inventory');
      lines.push('- Boards: ' + s.boardCount + ' | Lists: ' + s.openLists + ' open (' + s.totalLists + ' total) | Cards: ' + s.openCards + ' open (' + s.totalCards + ' total)');
      lines.push('- Checklists: ' + s.totalChecklists + ' (' + s.totalCheckItems + ' items)');
      lines.push('- Attachment Links Cataloged: ' + s.totalAttachments + ' (Note: Trello JSON stores URLs only; attachment binaries must be downloaded separately.)');
      if (s.actionCapHitBoards > 0) {
        lines.push('- Warning: ' + s.actionCapHitBoards + ' board(s) hit Trello\'s default 1,000-action JSON export cap.');
      }
    }
    return lines.join('\n');
  }


  return {
    CONFIG: CONFIG,
    EFFECTIVE_DATE: EFFECTIVE_DATE,
    TRELLO_PLANS: TRELLO_PLANS,
    DEFAULT_ALTERNATIVES: DEFAULT_ALTERNATIVES,
    SAMPLE_BOARD_JSON: SAMPLE_BOARD_JSON,
    calculateRenewal: calculateRenewal,
    auditBoards: auditBoards,
    buildCardsCsv: buildCardsCsv,
    buildAttachmentsCsv: buildAttachmentsCsv,
    buildSummaryMd: buildSummaryMd
  };
});

// Browser UI binding
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', function () {
    const api = window.TrelloExit;
    if (!api) return;
    const $ = function (id) { return document.getElementById(id); };
    let unlocked = (typeof window !== "undefined" && !!window.TRELLO_EXIT_CONFIG && window.TRELLO_EXIT_CONFIG.offlinePro === true);
    let alts = api.DEFAULT_ALTERNATIVES.map(function (a) { return Object.assign({}, a); });
    let lastRenewal = null;
    let lastAudit = null;

    function renderRenewal() {
      const seats = parseInt($('optSeats').value, 10) || 1;
      const planKey = $('optPlan').value;
      const nextDate = $('optRenewalDate').value || api.EFFECTIVE_DATE;
      lastRenewal = api.calculateRenewal(seats, planKey, nextDate, alts);

      $('renewalBox').innerHTML =
        '<div><strong>Status for ' + lastRenewal.nextRenewalDate + ':</strong> ' +
        (lastRenewal.affectedAtNextRenewal
          ? '<span style="color:#fbbf24;">On or after Feb 1, 2027 — new pricing applies at this renewal.</span>'
          : '<span style="color:#34d399;">Before Feb 1, 2027 — old rate applies for this renewal; new rate starts at the renewal after that.</span>') +
        '</div>' +
        '<div style="margin-top:6px;">Old: <strong>$' + lastRenewal.oldAnnualTotal.toFixed(2) + '/yr</strong> → New: <strong>$' + lastRenewal.newAnnualTotal.toFixed(2) + '/yr</strong> ' +
        '(<strong>+$' + lastRenewal.annualIncrease.toFixed(2) + '/yr</strong>, +' + lastRenewal.pctIncrease + '%)' +
        (lastRenewal.switchToAnnualSavings > 0 ? '<br><span style="color:#93c5fd;">Tip: Switching to Annual billing under new rates saves $' + lastRenewal.switchToAnnualSavings.toFixed(2) + '/yr vs Monthly.</span>' : '') +
        '</div>';

      const tbody = $('altTableBody');
      tbody.innerHTML = '';
      lastRenewal.alternatives.forEach(function (a, idx) {
        const tr = document.createElement('tr');
        const col = a.diffVsNewTrello >= 0 ? '#34d399' : '#f87171';
        tr.innerHTML =
          '<td><strong>' + a.name + '</strong></td>' +
          '<td class="num"><input type="number" step="0.5" data-idx="' + idx + '" data-k="perSeatMo" value="' + a.perSeatMo.toFixed(2) + '"></td>' +
          '<td class="num"><input type="number" step="1" data-idx="' + idx + '" data-k="flatMo" value="' + a.flatMo.toFixed(2) + '"></td>' +
          '<td class="num">$' + a.annual.toFixed(2) + '</td>' +
          '<td class="num" style="color:' + col + '"><strong>' + (a.diffVsNewTrello >= 0 ? '+' : '-') + '$' + Math.abs(a.diffVsNewTrello).toFixed(2) + '/yr</strong></td>';
        tbody.appendChild(tr);
      });
      tbody.querySelectorAll('input').forEach(function (inp) {
        inp.addEventListener('change', function () {
          const i = parseInt(inp.getAttribute('data-idx'), 10);
          const k = inp.getAttribute('data-k');
          const v = parseFloat(inp.value);
          if (Number.isFinite(v)) { alts[i][k] = v; renderRenewal(); }
        });
      });
    }

    function runAudit(texts) {
      lastAudit = api.auditBoards(texts);
      const s = lastAudit.summary;
      $('stBoards').textContent = s.boardCount;
      $('stLists').textContent = s.openLists + '/' + s.totalLists;
      $('stCards').textContent = s.openCards + '/' + s.totalCards;
      $('stChecklists').textContent = s.totalChecklists + ' (' + s.totalCheckItems + ')';
      $('stAttachments').textContent = s.totalAttachments;

      $('actionCapNotice').style.display = s.actionCapHitBoards > 0 ? 'block' : 'none';

      const tbody = $('cardTableBody');
      tbody.innerHTML = '';
      const limit = unlocked ? lastAudit.cards.length : Math.min(lastAudit.cards.length, api.CONFIG.freeCardLimit);
      lastAudit.cards.slice(0, limit).forEach(function (c) {
        const tr = document.createElement('tr');
        tr.innerHTML =
          '<td>' + c.board + '</td>' +
          '<td>' + c.list + '</td>' +
          '<td><strong>' + c.card + '</strong>' + (c.closed ? ' <span class="pill warn">ARCHIVED</span>' : '') + '</td>' +
          '<td>' + (c.checklists || '—') + '</td>' +
          '<td class="num">' + c.attachmentCount + '</td>';
        tbody.appendChild(tr);
      });
    }

    function dl(name, txt, mime) {
      const blob = new Blob([txt], { type: mime || 'text/plain;charset=utf-8' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(u);
    }

    ['optSeats', 'optPlan', 'optRenewalDate'].forEach(function (id) {
      $(id).addEventListener('change', renderRenewal);
    });

    $('btnSample').addEventListener('click', function () {
      $('jsonInput').value = api.SAMPLE_BOARD_JSON;
      runAudit([api.SAMPLE_BOARD_JSON]);
    });
    $('btnAudit').addEventListener('click', function () {
      if ($('jsonInput').value.trim()) runAudit([$('jsonInput').value]);
    });
    $('fileInput').addEventListener('change', function () {
      const files = Array.from(this.files || []);
      if (!files.length) return;
      const allowed = unlocked ? files : files.slice(0, 1);
      if (!unlocked && files.length > 1) {
        $('pro-feature-note').textContent = 'Free tier audits 1 board JSON at a time. Unlock Pro for multi-board batch audit.';
      }
      Promise.all(allowed.map(function (f) { return f.text(); })).then(function (texts) {
        $('jsonInput').value = texts[0] || '';
        runAudit(texts);
      });
    });

    $('btnExportCards').addEventListener('click', function () {
      if (!lastAudit) return;
      dl(unlocked ? 'trello-cards-pro-all.csv' : 'trello-cards-free-50.csv', api.buildCardsCsv(lastAudit, unlocked), 'text/csv;charset=utf-8');
    });
    $('btnExportAtts').addEventListener('click', function () {
      if (!lastAudit) return;
      if (!unlocked) {
        $('pro-feature-note').textContent = 'Attachment URL manifest CSV export is a Pro feature. Get the Pro offline package.';
        return;
      }
      dl('trello-attachment-links.csv', api.buildAttachmentsCsv(lastAudit), 'text/csv;charset=utf-8');
    });
    $('btnExportMd').addEventListener('click', function () {
      if (!lastRenewal) renderRenewal();
      dl('trello-exit-report.md', api.buildSummaryMd(lastRenewal, lastAudit), 'text/markdown;charset=utf-8');
    });



    renderRenewal();
  });
}

;(function () {
  function renderProPurchase() {
    var cfg = window.TRELLO_EXIT_CONFIG || {};
    var box = document.getElementById("pro-purchase");
    if (!box) return;
    var price = cfg.proPriceLabel || ("$" + (cfg.proPriceUsd || cfg.priceUsd));
    if (!/one[ -]?time/i.test(price)) price += " one-time";
    document.getElementById("pro-purchase-price").textContent = price;
    var target = document.getElementById("pro-checkout");
    target.textContent = "";
    var url = typeof cfg.checkoutUrl === "string" ? cfg.checkoutUrl.trim() : "";
    if (url && /^https:\/\//i.test(url)) {
      var link = document.createElement("a");
      link.id = "pro-get-link";
      link.className = "btn";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Get Pro";
      target.appendChild(link);
    } else {
      target.textContent = "Coming soon on SellApp";
    }
    if (cfg.offlinePro === true) {
      target.textContent = "You are using the Pro offline package.";
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", renderProPurchase);
  else renderProPurchase();
})();
