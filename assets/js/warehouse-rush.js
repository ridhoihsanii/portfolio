(function () {
  'use strict';

  const words = ['BOX', 'BAG', 'HUB', 'PICK', 'PACK', 'SHIP', 'SORT', 'SCAN', 'LOAD', 'MOVE',
    'DELIVERY', 'PACKAGE', 'WAREHOUSE', 'PICKUP', 'ROUTING', 'SORTING', 'PARCEL', 'DRIVER',
    'STORAGE', 'CARGO', 'SUPPLY', 'ORDER', 'TRACK', 'TRUCK', 'LABEL', 'CLIENT', 'MARKET',
    'ANTERAJA', 'DISTRIBUTION', 'TRANSPORTATION', 'INVENTORY', 'CONSOLIDATION',
    'CROSSDOCKING', 'FULFILLMENT', 'MANAGEMENT', 'OPERATION', 'TRANSACTION'];
  const deadline = 80;
  const levels = [
    [120, 'Elite'], [100, 'Master'], [80, 'Expert'], [60, 'Advanced'],
    [50, 'Proficient'], [40, 'Competent'], [30, 'Intermediate'],
    [20, 'Novice'], [0, 'Beginner']
  ];

  function levelFor(wpm) {
    return levels.find(([minimum]) => wpm >= minimum)[1];
  }
  function countdownAt(elapsed) {
    if (elapsed >= 3000) return null;
    const time = Math.max(0, elapsed);
    const label = time >= 2750 ? 'GO!' : String(3 - Math.floor(time / 1000));
    const progress = label === 'GO!' ? (time - 2750) / 250 :
      (time % 1000) / (label === '1' ? 750 : 1000);
    return { label, scale: .88 + .18 * progress, opacity: Math.min(1, .35 + progress * 5, (1 - progress) * 5) };
  }
  function rankLeaderboard(entries) {
    const seen = new Set();
    return entries.filter(entry => {
      if (!entry || typeof entry.id !== 'string' || !entry.id || seen.has(entry.id) ||
          typeof entry.playerName !== 'string' || !entry.playerName.trim() || entry.playerName.length > 16 ||
          !Number.isFinite(entry.netWpm) || entry.netWpm < 0 ||
          !Number.isFinite(entry.accuracy) || entry.accuracy < 0 || entry.accuracy > 100 ||
          typeof entry.date !== 'string' || !Number.isFinite(Date.parse(entry.date))) return false;
      seen.add(entry.id);
      return true;
    }).sort((a, b) => b.netWpm - a.netWpm || b.accuracy - a.accuracy ||
      Date.parse(a.date) - Date.parse(b.date)).slice(0, 10);
  }
  function parseLeaderboard(raw) {
    if (!raw) return [];
    try {
      const entries = JSON.parse(raw);
      if (!Array.isArray(entries)) throw new Error('Invalid leaderboard format');
      return rankLeaderboard(entries);
    } catch (error) {
      console.warn('Warehouse Rush: invalid leaderboard data.', error);
      return [];
    }
  }

  function createGame(random) {
    const game = {
      state: 'READY', duration: 60, elapsed: 0, sorted: 0,
      correct: 0, incorrect: 0, corrected: 0, parcels: [], stage: 1,
      speedMultiplier: 1, beltTravel: 0, events: [], deck: [], recent: [],
      startedAt: null, lastUpdate: null, intervalAttempts: [0, 0, 0, 0, 0, 0],
      get attempts() { return this.correct + this.incorrect; },
      get accuracy() { return this.attempts ? this.correct / this.attempts * 100 : 100; },
      get rawWpm() { return this.elapsed ? this.attempts * 12 / this.elapsed : 0; },
      get uncorrected() { return this.active ? this.active.typed.filter(item => !item.correct).length : 0; },
      get wpm() { return this.elapsed ? Math.max(0, this.rawWpm - this.uncorrected * 60 / this.elapsed) : 0; },
      get beltOffset() { return this.beltTravel % 36; },
      get active() { return this.parcels[0] || null; },
      get intervals() {
        return this.intervalAttempts.map((count, index) => {
          const errors = this.active ? this.active.typed.filter(item => !item.correct && item.interval === index).length : 0;
          return Math.max(0, count * 1.2 - errors * 6);
        });
      },
      get consistency() {
        const values = this.intervals;
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        if (!mean) return null;
        const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
        return Math.max(0, 100 * (1 - deviation / mean));
      },
      emit(type, text, x, hub) { this.events.push({ type, text, x, hub }); },
      start(now) {
        Object.assign(this, { state: 'PLAYING', duration: 60, elapsed: 0, sorted: 0,
          correct: 0, incorrect: 0, corrected: 0, parcels: [], stage: 1,
          speedMultiplier: 1, beltTravel: 0, events: [], deck: [], recent: [],
          startedAt: now, lastUpdate: now, intervalAttempts: [0, 0, 0, 0, 0, 0] });
        this.spawn();
        this.emit('started', 'TEST STARTED');
      },
      spawn() {
        if (!this.deck.length) {
          this.deck = words.slice();
          for (let i = this.deck.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
          }
        }
        const index = this.deck.findIndex(word => !this.recent.includes(word));
        const word = this.deck.splice(index < 0 ? 0 : index, 1)[0];
        this.recent.push(word);
        if (this.recent.length > 5) this.recent.shift();
        const width = Math.max(210, word.length * 21 + 36);
        this.parcels = [{ word, width, x: 935 - width, hub: ['A', 'B', 'C'][Math.floor(random() * 3)], typed: [] }];
        this.emit('target', word);
      },
      end() {
        if (this.state !== 'PLAYING') return;
        this.elapsed = 60;
        this.state = 'GAME OVER';
        this.emit('over', 'SHIFT COMPLETE');
      },
      type(character, now) {
        if (typeof character !== 'string' || Array.from(character).length !== 1) return;
        this.update(now);
        const parcel = this.active;
        if (this.state !== 'PLAYING' || !parcel) return;
        const index = parcel.typed.length;
        const correct = character.toUpperCase() === parcel.word[index];
        parcel.typed.push({ correct, interval: Math.min(5, Math.floor(this.elapsed / 10)) });
        this.intervalAttempts[Math.min(5, Math.floor(this.elapsed / 10))]++;
        if (!correct) {
          this.incorrect++;
          this.emit('typo', 'TRY AGAIN');
        } else this.correct++;
        if (parcel.typed.length === parcel.word.length && parcel.typed.every(item => item.correct)) {
          this.sorted++;
          this.emit('good', 'SORTED!', parcel.x, parcel.hub);
          this.spawn();
        }
      },
      backspace(now) {
        this.update(now);
        if (this.state !== 'PLAYING' || !this.active || !this.active.typed.length) return;
        if (!this.active.typed.pop().correct) this.corrected++;
      },
      update(now) {
        if (this.state !== 'PLAYING') return;
        const dt = Math.max(0, Math.min(.25, now - this.lastUpdate));
        this.lastUpdate = now;
        this.elapsed = Math.min(60, Math.max(0, now - this.startedAt));
        const stage = Math.min(4, 1 + Math.floor(this.elapsed / 15));
        if (stage > this.stage) { this.stage = stage; this.emit('speed', 'SPEED UP!'); }
        const target = 1 + (this.stage - 1) * .2;
        const previous = this.speedMultiplier;
        this.speedMultiplier = Math.min(target, previous + .05 * dt);
        const distance = 48 * (previous + this.speedMultiplier) / 2 * dt;
        this.beltTravel += distance;
        if (this.active) this.active.x = Math.max(deadline, this.active.x - distance);
        if (this.elapsed >= 60) this.end();
      }
    };
    return game;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createGame, levelFor, rankLeaderboard, parseLeaderboard, countdownAt };
    return;
  }

  const root = document.getElementById('warehouseRush');
  if (!root) return;
  const byId = id => document.getElementById('wr' + id);
  const canvas = byId('Canvas');
  const shell = document.getElementById('wrShell');
  const ctx = canvas.getContext('2d');
  const game = createGame(Math.random);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const ui = {};
  ['Status', 'Sound', 'Wpm', 'Accuracy', 'Raw', 'Time', 'Sorted', 'Difficulty',
    'Overlay', 'Start', 'Typing', 'Focus', 'Backspace', 'Records', 'Announce', 'Results', 'Retry', 'FinalWpm', 'FinalAccuracy',
    'Registration', 'RegistrationForm',
    'Name', 'Countdown', 'RegistrationBoard', 'Leaderboard', 'FullBoard', 'ViewBoard', 'BackResults',
    'BackRegistration', 'BoardRegistration', 'FinalPlayer', 'FinalLevel', 'Placement', 'RetrySave',
    'FinalRaw', 'FinalCorrect', 'FinalIncorrect', 'FinalCorrected', 'FinalWords', 'FinalConsistency',
    'RegistrationStorage', 'ResultsStorage', 'BoardStorage']
    .forEach(name => { ui[name] = byId(name); });
  let audio = null;
  let soundOn = false;
  let lastTime = 0;
  let frame = 0;
  let timer = 0;
  let elapsed = 0;
  let feedback = null;
  let speedNotice = 0;
  let actor = 0;
  let particles = [];
  let flights = [];
  let storageWarned = false;
  let screen = 'registration';
  let playerName = '';
  let leaderboard = [];
  let currentResultId = null;
  let resultSaved = false;
  let pendingSubmission = null;
  let submissionState = 'idle';
  let boardState = 'loading';
  let boardError = '';
  let stopLeaderboard = null;
  const unconfirmedIds = new Set();
  let globalStore = window._firebaseDB && window.firebase && window.WarehouseLeaderboard ?
    window.WarehouseLeaderboard.createStore(window._firebaseDB, window.firebase.database.ServerValue) : null;
  let countdownFrame = 0;
  let countdownEnds = 0;
  let countdownRemaining = 0;
  let storageMessage = '';

  function storageError(error) {
    storageMessage = 'Local storage unavailable. Records will only last for this page session.';
    if (!storageWarned) {
      console.warn('Warehouse Rush: personal records are unavailable.', error);
      storageWarned = true;
    }
  }
  function readNumber(key, fallback) {
    try {
      const raw = localStorage.getItem('warehouseRush.typing60.' + key);
      if (raw === null) return fallback;
      const value = Number(raw);
      return Number.isFinite(value) && value >= 0 && value <= 100000 ? value : fallback;
    } catch (error) { storageError(error); return fallback; }
  }
  function readBest(duration) {
    try {
      const raw = localStorage.getItem('warehouseRush.typing60.result.' + duration);
      if (!raw) return null;
      const result = JSON.parse(raw);
      return result && Number.isFinite(result.wpm) && result.wpm >= 0 &&
        Number.isFinite(result.accuracy) && result.accuracy >= 0 && result.accuracy <= 100 ? result : null;
    } catch (error) { storageError(error); return null; }
  }
  const records = { bestWpm: readNumber('bestWpm', 0), bestAccuracy: readNumber('bestAccuracy', null),
    results: { 60: readBest(60) } };
  if (records.bestAccuracy > 100) records.bestAccuracy = null;
  function save(key, value) {
    try { localStorage.setItem('warehouseRush.typing60.' + key, typeof value === 'object' ? JSON.stringify(value) : String(value)); }
    catch (error) { storageError(error); }
  }
  function saveResult() {
    if (!game.attempts) return;
    if (game.wpm > records.bestWpm) { records.bestWpm = game.wpm; save('bestWpm', records.bestWpm); }
    if (records.bestAccuracy === null || game.accuracy > records.bestAccuracy) {
      records.bestAccuracy = game.accuracy; save('bestAccuracy', records.bestAccuracy);
    }
    const previous = records.results[game.duration];
    if (!previous || game.wpm > previous.wpm || (game.wpm === previous.wpm && game.accuracy > previous.accuracy)) {
      const result = { wpm: game.wpm, accuracy: game.accuracy, rawWpm: game.rawWpm,
        correct: game.correct, incorrect: game.incorrect, corrected: game.corrected,
        uncorrected: game.uncorrected, sorted: game.sorted, elapsed: game.elapsed, intervals: game.intervals };
      records.results[game.duration] = result;
      save('result.' + game.duration, result);
    }
  }
  function recordLeaderboard() {
    if (resultSaved) return;
    resultSaved = true;
    const values = {
      playerName, netWpm: game.wpm, rawWpm: game.rawWpm, accuracy: game.accuracy,
      level: levelFor(game.wpm), correctCharacters: game.correct, incorrectCharacters: game.incorrect,
      correctedTypos: game.corrected, completedWords: game.sorted, duration: game.duration
    };
    if (game.consistency !== null) values.consistency = game.consistency;
    pendingSubmission = globalStore ? globalStore.newResult(values) : values;
    currentResultId = pendingSubmission.id || null;
    if (currentResultId) unconfirmedIds.add(currentResultId);
    submitResult();
  }
  function loadFirebaseScript(url) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error('Firebase SDK request timed out.'));
      }, 12000);
      script.onload = () => { clearTimeout(timer); resolve(); };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error('Firebase SDK could not be loaded.'));
      };
      script.src = url;
      document.head.appendChild(script);
    });
  }
  async function connectGlobalStore() {
    if (globalStore) return;
    if (!window.firebase) await loadFirebaseScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
    if (typeof window.firebase.database !== 'function') {
      await loadFirebaseScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js');
    }
    if (!window.initializePortfolioFirebase || !window.initializePortfolioFirebase()) {
      throw new Error('Firebase is not configured.');
    }
    globalStore = window.WarehouseLeaderboard.createStore(window._firebaseDB, window.firebase.database.ServerValue);
    boardState = 'loading';
    renderBoards();
    subscribeLeaderboard();
  }
  async function submitResult() {
    if (!pendingSubmission || submissionState === 'saving') return;
    let result = pendingSubmission;
    submissionState = 'saving';
    ui.Placement.textContent = 'SAVING YOUR RESULT TO THE GLOBAL LEADERBOARD...';
    sync();
    try {
      await connectGlobalStore();
      if (pendingSubmission !== result) return;
      if (!result.id) {
        result = globalStore.newResult(result);
        pendingSubmission = result;
        currentResultId = result.id;
        unconfirmedIds.add(result.id);
      }
      await globalStore.save(result);
      unconfirmedIds.delete(result.id);
      const entries = await globalStore.getTop();
      if (pendingSubmission !== result) { renderBoards(); return; }
      leaderboard = entries;
      boardState = 'ready';
      submissionState = 'saved';
      renderBoards();
      updatePlacement();
    } catch (error) {
      if (pendingSubmission !== result) return;
      console.warn('Warehouse Rush: unable to confirm global result.', error);
      submissionState = 'error';
      ui.Placement.textContent = 'COULD NOT CONFIRM YOUR GLOBAL RESULT. PLEASE RETRY.';
    }
    sync();
  }
  function updatePlacement() {
    if (submissionState !== 'saved' || boardState !== 'ready') return;
    const rank = leaderboard.findIndex(entry => entry.id === currentResultId) + 1;
    ui.Placement.textContent = rank === 1 ? 'NEW WORLD RECORD! YOU ARE NUMBER 1!' : rank > 1 ?
      `CONGRATULATIONS! YOU ENTERED THE GLOBAL TOP 10! RANK ${rank}.` :
      'GOOD JOB! KEEP PRACTICING TO REACH THE GLOBAL TOP 10!';
  }
  function renderBoards() {
    [ui.RegistrationBoard, ui.FullBoard].forEach(body => {
      body.replaceChildren();
      if (boardState !== 'ready') {
        const row = body.insertRow();
        const cell = row.insertCell();
        cell.colSpan = 5; cell.className = 'wr-empty';
        cell.textContent = boardState === 'loading' ? 'LOADING GLOBAL LEADERBOARD...' : boardError;
        return;
      }
      const visible = leaderboard.filter(entry => !unconfirmedIds.has(entry.id));
      if (!visible.length) {
        const row = body.insertRow();
        const cell = row.insertCell();
        cell.colSpan = 5; cell.className = 'wr-empty';
        cell.textContent = leaderboard.length ? 'WAITING FOR SERVER CONFIRMATION...' : 'NO RESULTS YET. START THE FIRST SHIFT!';
        return;
      }
      visible.forEach((entry, index) => {
        const row = body.insertRow();
        if (submissionState === 'saved' && entry.id === currentResultId) row.className = 'wr-current';
        [String(index + 1), entry.playerName, entry.netWpm.toFixed(1), entry.accuracy.toFixed(1) + '%', levelFor(entry.netWpm)]
          .forEach(value => { row.insertCell().textContent = value; });
      });
    });
  }
  function formatTime(seconds) {
    const total = Math.floor(seconds);
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
  }
  function beep(kind) {
    if (!soundOn) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!audio) audio = new Audio();
      if (audio.state === 'suspended') audio.resume().catch(error => console.warn('Warehouse Rush audio:', error));
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = kind === 'bad' ? 150 : kind === 'speed' ? 620 : 480;
      gain.gain.setValueAtTime(.035, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .12);
      oscillator.connect(gain); gain.connect(audio.destination);
      oscillator.start(); oscillator.stop(audio.currentTime + .12);
    } catch (error) { console.warn('Warehouse Rush audio:', error); }
  }
  function sync() {
    ui.Status.textContent = screen === 'playing' ? 'TEST IN PROGRESS' : screen === 'countdown' ? 'GET READY' : screen === 'results' || screen === 'leaderboard' ? 'TEST COMPLETE' : 'READY';
    const preparing = screen === 'registration' || screen === 'countdown';
    ui.Wpm.textContent = preparing ? '0.0' : game.wpm.toFixed(1);
    ui.Accuracy.textContent = preparing ? '100.0%' : game.accuracy.toFixed(1) + '%';
    ui.Raw.textContent = preparing ? '0.0' : game.rawWpm.toFixed(1);
    ui.Time.textContent = formatTime(preparing ? 60 : Math.ceil(60 - game.elapsed));
    ui.Sorted.textContent = preparing ? 0 : game.sorted;
    ui.Difficulty.textContent = preparing ? 1 : game.stage;
    ui.Typing.disabled = screen !== 'playing' && screen !== 'countdown';
    ui.Focus.disabled = ui.Typing.disabled;
    ui.Backspace.disabled = screen !== 'playing';
    ui.Start.disabled = !ui.Name.value.trim();
    ui.Records.textContent = `BEST NET WPM: ${records.bestWpm.toFixed(1)} · BEST ACCURACY: ${records.bestAccuracy === null ? '—' : records.bestAccuracy.toFixed(1) + '%'}`;
    ui.Overlay.hidden = screen !== 'countdown';
    ui.Registration.hidden = screen !== 'registration';
    ui.Results.hidden = screen !== 'results';
    ui.Leaderboard.hidden = screen !== 'leaderboard';
    ui.RetrySave.hidden = submissionState !== 'error';
    ui.Retry.disabled = submissionState === 'saving';
    ui.BackRegistration.disabled = submissionState === 'saving';
    ui.BoardRegistration.disabled = submissionState === 'saving';
    [ui.RegistrationStorage, ui.ResultsStorage, ui.BoardStorage].forEach(item => { item.textContent = storageMessage; });
    if (screen === 'results') {
      ui.FinalPlayer.textContent = playerName;
      ui.FinalLevel.textContent = levelFor(game.wpm).toUpperCase();
      ui.FinalLevel.dataset.level = levelFor(game.wpm).toLowerCase();
      ui.FinalWpm.textContent = game.wpm.toFixed(1);
      ui.FinalAccuracy.textContent = game.accuracy.toFixed(1) + '%';
      ui.FinalRaw.textContent = game.rawWpm.toFixed(1);
      ui.FinalCorrect.textContent = game.correct;
      ui.FinalIncorrect.textContent = game.incorrect;
      ui.FinalCorrected.textContent = game.corrected;
      ui.FinalWords.textContent = game.sorted;
      ui.FinalConsistency.textContent = game.consistency === null ? '—' : game.consistency.toFixed(1) + '%';
    }
  }
  function events() {
    let ended = false;
    for (const event of game.events.splice(0)) {
      if (event.type === 'started') { scheduleEnd(); continue; }
      if (event.type === 'speed') {
        speedNotice = 1.8;
        ui.Announce.textContent = event.text;
        beep('speed');
        continue;
      }
      if (event.type === 'target') { ui.Announce.textContent = 'Type ' + event.text; continue; }
      if (event.type === 'typo') { beep('bad'); continue; }
      if (event.type === 'over') {
        clearTimeout(timer); timer = 0;
        cancelAnimationFrame(frame); frame = 0;
        screen = 'results';
        saveResult(); recordLeaderboard(); ended = true;
      }
      if (event.type === 'good' || event.type === 'bad') {
        actor = event.type === 'good' ? .7 : -.7;
        if (!reducedMotion.matches) {
          flights.push({ x: event.x, hub: event.hub, good: event.type === 'good', life: .65 });
          for (let i = 0; i < 10; i++) particles.push({ x: event.x, y: 242, vx: (Math.random() - .5) * 120, vy: -Math.random() * 100, life: .7, color: event.type === 'good' ? '#70e9a1' : '#ff7772' });
        }
      }
      feedback = { text: event.text, type: event.type, time: 1.8 };
      ui.Announce.textContent = event.text;
      if (event.type !== 'notice' && event.type !== 'over') beep(event.type);
    }
    sync();
    if (ended && !document.hidden) ui.Retry.focus({ preventScroll: true });
  }
  function scheduleEnd() {
    clearTimeout(timer);
    const remaining = Math.max(0, (game.startedAt + 60 - performance.now() / 1000) * 1000);
    timer = setTimeout(() => {
      game.update(performance.now() / 1000);
      events(); draw();
      if (game.state === 'PLAYING') scheduleEnd();
    }, remaining);
  }
  function start() {
    clearTimeout(timer); timer = 0;
    cancelAnimationFrame(frame); frame = 0;
    screen = 'playing';
    game.start(performance.now() / 1000);
    feedback = null; speedNotice = 0; particles = []; flights = []; actor = 0;
    lastTime = 0;
    beep('good');
    ui.Typing.value = '';
    events();
    draw();
    ui.Typing.focus({ preventScroll: true });
    schedule();
  }
  function countdownTick() {
    countdownFrame = 0;
    if (screen !== 'countdown') return;
    const state = countdownAt(3000 - (countdownEnds - performance.now()));
    if (!state) { start(); return; }
    if (ui.Countdown.textContent !== state.label) {
      ui.Countdown.textContent = state.label;
      ui.Overlay.classList.toggle('wr-go', state.label === 'GO!');
    }
    if (!reducedMotion.matches) {
      ui.Countdown.style.transform = `scale(${state.scale})`;
      ui.Countdown.style.opacity = String(state.opacity);
    } else {
      ui.Countdown.style.transform = '';
      ui.Countdown.style.opacity = '';
    }
    countdownFrame = requestAnimationFrame(countdownTick);
  }
  function beginCountdown() {
    cancelAnimationFrame(countdownFrame); countdownFrame = 0;
    clearTimeout(timer); timer = 0;
    cancelAnimationFrame(frame); frame = 0;
    resultSaved = false;
    currentResultId = null;
    pendingSubmission = null;
    submissionState = 'idle';
    screen = 'countdown';
    ui.Overlay.classList.remove('wr-go');
    countdownEnds = performance.now() + 3000;
    ui.Countdown.textContent = '3';
    ui.Typing.value = '';
    sync();
    ui.Typing.focus({ preventScroll: true });
    countdownTick();
  }
  function registration() {
    cancelAnimationFrame(countdownFrame); countdownFrame = 0;
    screen = 'registration';
    renderBoards(); sync();
    ui.Name.focus({ preventScroll: true });
  }
  function type(character) {
    game.type(character, performance.now() / 1000);
    events();
    draw();
    if (game.state === 'PLAYING') schedule();
  }
  function backspace() {
    game.backspace(performance.now() / 1000);
    events(); draw();
  }
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    ctx.imageSmoothingEnabled = false;
    draw();
  }
  const viewport = window.visualViewport;
  let viewportWidth = window.innerWidth;
  let viewportHeight = window.innerHeight;
  function updateViewport() {
    const width = viewport ? viewport.width : window.innerWidth;
    const height = viewport ? viewport.height : window.innerHeight;
    const typing = document.activeElement === ui.Typing;
    const enteringName = document.activeElement === ui.Name;
    if (Math.abs(window.innerWidth - viewportWidth) > 80) {
      viewportWidth = window.innerWidth;
      viewportHeight = Math.max(window.innerHeight, height);
    } else if (!typing && !enteringName) {
      viewportHeight = Math.max(window.innerHeight, height);
    } else {
      viewportHeight = Math.max(viewportHeight, window.innerHeight, height);
    }
    shell.style.setProperty('--wr-viewport-width', width + 'px');
    shell.style.setProperty('--wr-viewport-height', height + 'px');
    shell.style.setProperty('--wr-viewport-top', (viewport ? viewport.offsetTop : 0) + 'px');
    shell.style.setProperty('--wr-viewport-left', (viewport ? viewport.offsetLeft : 0) + 'px');
    root.classList.toggle('wr-keyboard-open', typing && viewportHeight - height > 120);
    resize();
  }
  function box(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
  function text(value, x, y, color, size, align) {
    ctx.fillStyle = color; ctx.font = `bold ${size}px monospace`;
    ctx.textAlign = align || 'left'; ctx.fillText(value, x, y);
  }
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#192d40';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const parcel = game.active;
    const compact = canvas.getBoundingClientRect().width <= 700 || root.classList.contains('wr-keyboard-open');
    if (compact && parcel) {
      const scale = Math.min(canvas.width / Math.max(480, parcel.width + 60), canvas.height / 125);
      ctx.setTransform(scale, 0, 0, scale, canvas.width / 2 - (parcel.x + parcel.width / 2) * scale, canvas.height / 2 - 237 * scale);
    } else {
      const scale = Math.min(canvas.width / 960, canvas.height / 480);
      ctx.setTransform(scale, 0, 0, scale, (canvas.width - 960 * scale) / 2, (canvas.height - 480 * scale) / 2);
    }
    box(0, 0, 960, 480, '#192d40');
    box(0, 0, 960, 195, '#223b50');
    for (let x = 25; x < 960; x += 155) {
      box(x, 0, 12, 195, '#172b3b'); box(x + 33, 25, 100, 54, '#152c3e');
      box(x + 38, 30, 90, 44, '#345a70'); box(x + 80, 30, 5, 44, '#1a3445');
      box(x + 44, 91, 80, 5, '#a99561'); box(x + 53, 96, 62, 3, '#d6c489');
    }
    box(0, 195, 960, 285, '#45576a');
    for (let y = 206; y < 480; y += 32) for (let x = (y % 64 ? 0 : 32); x < 960; x += 64) box(x, y, 31, 15, '#4d6170');
    box(24, 112, 220, 57, '#0f202e'); box(30, 118, 208, 45, '#d8a149');
    text('SORTING CENTER', 134, 147, '#182a35', 17, 'center');
    for (let i = 0; i < 3; i++) {
      const x = 545 + i * 130;
      box(x, 108, 116, 72, '#0d1d2b'); box(x + 5, 113, 106, 62, ['#296b91', '#9c7228', '#705295'][i]);
      text('HUB ' + 'ABC'[i], x + 58, 150, '#fff', 17, 'center');
      box(x + 15, 180, 86, 45, '#263d4c'); box(x + 25, 186, 66, 32, '#102230');
    }
    for (let i = 0; i <= game.stage; i++) {
      const x = (1000 - i * 210 - (reducedMotion.matches ? 0 : game.beltTravel * .6) % 1000 + 1000) % 1000 - 20;
      box(x, 166, 48, 25, '#9e664e'); box(x + 3, 169, 42, 19, '#d6a177');
      text(['SHIP', 'LOAD', 'PICK', 'SCAN', 'PACK'][i], x + 24, 183, '#172d3e', 9, 'center');
    }
    box(25, 283, 850, 66, '#0c1a28'); box(30, 288, 840, 53, '#8195a3');
    box(30, 294, 840, 34, '#344f62'); box(30, 296, 840, 4, '#aabac2');
    const offset = reducedMotion.matches ? 0 : game.beltOffset;
    ctx.save(); ctx.beginPath(); ctx.rect(30, 300, 840, 28); ctx.clip();
    for (let x = 30 - 36 - offset; x < 870; x += 36) { box(x, 304, 20, 17, '#172d3e'); box(x + 3, 307, 14, 11, '#6d8390'); }
    ctx.restore();
    box(30, 329, 840, 9, '#1a3345');
    for (let x = 62; x < 870; x += 90) {
      ctx.save(); ctx.translate(x, 341);
      ctx.rotate(reducedMotion.matches ? 0 : -game.beltTravel / 8);
      box(-7, -7, 14, 14, '#172d3e'); box(-5, -2, 10, 4, '#aabac2');
      ctx.restore();
    }
    box(deadline, 267, 9, 77, '#f2ba4d');
    text('TYPE HERE', deadline + 5, 257, '#ffd579', 12, 'center');
    const ordered = game.parcels.slice().sort((a, b) => a.x - b.x);
    ordered.forEach((p, index) => {
      const x = p.x, y = 190, active = index === 0;
      box(x - 4, y - 4, p.width + 8, 102, active ? '#91eeb6' : '#122231');
      box(x, y, p.width, 94, '#ce9771');
      box(x + p.width / 2 - 5, y, 10, 94, '#9e664e');
      box(x + 3, y + 3, p.width - 6, 5, '#f0c4a0');
      text('HUB ' + p.hub, x + 12, y + 22, '#172d3e', 15);
      box(x + 8, y + 28, p.width - 16, 45, active ? '#1b3544' : '#273f4a');
      ctx.font = 'bold 34px monospace';
      const charWidth = ctx.measureText('m').width;
      const startX = x + (p.width - p.word.length * charWidth) / 2;
      for (let i = 0; i < p.word.length; i++) {
        const charX = startX + i * charWidth;
        const typed = p.typed[i];
        const cursor = active && i === p.typed.length;
        if (cursor) box(charX - 1, y + 31, charWidth, 39, '#ffd065');
        text(p.word[i], charX, y + 63, cursor ? '#172d3e' : typed ? (typed.correct ? '#82efab' : '#ff8585') : '#f5f8fa', 34);
      }
      if (p.typed.length > p.word.length) text('+' + (p.typed.length - p.word.length), x + p.width - 10, y + 22, '#9d2020', 15, 'right');
      for (let i = 0; i < 10; i++) box(x + 12 + i * 5, y + 79, i % 3 === 0 ? 3 : 2, 10, '#273f4a');
    });
    flights.forEach(flight => {
      const progress = 1 - flight.life / .65;
      const destination = 570 + 'ABC'.indexOf(flight.hub) * 130;
      const x = flight.x + (destination - flight.x) * progress;
      const y = 226 + (flight.good ? -70 : 70) * progress;
      box(x, y, 42, 34, flight.good ? '#e5b184' : '#b56b64');
      box(x + 4, y + 13, 34, 15, '#f8ead2');
      text(flight.hub, x + 21, y + 25, '#182b38', 13, 'center');
    });
    // Operator is drawn from rectangles so the game needs no external sprites.
    const bob = reducedMotion.matches ? 0 : Math.sin(elapsed * 3) * 2;
    const arm = actor > 0 ? -12 : actor < 0 ? 10 : 0;
    box(84, 363 + bob, 76, 11, '#233743');
    box(105, 334 + bob, 17, 34, '#152a38'); box(132, 334 + bob, 17, 34, '#152a38');
    box(97, 292 + bob, 60, 49, '#e58d35'); box(104, 300 + bob, 46, 8, '#ffd263');
    box(86, 301 + bob + arm, 13, 35, '#d98b54'); box(157, 301 + bob - arm, 13, 35, '#d98b54');
    box(105, 263 + bob, 44, 32, '#dc9a66'); box(101, 258 + bob, 52, 13, '#ffcb56');
    box(108, 250 + bob, 37, 10, '#f4b735'); box(135, 277 + bob, 5, 5, '#1b2931');
    box(190, 356, 137, 65, '#1a2e3b'); box(195, 351, 127, 60, '#527181');
    box(206, 360, 105, 40, '#142938'); text('CONTROL', 258, 386, '#89d9de', 14, 'center');
    box(650, 380, 260, 68, '#1b3040');
    text('WORDS COMPLETED', 670, 405, '#a6bdc9', 12);
    text(String(game.sorted).padStart(3, '0'), 670, 432, '#f9c568', 24);
    text('LEFT ' + formatTime(Math.ceil(60 - game.elapsed)), 885, 425, '#d8e6e9', 15, 'right');
    particles.forEach(p => box(p.x, p.y, 6, 6, p.color));
    if (feedback && feedback.time > 0) {
      const y = speedNotice > 0 ? 70 : 24;
      box(305, y, 350, 38, '#0c1c2b');
      text(feedback.text, 480, y + 25, feedback.type === 'bad' ? '#ff8b82' : '#94f3b3', 16, 'center');
    }
    if (speedNotice > 0) {
      const rise = reducedMotion.matches ? 0 : Math.min(7, (1.8 - speedNotice) * 14);
      box(365, 24 - rise, 230, 38, '#0c1c2b');
      text('SPEED UP!', 480, 49 - rise, '#ffd065', 18, 'center');
    }
    if (actor < -.45 && !reducedMotion.matches) {
      ctx.fillStyle = 'rgba(255, 75, 75, .12)'; ctx.fillRect(0, 0, 960, 480);
    }
  }
  function tick(time) {
    frame = 0;
    if (game.state !== 'PLAYING' || document.hidden) return;
    const dt = lastTime ? Math.min((time - lastTime) / 1000, .25) : 0;
    lastTime = time; elapsed += dt;
    game.update(time / 1000);
    if (actor > 0) actor = Math.max(0, actor - dt);
    else actor = Math.min(0, actor + dt);
    if (feedback) feedback.time -= dt;
    speedNotice = Math.max(0, speedNotice - dt);
    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 180 * dt; p.life -= dt; });
    particles = particles.filter(p => p.life > 0);
    flights.forEach(flight => { flight.life -= dt; });
    flights = flights.filter(flight => flight.life > 0);
    events(); draw();
    if (game.state === 'PLAYING') schedule();
  }
  function schedule() { if (!frame && game.state === 'PLAYING' && !document.hidden) frame = requestAnimationFrame(tick); }
  ui.Name.addEventListener('input', sync);
  ui.RegistrationForm.addEventListener('submit', event => {
    event.preventDefault();
    const name = ui.Name.value.trim();
    if (!name) return;
    playerName = name;
    ui.Name.value = name;
    if (!window.matchMedia('(pointer: coarse)').matches && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(error => console.warn('Warehouse Rush fullscreen unavailable:', error));
    }
    beginCountdown();
  });
  ui.Retry.addEventListener('click', beginCountdown);
  ui.RetrySave.addEventListener('click', submitResult);
  ui.ViewBoard.addEventListener('click', () => { screen = 'leaderboard'; renderBoards(); sync(); ui.BackResults.focus({ preventScroll: true }); });
  ui.BackResults.addEventListener('click', () => { screen = 'results'; sync(); ui.ViewBoard.focus({ preventScroll: true }); });
  ui.BackRegistration.addEventListener('click', registration);
  ui.BoardRegistration.addEventListener('click', registration);
  ui.Sound.addEventListener('click', () => {
    soundOn = !soundOn;
    ui.Sound.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
    ui.Sound.setAttribute('aria-pressed', String(soundOn));
    ui.Sound.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
    beep('good');
  });
  ui.Typing.addEventListener('keydown', event => {
    if (screen !== 'playing') {
      if (event.cancelable && (event.key === 'Backspace' || event.key.length === 1)) event.preventDefault();
      return;
    }
    if (screen === 'playing' && event.ctrlKey && ['+', '=', '-', '_', '0'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
    } else if (event.cancelable && event.key === 'Backspace') {
      event.preventDefault(); event.stopPropagation(); backspace();
    } else if (event.cancelable && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
      event.preventDefault(); event.stopPropagation(); type(event.key);
    }
  });
  ui.Typing.addEventListener('beforeinput', event => {
    if (screen !== 'playing') {
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (!event.isComposing && event.inputType === 'deleteContentBackward' && event.cancelable) {
      event.preventDefault();
      backspace();
    }
  });
  ui.Typing.addEventListener('input', event => {
    if (screen !== 'playing') { ui.Typing.value = ''; return; }
    if (event.isComposing) return;
    if (event.inputType === 'deleteContentBackward') { backspace(); return; }
    const characters = ui.Typing.value;
    ui.Typing.value = '';
    for (const character of characters) type(character);
  });
  ui.Typing.addEventListener('paste', event => event.preventDefault());
  ui.Typing.addEventListener('drop', event => event.preventDefault());
  ui.Focus.addEventListener('click', () => ui.Typing.focus({ preventScroll: true }));
  canvas.addEventListener('wheel', event => {
    if (screen === 'playing' && event.ctrlKey) event.preventDefault();
  }, { passive: false });
  ui.Backspace.addEventListener('click', () => {
    backspace();
    if (game.state === 'PLAYING') ui.Typing.focus({ preventScroll: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(frame); frame = 0; lastTime = 0;
      if (screen === 'countdown') {
        countdownRemaining = Math.max(0, countdownEnds - performance.now());
        cancelAnimationFrame(countdownFrame); countdownFrame = 0;
      }
    } else if (screen === 'countdown') {
      countdownEnds = performance.now() + countdownRemaining;
      countdownTick();
    } else if (screen === 'playing') {
      game.update(performance.now() / 1000);
      events(); draw(); schedule();
    } else if (screen === 'results') {
      ui.Retry.focus({ preventScroll: true });
    }
  });
  window.addEventListener('resize', updateViewport);
  if (viewport) {
    viewport.addEventListener('resize', updateViewport);
    viewport.addEventListener('scroll', updateViewport);
  }
  ui.Typing.addEventListener('focus', updateViewport);
  ui.Typing.addEventListener('blur', () => setTimeout(updateViewport, 0));
  function subscribeLeaderboard() {
    if (!globalStore || stopLeaderboard) return;
    stopLeaderboard = globalStore.listen(entries => {
      leaderboard = entries;
      boardState = 'ready';
      renderBoards();
      updatePlacement();
    }, error => {
      console.warn('Warehouse Rush: global leaderboard unavailable.', error);
      boardState = 'error';
      boardError = 'GLOBAL LEADERBOARD UNAVAILABLE. CHECK YOUR CONNECTION.';
      if (submissionState === 'saved') ui.Placement.textContent = 'RESULT SAVED. GLOBAL RANK IS CURRENTLY UNAVAILABLE.';
      renderBoards();
    });
  }
  if (!globalStore) {
    boardState = 'error';
    boardError = 'GLOBAL LEADERBOARD UNAVAILABLE. CHECK YOUR CONNECTION.';
  }
  window.addEventListener('pagehide', () => {
    if (stopLeaderboard) { stopLeaderboard(); stopLeaderboard = null; }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) subscribeLeaderboard(); });
  renderBoards(); sync(); updateViewport(); subscribeLeaderboard();
}());
