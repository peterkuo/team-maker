'use strict';

(() => {
  const el = id => document.getElementById(id);
  const langStorageKey = 'team-maker.language';
  const prefsStorageKey = 'team-maker.prefs';

  const STRIPES = ['#315646', '#8c4a32', '#475b6b', '#7a633e', '#5a4e6e', '#3b666b'];

  const languageSelect = el('language');
  const helpDialog = el('helpDialog');
  const toast = el('toast');

  const summaryMeta = el('summaryMeta');
  const conflictNotice = el('conflictNotice');
  const teamsBoard = el('teamsBoard');
  const manualCopyBox = el('manualCopyBox');
  const manualCopyArea = el('manualCopyArea');
  const validationMsg = el('validationMsg');

  const splitBtn = el('splitBtn');
  const copyTeamsBtn = el('copyTeamsBtn');
  const exportCsvBtn = el('exportCsvBtn');

  const modeGroup = el('modeGroup');
  const modeByTeamsBtn = el('modeByTeams');
  const modeBySizeBtn = el('modeBySize');
  const numberLabel = el('numberLabel');
  const targetNumInput = el('targetNumInput');
  const numDec = el('numDec');
  const numInc = el('numInc');
  const quickNumBtns = [el('qNum2'), el('qNum3'), el('qNum4'), el('qNum6')];

  const rosterInput = el('rosterInput');
  const memberCountBadge = el('memberCountBadge');
  const loadSampleBtn = el('loadSampleBtn');
  const clearRosterBtn = el('clearRosterBtn');
  const undoRosterBtn = el('undoRosterBtn');
  const numberedToggle = el('numberedToggle');
  const conflictInput = el('conflictInput');

  let toastTimer = 0;
  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  let choice = '';
  try { choice = matchLanguage(new URLSearchParams(location.search).get('lang')) || ''; } catch {}
  if (!choice) {
    try { choice = matchLanguage(localStorage.getItem(langStorageKey)) || ''; } catch {}
  }

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function T() {
    return messages[currentLang()] || messages.en;
  }

  function fmt(template, vars = {}) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }

  el('version').textContent = typeof RELEASE === 'string' ? RELEASE : 'v001';
  languageSelect.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    languageSelect.add(new Option(text.name, code));
  }

  let sharedCryptoNext = null;
  function getCryptoNext() {
    if (!sharedCryptoNext) sharedCryptoNext = TeamCore.createCryptoPrng(globalThis.crypto);
    return sharedCryptoNext;
  }

  let currentMode = 'byTeams';
  let isUsingSample = true;
  let currentOutput = null; // { teams, unresolvedConflicts, memberCount }
  let isValidState = true;
  let rosterBackup = null;
  let hasUserInteracted = false;

  globalThis.webAppCanReload = () => !hasUserInteracted && isUsingSample;

  function loadSafePrefs() {
    try {
      const raw = localStorage.getItem(prefsStorageKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (p.mode === 'bySize' || p.mode === 'byTeams') setModeUI(p.mode);
          if (typeof p.numbered === 'boolean') numberedToggle.checked = p.numbered;
        }
      }
    } catch {}
    rosterInput.value = T().sampleRoster;
    isUsingSample = true;
  }

  function saveSafePrefs() {
    try {
      localStorage.setItem(prefsStorageKey, JSON.stringify({
        schemaVersion: 1,
        mode: currentMode,
        numbered: numberedToggle.checked
      }));
    } catch {}
  }

  function setModeUI(mode) {
    currentMode = mode === 'bySize' ? 'bySize' : 'byTeams';
    modeByTeamsBtn.setAttribute('aria-checked', currentMode === 'byTeams' ? 'true' : 'false');
    modeBySizeBtn.setAttribute('aria-checked', currentMode === 'bySize' ? 'true' : 'false');
    numberLabel.textContent = currentMode === 'byTeams' ? T().teamCountLabel : T().groupSizeLabel;
  }

  function syncQuickChips() {
    const val = targetNumInput.value.trim();
    for (const btn of quickNumBtns) {
      btn.classList.toggle('is-active', btn.dataset.num === val);
    }
  }

  function describeError(res) {
    const t = T();
    switch (res.code) {
      case 'ERR_MIN_TWO_MEMBERS':
        return t.errMinTwoMembers;
      case 'ERR_TOO_MANY_MEMBERS':
        return fmt(t.errTooManyMembers, { max: res.max });
      case 'ERR_TEAM_COUNT_RANGE':
        return fmt(t.errTeamCountRange, { max: res.maxTeams });
      case 'ERR_TEAM_SIZE_RANGE':
        return fmt(t.errTeamSizeRange, { max: res.maxSize });
      case 'ERR_TOO_MANY_RULES':
        return fmt(t.errTooManyRules, { max: res.max });
      case 'ERR_NUMBER_INVALID':
      default:
        return t.errNumberInvalid;
    }
  }

  function validateCurrentState() {
    syncQuickChips();
    const membersPreview = TeamCore.parseRoster(rosterInput.value);
    const seedCount = membersPreview.filter(m => m.isSeed).length;
    memberCountBadge.textContent = seedCount > 0
      ? fmt(T().memberSeedBadge, { n: membersPreview.length, s: seedCount })
      : fmt(T().memberBadge, { n: membersPreview.length });

    rosterInput.removeAttribute('aria-invalid');
    targetNumInput.removeAttribute('aria-invalid');
    conflictInput.removeAttribute('aria-invalid');

    const res = TeamCore.validateTeamSpec({
      rosterText: rosterInput.value,
      mode: currentMode,
      targetNumber: targetNumInput.value,
      conflictText: conflictInput.value,
      balanceRemainder: true
    });

    if (!res.ok) {
      isValidState = false;
      currentOutput = null;
      if (res.field === 'roster') rosterInput.setAttribute('aria-invalid', 'true');
      if (res.field === 'number') targetNumInput.setAttribute('aria-invalid', 'true');
      if (res.field === 'conflict') conflictInput.setAttribute('aria-invalid', 'true');

      validationMsg.textContent = describeError(res);
      validationMsg.hidden = false;
      conflictNotice.hidden = true;
      renderTeamsBoard();
      teamsBoard.classList.add('is-invalid');
      splitBtn.disabled = true;
      copyTeamsBtn.disabled = true;
      exportCsvBtn.disabled = true;
      manualCopyBox.hidden = true;
      return null;
    }

    isValidState = true;
    validationMsg.hidden = true;
    validationMsg.textContent = '';
    teamsBoard.classList.remove('is-invalid');
    splitBtn.disabled = false;
    const hasOut = Boolean(currentOutput && currentOutput.teams && currentOutput.teams.length > 0);
    copyTeamsBtn.disabled = !hasOut;
    exportCsvBtn.disabled = !hasOut;
    return res.spec;
  }

  function renderTeamsBoard() {
    const t = T();
    teamsBoard.replaceChildren();
    if (!currentOutput || !currentOutput.teams) {
      teamsBoard.classList.add('is-empty');
      const emptyNote = document.createElement('p');
      emptyNote.className = 'teams-empty';
      emptyNote.textContent = '—';
      teamsBoard.append(emptyNote);
      summaryMeta.textContent = '—';
      conflictNotice.hidden = true;
      return;
    }

    teamsBoard.classList.remove('is-empty');

    const { teams, unresolvedConflicts, memberCount } = currentOutput;
    summaryMeta.textContent = fmt(t.summaryBanner, { members: memberCount, teams: teams.length });

    if (unresolvedConflicts > 0) {
      conflictNotice.textContent = fmt(t.unresolvedConflictNote, { n: unresolvedConflicts });
      conflictNotice.hidden = false;
    } else {
      conflictNotice.hidden = true;
    }

    const showNums = numberedToggle.checked;
    const frag = document.createDocumentFragment();
    for (let idx = 0; idx < teams.length; idx++) {
      const group = teams[idx];
      const card = document.createElement('article');
      card.className = 'team-card';
      card.style.setProperty('--team-stripe', STRIPES[idx % STRIPES.length]);

      const head = document.createElement('div');
      head.className = 'team-head';
      const title = document.createElement('strong');
      title.className = 'team-title';
      title.textContent = fmt(t.teamTitle, { n: idx + 1 });
      const size = document.createElement('span');
      size.className = 'team-size';
      size.textContent = fmt(t.teamSizeBadge, { n: group.length });
      head.append(title, size);

      const ul = document.createElement('ul');
      ul.className = 'member-list';
      for (let mIdx = 0; mIdx < group.length; mIdx++) {
        const m = group[mIdx];
        const li = document.createElement('li');
        li.className = 'member-row';
        if (showNums) {
          const numSpan = document.createElement('span');
          numSpan.className = 'member-idx';
          numSpan.dir = 'ltr';
          numSpan.textContent = (mIdx + 1) + '.';
          li.append(numSpan);
        }
        const nameSpan = document.createElement('span');
        nameSpan.className = 'member-name';
        nameSpan.textContent = m.name;
        li.append(nameSpan);

        if (m.isSeed) {
          const star = document.createElement('span');
          star.className = 'seed-star';
          star.textContent = '★';
          star.setAttribute('aria-label', t.seedAria);
          li.append(star);
        }
        ul.append(li);
      }

      card.append(head, ul);
      frag.append(card);
    }
    teamsBoard.append(frag);
  }

  function runSplit(recordInteraction = true) {
    const spec = validateCurrentState();
    if (!spec) return;
    if (recordInteraction) hasUserInteracted = true;
    manualCopyBox.hidden = true;

    let res;
    try {
      res = TeamCore.generateTeams(spec, getCryptoNext());
    } catch (err) {
      if (err && err.code === 'ERR_NO_WEB_CRYPTO') {
        validationMsg.textContent = T().errNoCrypto;
        validationMsg.hidden = false;
      }
      return;
    }

    currentOutput = {
      teams: res.teams,
      unresolvedConflicts: res.unresolvedConflicts,
      memberCount: spec.members.length
    };
    renderTeamsBoard();
    validateCurrentState();
  }

  // R151 / R189 / R259: Three-tier honest copy
  let activeCopySeq = 0;
  async function copyTextHonest(textToCopy, successMsg) {
    const t = T();
    const str = String(textToCopy ?? '');
    if (!str) return false;
    const mySeq = ++activeCopySeq;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        if (mySeq !== activeCopySeq) return false;
        manualCopyBox.hidden = true;
        showToast(successMsg || t.copiedToast);
        return true;
      } catch {
        if (mySeq !== activeCopySeq) return false;
      }
    }

    const prevFocus = document.activeElement;
    let execOk = false;
    try {
      const area = document.createElement('textarea');
      area.value = str;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '0';
      area.style.opacity = '0';
      document.body.append(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, area.value.length);
      execOk = document.execCommand('copy') === true;
      area.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch {}
      }
    } catch {
      execOk = false;
    }

    if (mySeq !== activeCopySeq) return false;
    if (execOk) {
      manualCopyBox.hidden = true;
      showToast(successMsg || t.copiedToast);
      return true;
    }

    manualCopyArea.value = str;
    manualCopyBox.hidden = false;
    try {
      manualCopyArea.focus();
      manualCopyArea.select();
    } catch {}
    showToast(t.copyFailedToast, 2600);
    return false;
  }

  function translate() {
    const code = currentLang();
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appName;

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', t.shortName || t.appName);

    const manifestLink = el('manifestLink');
    if (manifestLink && location.protocol !== 'file:') {
      manifestLink.setAttribute('href', code === 'en' ? './manifest.webmanifest' : `./manifest-${code}.webmanifest`);
    }

    languageSelect.options[0].textContent = t.auto;
    languageSelect.value = choice || 'auto';

    el('language').setAttribute('aria-label', t.language);
    el('help').setAttribute('aria-label', t.help);
    el('close').setAttribute('aria-label', t.close);
    el('share').setAttribute('aria-label', t.share);
    modeGroup.setAttribute('aria-label', t.modeAria);
    conflictInput.setAttribute('placeholder', t.conflictPlaceholder);

    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }

    numberLabel.textContent = currentMode === 'byTeams' ? t.teamCountLabel : t.groupSizeLabel;

    // R257: Localize sample roster only when user hasn't edited custom roster
    if (isUsingSample) {
      rosterInput.value = t.sampleRoster;
      runSplit(false);
    } else {
      validateCurrentState();
      renderTeamsBoard();
    }

    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb && location.protocol !== 'file:') {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'team-maker', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
  }

  // Wiring
  languageSelect.onchange = () => {
    choice = matchLanguage(languageSelect.value) || '';
    try {
      if (choice) localStorage.setItem(langStorageKey, choice);
      else localStorage.removeItem(langStorageKey);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };

  window.addEventListener('languagechange', () => {
    if (!choice) translate();
  });

  el('help').onclick = () => helpDialog.showModal();

  // R053 / R242 / R259: Clean share without exposing private roster names in URL
  el('share').onclick = async () => {
    const t = T();
    const url = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
    const summary = currentOutput
      ? `${t.appName} — ${fmt(t.summaryBanner, { members: currentOutput.memberCount, teams: currentOutput.teams.length })}`
      : t.appName;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(url ? { title: t.appName, text: summary, url } : { title: t.appName, text: summary });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyTextHonest(url ? `${summary}\n${url}` : summary, t.shareCopied);
  };

  splitBtn.onclick = () => runSplit(true);

  copyTeamsBtn.onclick = () => {
    if (!isValidState || !currentOutput || !currentOutput.teams) return;
    const t = T();
    const plain = TeamCore.formatTeamsPlainText(
      currentOutput.teams,
      (idx, size) => `${fmt(t.teamTitle, { n: idx })} (${fmt(t.teamSizeBadge, { n: size })})`,
      numberedToggle.checked
    );
    copyTextHonest(plain);
  };

  exportCsvBtn.onclick = () => {
    if (!isValidState || !currentOutput || !currentOutput.teams) return;
    const t = T();
    const csv = TeamCore.formatTeamsCsv(currentOutput.teams, {
      team: t.csvTeam,
      order: t.csvOrder,
      name: t.csvName,
      seed: t.csvSeed
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `teams-${currentOutput.teams.length}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(t.exportedCsvToast);
  };

  for (const btn of [modeByTeamsBtn, modeBySizeBtn]) {
    btn.onclick = () => {
      hasUserInteracted = true;
      setModeUI(btn.dataset.mode);
      saveSafePrefs();
      if (validateCurrentState()) runSplit(true);
    };
  }

  for (const btn of quickNumBtns) {
    btn.onclick = () => {
      hasUserInteracted = true;
      targetNumInput.value = btn.dataset.num;
      if (validateCurrentState()) runSplit(true);
    };
  }

  function stepNumber(delta) {
    hasUserInteracted = true;
    const members = TeamCore.parseRoster(rosterInput.value);
    const maxVal = Math.max(2, members.length);
    const minVal = currentMode === 'byTeams' ? 2 : 1;
    const cur = /^\d+$/.test(targetNumInput.value.trim()) ? Number(targetNumInput.value.trim()) : minVal;
    const next = Math.min(maxVal, Math.max(minVal, cur + delta));
    targetNumInput.value = String(next);
    if (validateCurrentState()) runSplit(true);
  }

  numDec.onclick = () => stepNumber(-1);
  numInc.onclick = () => stepNumber(1);

  targetNumInput.addEventListener('input', () => {
    hasUserInteracted = true;
    runSplit(true);
  });
  targetNumInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      runSplit(true);
    }
  });

  rosterInput.addEventListener('input', () => {
    hasUserInteracted = true;
    isUsingSample = false;
    rosterBackup = null;
    undoRosterBtn.hidden = true;
    runSplit(true);
  });

  conflictInput.addEventListener('input', () => {
    hasUserInteracted = true;
    runSplit(true);
  });

  loadSampleBtn.onclick = () => {
    hasUserInteracted = true;
    if (!isUsingSample && rosterInput.value.trim()) {
      rosterBackup = {
        text: rosterInput.value,
        conflicts: conflictInput.value,
        targetNum: targetNumInput.value,
        wasSample: false
      };
      undoRosterBtn.hidden = false;
    } else {
      rosterBackup = null;
      undoRosterBtn.hidden = true;
    }
    rosterInput.value = T().sampleRoster;
    conflictInput.value = '';
    isUsingSample = true;
    if (currentMode === 'byTeams') targetNumInput.value = '3';
    runSplit(true);
  };

  clearRosterBtn.onclick = () => {
    if (!rosterInput.value.trim()) return;
    hasUserInteracted = true;
    rosterBackup = {
      text: rosterInput.value,
      conflicts: conflictInput.value,
      targetNum: targetNumInput.value,
      wasSample: isUsingSample
    };
    rosterInput.value = '';
    isUsingSample = false;
    undoRosterBtn.hidden = false;
    validateCurrentState();
  };

  undoRosterBtn.onclick = () => {
    if (!rosterBackup) return;
    rosterInput.value = rosterBackup.text;
    if (typeof rosterBackup.conflicts === 'string') conflictInput.value = rosterBackup.conflicts;
    if (typeof rosterBackup.targetNum === 'string' && rosterBackup.targetNum) targetNumInput.value = rosterBackup.targetNum;
    isUsingSample = rosterBackup.wasSample;
    rosterBackup = null;
    undoRosterBtn.hidden = true;
    runSplit(true);
  };

  numberedToggle.onchange = () => {
    saveSafePrefs();
    renderTeamsBoard();
  };

  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== ' ' || e.repeat) return;
    if (helpDialog && helpDialog.open) return;
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(active.tagName)) return;
    e.preventDefault();
    if (!splitBtn.disabled) runSplit(true);
  });

  loadSafePrefs();
  translate();
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
