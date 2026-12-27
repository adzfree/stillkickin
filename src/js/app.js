import { Router } from './router.js';
import { renderList, renderDetail, renderNotFound, renderFermentBar, renderStartButton } from './views.js';
import { getTrackableIngredients, loadState, saveState, renderTracker, attachTrackerEvents } from './tracker.js';
import { getActiveFerment, startFerment, stopFerment, logTemp, logGravity, markNutrientDone, getProgress, getOverdueNutrients, shareCalendarFile, parseFermentDays } from './ferment.js';
import { getActiveRun, createRun, startRun, advanceStep, previousStep, setAmbientTemp, setCutoffTemp, setPower, addForeshotsMl, addHeadsJar, addSnapshot, startUnattended, completeRun, deleteRun, deleteArchivedRun, getProfile, getAllProfiles, getArchivedRuns, EQUIPMENT_PROFILES } from './distill.js';
import { renderDistillScreen, renderDistillBottom, renderRunsList, renderSetupPage, renderEquipmentChecklist } from './distill-views.js';
import { renderCalculator, attachCalculatorEvents } from './calculator-views.js';
import {
  getSavedRecipes,
  saveRecipeLocally,
  removeSavedRecipe,
  isSetupSaved,
  saveSetupLocally,
  removeSavedSetup,
  downloadBackupFile,
  restoreBackupJson,
  parseRawRecipeText,
} from './library-local.js';

let cloudPromise = null;
function loadCloud() {
  if (!cloudPromise) cloudPromise = import('./library.js');
  return cloudPromise;
}

// ── Wake Lock & Audio Chime helpers (shed UX) ───

let wakeLockSentinel = null;

async function setWakeLock(enable) {
  if (!('wakeLock' in navigator)) return false;
  try {
    if (enable) {
      if (!wakeLockSentinel) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null;
          updateWakeLockButton();
        });
      }
      updateWakeLockButton();
      return true;
    } else if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
      updateWakeLockButton();
    }
  } catch (_) {
    // Ignore wake lock rejection (e.g., low battery / background tab)
  }
  return false;
}

function updateWakeLockButton() {
  const btn = document.getElementById('ds-wakelock-btn');
  if (!btn) return;
  if (!('wakeLock' in navigator)) {
    btn.style.display = 'none';
    return;
  }
  const active = Boolean(wakeLockSentinel);
  btn.textContent = active ? '☀ Awake' : '☀ Wake';
  btn.classList.toggle('ds-nav-btn-active', active);
}

function playTimerChime() {
  try {
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.14, ctx.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.16);
      osc.stop(ctx.currentTime + i * 0.16 + 0.36);
    });
  } catch (_) {
    // Ignore audio errors if blocked
  }
}
import {
  renderLibraryPage,
  renderSetupDetail,
  renderRecipeForm,
  parseRecipeForm,
  renderSetupForm,
  parseSetupForm,
} from './library-views.js';

const router = new Router();
const main = document.getElementById('app-main');
const headerTitle = document.querySelector('.header-title');
const headerBack = document.getElementById('header-back');

function h(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/** Cache built-in recipes once loaded. */
let builtinRecipes = null;
let recipesPromise = null;

function renderNavTabs(active) {
  return `
    <div class="nav-tabs">
      <a href="#/" class="nav-tab ${active === 'washes' ? 'active' : ''}">Washes</a>
      <a href="#/runs" class="nav-tab ${active === 'runs' ? 'active' : ''}">Runs</a>
      <a href="#/calculator" class="nav-tab ${active === 'calc' ? 'active' : ''}">Calc</a>
      <a href="#/library" class="nav-tab ${active === 'library' ? 'active' : ''}">Library</a>
    </div>`;
}

/** Tracker cleanup function — called when navigating away from a detail page. */
let trackerCleanup = null;

function cleanupTracker() {
  if (trackerCleanup) {
    trackerCleanup();
    trackerCleanup = null;
  }
}

function getAllRecipes() {
  const base = builtinRecipes || [];
  const saved = getSavedRecipes();
  const baseIds = new Set(base.map(r => r.id));
  return [...base, ...saved.filter(r => !baseIds.has(r.id))];
}

function loadRecipes() {
  if (builtinRecipes) return Promise.resolve(getAllRecipes());
  if (recipesPromise) return recipesPromise.then(() => getAllRecipes());

  recipesPromise = fetch('/data/recipes.json')
    .then(r => {
      if (!r.ok) throw new Error(`Failed to load recipes: ${r.status}`);
      return r.json();
    })
    .then(data => {
      builtinRecipes = data;
      return getAllRecipes();
    });

  return recipesPromise;
}

function getRecipe(id) {
  return getAllRecipes().find(r => r.id === id) || null;
}

function updateHeader(route, data) {
  if (route === 'detail' && data) {
    headerTitle.textContent = data.name;
    headerBack.classList.remove('hidden');
    headerBack.href = '#/';
  } else if (route === 'distill' && data) {
    headerTitle.textContent = 'Distillation';
    headerBack.classList.remove('hidden');
    headerBack.href = data.washId ? `#/recipe/${data.washId}` : '#/';
  } else {
    headerTitle.textContent = 'StillKickin';
    headerBack.classList.add('hidden');
    headerBack.removeAttribute('href');
  }
}

// ── Route handlers ──────────────────────────────

router.on('/', async () => {
  cleanupTracker();
  try {
    const allRecipes = await loadRecipes();
    updateHeader('list');
    const ferment = getActiveFerment();
    if (ferment) ferment._progress = getProgress(ferment);
    const renderWashes = () => {
      main.innerHTML = renderNavTabs('washes') + renderList(getAllRecipes(), ferment);
    };
    renderWashes();
    const onRemoveClick = (e) => {
      const btn = e.target.closest('[data-action="remove-saved-recipe"]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const recipeId = btn.dataset.recipeId;
      if (recipeId && confirm('Remove this saved recipe from your device?')) {
        removeSavedRecipe(recipeId);
        renderWashes();
      }
    };
    main.addEventListener('click', onRemoveClick);
    trackerCleanup = () => main.removeEventListener('click', onRemoveClick);
    main.classList.add('fade-in');
    main.addEventListener('animationend', () => main.classList.remove('fade-in'), { once: true });
    void allRecipes;
  } catch (e) {
    main.innerHTML = `<div class="empty-state"><h2>Couldn't load recipes</h2><p>${h(e.message)}</p><p>Check your connection and refresh.</p></div>`;
  }
});

router.on('/runs', async () => {
  cleanupTracker();
  updateHeader('list');
  const runs = getArchivedRuns();
  const tabs = renderNavTabs('runs');
  main.innerHTML = tabs + renderRunsList(runs);

  // Handle delete-run clicks + Backup / Restore
  const ac = new AbortController();
  main.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'delete-run') {
      e.preventDefault();
      e.stopPropagation();
      const runId = btn.dataset.runId;
      if (runId && confirm('Delete this run?')) {
        deleteArchivedRun(runId);
        main.innerHTML = tabs + renderRunsList(getArchivedRuns());
      }
      return;
    }

    if (action === 'export-backup') {
      downloadBackupFile();
    }
  }, { signal: ac.signal });

  main.addEventListener('change', async (e) => {
    if (e.target.id !== 'sk-restore-input') return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (!confirm('Restore this backup? Current local ferments, runs, and installed library items will be overwritten.')) {
        e.target.value = '';
        return;
      }
      const count = restoreBackupJson(text);
      alert(`Restored ${count} data section${count === 1 ? '' : 's'}. Reloading StillKickin…`);
      window.location.reload();
    } catch (err) {
      alert('Restore failed: ' + (err?.message || err));
      e.target.value = '';
    }
  }, { signal: ac.signal });

  trackerCleanup = () => ac.abort();

  main.classList.add('fade-in');
  main.addEventListener('animationend', () => main.classList.remove('fade-in'), { once: true });
});

router.on('/recipe/:id', async (params) => {
  cleanupTracker();
  try {
    await loadRecipes();
  } catch (e) {
    updateHeader('detail', null);
    main.innerHTML = `<div class="empty-state"><h2>Couldn't load recipes</h2><p>${h(e.message)}</p><p>Check your connection and refresh.</p></div>`;
    return;
  }
  const recipe = getRecipe(params.id);

  if (!recipe) {
    updateHeader('detail', null);
    main.innerHTML = renderNotFound();
    return;
  }

  updateHeader('detail', recipe);

  const ferment = getActiveFerment();
  const isFermenting = ferment && ferment.recipeId === params.id;

  main.innerHTML = renderDetail(recipe, ferment);
  main.classList.add('fade-in');
  main.addEventListener('animationend', () => main.classList.remove('fade-in'), { once: true });

  // ── Set up tracker or ferment bar ────────────
  const container = document.getElementById('tracker-container');
  if (!container) return;

  if (isFermenting && ferment) {
    // Show ferment dashboard with live countdowns
    const updateFermentBar = () => {
      const current = getActiveFerment();
      if (!current || current.recipeId !== params.id) {
        container.innerHTML = renderStartButton(params.id);
        attachFermentEvents(params.id, recipe);
        return;
      }
      const progress = getProgress(current);
      const overdue = getOverdueNutrients(current);
      container.innerHTML = renderFermentBar(current, progress, overdue, recipe);
      attachFermentEvents(params.id, recipe);
    };

    updateFermentBar();

    // Auto-refresh countdowns every 60s
    const interval = setInterval(updateFermentBar, 60000);
    trackerCleanup = () => clearInterval(interval);
  } else if (!ferment) {
    // No ferment active — show tracker + start button
    const items = getTrackableIngredients(recipe);
    if (items.length > 0) {
      loadState(params.id, items);

      const refreshTracker = (updatedItems) => {
        container.innerHTML = renderTracker(updatedItems) + renderStartButton(params.id);
        // Re-attach tracker events (they're on the old DOM which was replaced)
        attachTrackerEvents(params.id, updatedItems, refreshTracker);
        attachFermentEvents(params.id, recipe);
      };

      refreshTracker(items);
      trackerCleanup = () => {
        if (container._fermentAbort) container._fermentAbort.abort();
      };
    } else {
      container.innerHTML = renderStartButton(params.id);
      attachFermentEvents(params.id, recipe);
      trackerCleanup = () => {};
    }
  } else {
    // Fermenting a different recipe — show tracker only
    const items = getTrackableIngredients(recipe);
    if (items.length > 0) {
      loadState(params.id, items);
      const updateUI = (updatedItems) => {
        container.innerHTML = renderTracker(updatedItems);
      };
      updateUI(items);
      trackerCleanup = attachTrackerEvents(params.id, items, updateUI);
    }
  }
});

// ── Ferment actions ────────────────────────────

// ── Distillation routes ────────────────────────

function attachEquipmentChangeSync() {
  const select = document.getElementById('ds-setup-equipment');
  if (select) {
    select.addEventListener('change', () => {
      const profile = getAllProfiles()[select.value];
      if (!profile) return;
      const checklistEl = document.getElementById('ds-setup-checklist');
      if (checklistEl) checklistEl.innerHTML = renderEquipmentChecklist(profile);
      const cutoffEl = document.getElementById('ds-setup-cutoff');
      if (cutoffEl && profile.defaultCutoffTemp != null) cutoffEl.value = profile.defaultCutoffTemp;
      const powerEl = document.getElementById('ds-setup-power');
      if (powerEl && profile.defaultPowerProfile?.hearts != null) powerEl.value = profile.defaultPowerProfile.hearts;
    });
  }

  const modeSel = document.getElementById('ds-setup-mode');
  const sourceRow = document.getElementById('ds-source-strip-row');
  const sourceSel = document.getElementById('ds-setup-source-strip');
  if (modeSel && sourceRow) {
    modeSel.addEventListener('change', () => {
      sourceRow.classList.toggle('hidden', modeSel.value !== 'spirit');
    });
  }
  if (sourceSel) {
    sourceSel.addEventListener('change', () => {
      const stripRun = getArchivedRuns().find(r => r.id === sourceSel.value);
      if (!stripRun) return;
      const nameInput = document.getElementById('ds-setup-name');
      if (nameInput) nameInput.value = `Low wines: ${stripRun.washName || 'Strip run'}`;
      const volInput = document.getElementById('ds-setup-volume');
      if (volInput && stripRun.phases?.hearts?.totalMl) {
        volInput.value = Math.max(1, Math.round(stripRun.phases.hearts.totalMl / 1000));
      }
    });
  }
}

function applySetupFormToRun(run) {
  const name = document.getElementById('ds-setup-name')?.value?.trim() || run.washName;
  const volume = parseInt(document.getElementById('ds-setup-volume')?.value) || 25;
  const equipment = document.getElementById('ds-setup-equipment')?.value || run.equipment;
  const runMode = document.getElementById('ds-setup-mode')?.value || 'standard';
  const sourceStripRunId = runMode === 'spirit'
    ? (document.getElementById('ds-setup-source-strip')?.value || null)
    : null;
  const ambient = parseFloat(document.getElementById('ds-setup-ambient')?.value) || null;
  const cutoff = parseFloat(document.getElementById('ds-setup-cutoff')?.value) || run.cutoffTemp;
  const power = parseInt(document.getElementById('ds-setup-power')?.value) || run.powerProfile.hearts;

  run.washName = name;
  run.phases.foreshots.targetMl = Math.round((volume / 25) * 100);
  run.equipment = equipment;
  run.runMode = runMode;
  run.sourceStripRunId = sourceStripRunId;
  run.ambientTemp = ambient;
  run.cutoffTemp = cutoff;
  run.powerProfile.hearts = power;
  run._setupSaved = true;
  localStorage.setItem('stillkickin-distill-run', JSON.stringify(run));
}

router.on('/distill/new', () => {
  cleanupTracker();
  try {
    const runs = getArchivedRuns();
    const lastVolume = runs.length > 0 && runs[0].phases?.foreshots?.targetMl
      ? Math.round(runs[0].phases.foreshots.targetMl / 4)
      : 25;
    const run = createRun(null, new Date().toISOString().slice(0, 10), lastVolume, 'digiboil-reflux');
    startRun(run);
    updateHeader('distill');
    headerTitle.textContent = 'Setup';
    headerBack.classList.remove('hidden');
    headerBack.href = '#/runs';
    main.innerHTML = renderSetupPage(run);
    attachEquipmentChangeSync();
    const saveBtn = document.getElementById('ds-setup-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        applySetupFormToRun(run);
        window.location.hash = '#/distill/' + run.id;
      });
    }
  } catch (e) {
    alert('Error creating run: ' + e.message);
  }
});

router.on('/distill/:runId/setup', (params) => {
  cleanupTracker();
  const run = getActiveRun();
  if (!run || run.id !== params.runId) {
    window.location.hash = '#/runs';
    return;
  }
  updateHeader('distill');
  headerTitle.textContent = 'Setup';
  headerBack.classList.remove('hidden');
  headerBack.href = run._setupSaved ? '#/distill/' + run.id : '#/runs';

  main.innerHTML = renderSetupPage(run);
  attachEquipmentChangeSync();

  const saveBtn = document.getElementById('ds-setup-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      applySetupFormToRun(run);
      window.location.hash = '#/distill/' + run.id;
    });
  }
});

router.on('/distill/:runId', async (params) => {
  cleanupTracker();
  let run = getActiveRun();
  if (!run || run.id !== params.runId) {
    // Check archives
    const archived = getArchivedRuns();
    run = archived.find(r => r.id === params.runId);
  }

  if (!run) {
    main.innerHTML = renderNotFound();
    updateHeader('detail', null);
    return;
  }

  // Fix stale data: old code could save currentStep past array end
  const profile = getProfile(run);
  if (run.currentStep >= profile.steps.length) {
    run.currentStep = profile.steps.length - 1;
    // Update the correct storage key
    const active = getActiveRun();
    if (active && active.id === run.id) {
      localStorage.setItem('stillkickin-distill-run', JSON.stringify(run));
    } else {
      const archived = getArchivedRuns();
      const idx = archived.findIndex(r => r.id === run.id);
      if (idx !== -1) {
        archived[idx] = run;
        localStorage.setItem('stillkickin-distill-runs', JSON.stringify(archived));
      }
    }
  }

  updateHeader('distill', run);
  headerTitle.textContent = 'Distillation';
  headerBack.classList.remove('hidden');
  headerBack.href = run.finishedAt ? '#/runs' : (run.washId ? `#/recipe/${run.washId}` : '#/');

  const render = () => {
    main.innerHTML = renderDistillScreen(run);
    const bottom = document.getElementById('distill-bottom');
    if (bottom) {
      bottom.innerHTML = renderDistillBottom(run);
      attachDistillEvents(run);
    }
  };

  render();
  updateWakeLockButton();

  // Refresh unattended timer & release wake lock on route exit
  let timerInterval = null;
  if (run.unattendedStartedAt) {
    timerInterval = setInterval(() => {
      const el = document.getElementById('ds-running-time');
      if (el) {
        const elapsed = Date.now() - new Date(run.unattendedStartedAt).getTime();
        const h = Math.floor(elapsed / 3600000);
        const m = Math.floor((elapsed % 3600000) / 60000);
        const s = Math.floor((elapsed % 60000) / 1000);
        el.textContent = `Running: ${h}h ${m}m ${s}s`;
      }
    }, 1000);
  }
  trackerCleanup = () => {
    if (timerInterval) clearInterval(timerInterval);
    setWakeLock(false);
  };
});

// ── Calculator route ───────────────────────────

router.on('/calculator', () => {
  cleanupTracker();
  updateHeader('list');
  headerTitle.textContent = 'Calculator';
  headerBack.classList.add('hidden');
  headerBack.removeAttribute('href');

  const tabs = renderNavTabs('calc');
  main.innerHTML = tabs + renderCalculator();
  attachCalculatorEvents();

  main.classList.add('fade-in');
  main.addEventListener('animationend', () => main.classList.remove('fade-in'), { once: true });
});

// ── Community Library routes ───────────────────

const libraryState = {
  activeTab: 'recipes',
  recipes: [],
  setups: [],
  query: '',
  stillTypeFilter: '',
  loaded: false,
};

router.on('/library', async () => {
  cleanupTracker();
  updateHeader('list');
  headerTitle.textContent = 'Library';

  let loading = !libraryState.loaded;
  let offlineError = '';
  let user = null;
  let cloud = null;
  let unsubAuth = () => {};
  const ac = new AbortController();

  const render = () => {
    main.innerHTML = renderNavTabs('library') + renderLibraryPage({
      activeTab: libraryState.activeTab,
      user,
      builtinRecipes: builtinRecipes || [],
      builtinSetups: Object.values(EQUIPMENT_PROFILES),
      recipes: libraryState.recipes,
      setups: libraryState.setups,
      loading,
      offlineError,
      query: libraryState.query,
      stillTypeFilter: libraryState.stillTypeFilter,
    });
  };

  const refreshData = async () => {
    loading = true;
    offlineError = '';
    try {
      await loadRecipes();
    } catch (_) {
      // Built-in recipes failed to load; continue with Firestore fetch
    }
    render();
    try {
      cloud = await loadCloud();
      user = cloud.getCurrentUser();
      unsubAuth();
      unsubAuth = cloud.onAuthChange((nextUser) => {
        user = nextUser;
        if (!ac.signal.aborted) render();
      });
      const [r, s] = await Promise.all([
        cloud.fetchCommunityRecipes(),
        cloud.fetchCommunitySetups(),
      ]);
      libraryState.recipes = r;
      libraryState.setups = s;
      libraryState.loaded = true;
    } catch (err) {
      offlineError = err?.message || 'Unable to connect';
    } finally {
      loading = false;
      if (!ac.signal.aborted) render();
    }
  };

  main.addEventListener('input', (e) => {
    if (e.target.id === 'lib-search') {
      libraryState.query = e.target.value;
      render();
      const input = document.getElementById('lib-search');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }
  }, { signal: ac.signal });

  main.addEventListener('change', (e) => {
    if (e.target.id === 'lib-still-type') {
      libraryState.stillTypeFilter = e.target.value;
      render();
    }
  }, { signal: ac.signal });

  main.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'lib-tab') {
      libraryState.activeTab = btn.dataset.tab === 'setups' ? 'setups' : 'recipes';
      render();
      return;
    }

    if (action === 'lib-signin') {
      try {
        cloud = cloud || await loadCloud();
        await cloud.signInWithGoogle();
      } catch (err) {
        if (err?.code !== 'auth/popup-closed-by-user') {
          alert('Sign-in failed: ' + (err?.message || err));
        }
      }
      return;
    }

    if (action === 'lib-signout') {
      cloud = cloud || await loadCloud();
      await cloud.signOutUser();
      return;
    }

    if (action === 'lib-save-recipe') {
      const item = libraryState.recipes.find(r => r.id === btn.dataset.id);
      if (item) {
        saveRecipeLocally(item);
        render();
      }
      return;
    }

    if (action === 'lib-remove-recipe') {
      removeSavedRecipe(btn.dataset.id);
      render();
      return;
    }

    if (action === 'lib-delete-recipe') {
      const id = btn.dataset.id;
      if (!id || !confirm('Delete this recipe from the public library?')) return;
      try {
        cloud = cloud || await loadCloud();
        await cloud.deleteCommunityRecipe(id);
        libraryState.recipes = libraryState.recipes.filter(r => r.id !== id);
        render();
      } catch (err) {
        alert('Could not delete recipe: ' + (err?.message || err));
      }
      return;
    }

    if (action === 'lib-save-setup') {
      const item = libraryState.setups.find(s => s.id === btn.dataset.id);
      if (item) {
        saveSetupLocally(item);
        render();
      }
      return;
    }

    if (action === 'lib-remove-setup') {
      removeSavedSetup(btn.dataset.id);
      render();
      return;
    }

    if (action === 'lib-delete-setup') {
      const id = btn.dataset.id;
      if (!id || !confirm('Delete this setup from the public library?')) return;
      try {
        cloud = cloud || await loadCloud();
        await cloud.deleteCommunitySetup(id);
        libraryState.setups = libraryState.setups.filter(s => s.id !== id);
        render();
      } catch (err) {
        alert('Could not delete setup: ' + (err?.message || err));
      }
      return;
    }
  }, { signal: ac.signal });

  trackerCleanup = () => {
    ac.abort();
    unsubAuth();
  };

  render();
  await refreshData();
});

async function mountRecipeEditor(existing, { isFork = false } = {}) {
  cleanupTracker();
  const isEdit = Boolean(existing) && !isFork;
  headerTitle.textContent = isEdit ? 'Edit Recipe' : isFork ? 'Copy Recipe' : 'Add Recipe';
  headerBack.classList.remove('hidden');
  headerBack.href = '#/library';

  const cloud = await loadCloud();
  if (!cloud.getCurrentUser()) {
    main.innerHTML = `
      <div class="empty-state">
        <h2>Sign in required</h2>
        <p>Sign in with Google on the Library tab to add or edit recipes.</p>
        <p><a href="#/library" class="ds-show-form">← Back to Library</a></p>
      </div>`;
    return;
  }

  main.innerHTML = renderRecipeForm(existing, { isFork });
  const form = document.getElementById('lib-recipe-form');
  const errEl = document.getElementById('lib-form-error');
  const submitBtn = document.getElementById('lib-submit-btn');

  // Wire Paste-a-Recipe auto-fill parser
  const parseBtn = document.getElementById('rf-parse-btn');
  if (parseBtn) {
    parseBtn.addEventListener('click', () => {
      const raw = document.getElementById('rf-raw-paste')?.value || '';
      try {
        const parsed = parseRawRecipeText(raw);
        if (parsed.name) form.querySelector('#rf-name').value = parsed.name;
        if (parsed.description) form.querySelector('#rf-desc').value = parsed.description;
        if (parsed.targetVolume) form.querySelector('#rf-vol').value = parsed.targetVolume;
        if (parsed.estimatedAbv) form.querySelector('#rf-abv').value = parsed.estimatedAbv;
        if (parsed.fermentationTime) form.querySelector('#rf-time').value = parsed.fermentationTime;
        if (parsed.fermentationTemp) form.querySelector('#rf-temp').value = parsed.fermentationTemp;
        if (parsed.ingredients.length) {
          form.querySelector('#rf-ingredients').value = parsed.ingredients
            .map(i => [i.name, i.amount].filter(Boolean).join(' | '))
            .join('\n');
        }
        if (parsed.instructions.length) {
          form.querySelector('#rf-instructions').value = parsed.instructions
            .map(s => [s.title, s.detail].filter(Boolean).join(' | '))
            .join('\n');
        }
        if (parsed.tips.length) {
          form.querySelector('#rf-tips').value = parsed.tips.join('\n');
        }
        errEl.classList.add('hidden');
      } catch (err) {
        errEl.textContent = err?.message || 'Could not parse recipe text.';
        errEl.classList.remove('hidden');
      }
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = isEdit ? 'Saving…' : 'Publishing…';
    try {
      const data = parseRecipeForm(form);
      if (isEdit) {
        await cloud.updateCommunityRecipe(existing.id, data);
      } else {
        const created = await cloud.createCommunityRecipe(data);
        saveRecipeLocally(created);
      }
      libraryState.activeTab = 'recipes';
      libraryState.loaded = false;
      window.location.hash = '#/library';
    } catch (err) {
      errEl.textContent = err?.message || 'Failed to save recipe.';
      errEl.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? 'Save changes' : 'Publish to library';
    }
  });
}

router.on('/setup/:id', async (params) => {
  cleanupTracker();
  headerTitle.textContent = 'Equipment Setup';
  headerBack.classList.remove('hidden');
  headerBack.href = '#/library';

  const id = params.id;
  const isBuiltin = Boolean(EQUIPMENT_PROFILES[id]);
  let setup = getAllProfiles()[id] || libraryState.setups.find(s => s.id === id) || null;
  let cloud = null;

  if (!setup) {
    main.innerHTML = `<div class="empty-state"><p>Loading setup…</p></div>`;
    try {
      cloud = await loadCloud();
      setup = await cloud.fetchCommunitySetup(id);
    } catch (err) {
      main.innerHTML = `<div class="empty-state"><h2>Could not load setup</h2><p>${h(err?.message || err)}</p></div>`;
      return;
    }
  }

  if (!setup) {
    main.innerHTML = renderNotFound();
    return;
  }

  headerTitle.textContent = setup.name;
  const ac = new AbortController();
  let user = null;
  let unsubAuth = () => {};

  const render = () => {
    const installed = isBuiltin || isSetupSaved(id);
    main.innerHTML = renderSetupDetail(setup, { user, installed, isBuiltin });
  };

  render();

  // Lazy-attach auth state so Edit/Delete/Copy buttons appear if signed in
  loadCloud().then((c) => {
    if (ac.signal.aborted) return;
    cloud = c;
    user = c.getCurrentUser();
    render();
    unsubAuth = c.onAuthChange((nextUser) => {
      user = nextUser;
      if (!ac.signal.aborted) render();
    });
  }).catch(() => {});

  main.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'setup-install') {
      saveSetupLocally(setup);
      render();
      return;
    }

    if (action === 'setup-uninstall') {
      removeSavedSetup(id);
      render();
      return;
    }

    if (action === 'setup-start-run') {
      const runs = getArchivedRuns();
      const lastVolume = runs.length > 0 && runs[0].phases?.foreshots?.targetMl
        ? Math.round(runs[0].phases.foreshots.targetMl / 4)
        : 25;
      const run = createRun(null, new Date().toISOString().slice(0, 10), lastVolume, id);
      startRun(run);
      window.location.hash = '#/distill/' + run.id + '/setup';
      return;
    }

    if (action === 'setup-delete') {
      if (!confirm('Delete this setup from the public library?')) return;
      try {
        cloud = cloud || await loadCloud();
        await cloud.deleteCommunitySetup(id);
        removeSavedSetup(id);
        libraryState.setups = libraryState.setups.filter(s => s.id !== id);
        window.location.hash = '#/library';
      } catch (err) {
        alert('Could not delete setup: ' + (err?.message || err));
      }
    }
  }, { signal: ac.signal });

  trackerCleanup = () => {
    ac.abort();
    unsubAuth();
  };
});

router.on('/library/recipe/new', () => {
  mountRecipeEditor(null);
});

router.on('/library/recipe/:id/fork', async (params) => {
  cleanupTracker();
  main.innerHTML = `<div class="empty-state"><p>Loading recipe…</p></div>`;
  try {
    await loadRecipes();
    let source = getRecipe(params.id) || libraryState.recipes.find(r => r.id === params.id);
    if (!source) {
      const cloud = await loadCloud();
      source = await cloud.fetchCommunityRecipe(params.id);
    }
    if (!source) { main.innerHTML = renderNotFound(); return; }
    mountRecipeEditor(source, { isFork: true });
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><h2>Could not load recipe</h2><p>${h(err?.message || err)}</p></div>`;
  }
});

router.on('/library/recipe/:id/edit', async (params) => {
  cleanupTracker();
  main.innerHTML = `<div class="empty-state"><p>Loading recipe…</p></div>`;
  try {
    const cloud = await loadCloud();
    const existing = await cloud.fetchCommunityRecipe(params.id);
    if (!existing) {
      main.innerHTML = renderNotFound();
      return;
    }
    mountRecipeEditor(existing);
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><h2>Could not load recipe</h2><p>${h(err?.message || err)}</p></div>`;
  }
});

async function mountSetupEditor(existing, { isFork = false } = {}) {
  cleanupTracker();
  const isEdit = Boolean(existing) && !isFork;
  headerTitle.textContent = isEdit ? 'Edit Setup' : isFork ? 'Copy Setup' : 'Add Setup';
  headerBack.classList.remove('hidden');
  headerBack.href = '#/library';

  const cloud = await loadCloud();
  if (!cloud.getCurrentUser()) {
    main.innerHTML = `
      <div class="empty-state">
        <h2>Sign in required</h2>
        <p>Sign in with Google on the Library tab to add or edit setups.</p>
        <p><a href="#/library" class="ds-show-form">← Back to Library</a></p>
      </div>`;
    return;
  }

  main.innerHTML = renderSetupForm(existing, { isFork });
  const form = document.getElementById('lib-setup-form');
  const errEl = document.getElementById('lib-form-error');
  const submitBtn = document.getElementById('lib-submit-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = isEdit ? 'Saving…' : 'Publishing…';
    try {
      const data = parseSetupForm(form);
      if (isEdit) {
        await cloud.updateCommunitySetup(existing.id, data);
      } else {
        const created = await cloud.createCommunitySetup(data);
        saveSetupLocally(created);
      }
      libraryState.activeTab = 'setups';
      libraryState.loaded = false;
      window.location.hash = '#/library';
    } catch (err) {
      errEl.textContent = err?.message || 'Failed to save setup.';
      errEl.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = isEdit ? 'Save changes' : 'Publish to library';
    }
  });
}

router.on('/library/setup/new', () => {
  mountSetupEditor(null);
});

router.on('/library/setup/:id/fork', async (params) => {
  cleanupTracker();
  main.innerHTML = `<div class="empty-state"><p>Loading setup…</p></div>`;
  try {
    let source = getAllProfiles()[params.id] || libraryState.setups.find(s => s.id === params.id);
    if (!source) {
      const cloud = await loadCloud();
      source = await cloud.fetchCommunitySetup(params.id);
    }
    if (!source) { main.innerHTML = renderNotFound(); return; }
    mountSetupEditor(source, { isFork: true });
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><h2>Could not load setup</h2><p>${h(err?.message || err)}</p></div>`;
  }
});

router.on('/library/setup/:id/edit', async (params) => {
  cleanupTracker();
  main.innerHTML = `<div class="empty-state"><p>Loading setup…</p></div>`;
  try {
    const cloud = await loadCloud();
    const existing = await cloud.fetchCommunitySetup(params.id);
    if (!existing) {
      main.innerHTML = renderNotFound();
      return;
    }
    mountSetupEditor(existing);
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><h2>Could not load setup</h2><p>${h(err?.message || err)}</p></div>`;
  }
});

// ── Distillation actions ────────────────────────

function attachDistillEvents(run) {
  const screen = document.getElementById('distill-screen');
  if (!screen) return;

  // Abort old listener
  if (screen._distillAbort) screen._distillAbort.abort();
  const ac = new AbortController();
  screen._distillAbort = ac;

  screen.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    const refresh = () => {
      main.innerHTML = renderDistillScreen(run);
      const bottom = document.getElementById('distill-bottom');
      if (bottom) bottom.innerHTML = renderDistillBottom(run);
      attachDistillEvents(run);
    };

    if (action === 'advance-step') {
      advanceStep(run);
      const profile = getProfile(run);
      if (profile.steps[run.currentStep]?.unattended) {
        startUnattended(run);
      }
      refresh();
      updateWakeLockButton();
    }

    if (action === 'previous-step') {
      previousStep(run);
      refresh();
    }

    if (action === 'save-ambient') {
      const input = document.getElementById('ds-ambient');
      if (input) setAmbientTemp(run, parseFloat(input.value) || null);
    }

    if (action === 'save-power') {
      const input = document.getElementById('ds-power');
      if (input) setPower(run, 'hearts', parseInt(input.value) || 35);
    }

    if (action === 'save-cutoff') {
      const input = document.getElementById('ds-cutoff');
      if (input) setCutoffTemp(run, parseFloat(input.value) || 78.8);
    }

    if (action === 'foreshots-add') {
      addForeshotsMl(run, parseInt(btn.dataset.ml) || 0);
      refresh();
    }

    if (action === 'heads-add') {
      const ml = parseInt(btn.dataset.ml) || 0;
      const jars = run.phases.heads.jars;
      if (jars.length === 0) {
        addHeadsJar(run, ml);
      } else {
        const last = jars[jars.length - 1];
        last.ml += ml;
        localStorage.setItem('stillkickin-distill-run', JSON.stringify(run));
      }
      refresh();
    }

    if (action === 'heads-new-jar') {
      addHeadsJar(run, 0);
      refresh();
    }

    if (action === 'snapshot') {
      const temp = prompt('Column-top temp (°C):');
      if (temp === null) return;
      const power = prompt('Voltage controller (%):', run.powerProfile.hearts || '');
      if (power === null) return;
      const plates = prompt('Plates (stable / flooding / dry):', 'stable');
      addSnapshot(run, {
        temp: parseFloat(temp) || null,
        power: parseInt(power) || null,
        plates: plates || null,
      });
      refresh();
    }

    if (action === 'edit-setup') {
      window.location.hash = '#/distill/' + run.id + '/setup';
    }

    if (action === 'toggle-wakelock') {
      setWakeLock(!wakeLockSentinel);
    }

    if (action === 'start-timer') {
      const timerEl = document.getElementById('ds-timer');
      if (!timerEl) return;
      const display = timerEl.querySelector('.ds-timer-display');
      const btn = timerEl.querySelector('.ds-timer-btn');
      if (!display || !btn) return;

      // If already running, reset
      if (timerEl._timerId) {
        clearInterval(timerEl._timerId);
        timerEl._timerId = null;
        display.textContent = '00:00';
        btn.textContent = '▶ Start timer';
        return;
      }

      const profile = getProfile(run);
      const step = profile.steps[run.currentStep];
      const targetSec = (step?.timerMinutes || 15) * 60;
      let chimed = false;
      const start = Date.now();
      btn.textContent = '↺ Reset';
      const tick = () => {
        const elapsed = Math.floor((Date.now() - start) / 1000);
        const m = Math.floor(elapsed / 60);
        const s = elapsed % 60;
        display.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        if (!chimed && targetSec > 0 && elapsed >= targetSec) {
          chimed = true;
          playTimerChime();
          display.textContent += ' ✓';
        }
      };
      tick();
      timerEl._timerId = setInterval(tick, 1000);
    }

    if (action === 'complete-run') {
      advanceStep(run);
      refresh();
    }

    if (action === 'save-postrun') {
      const heartsMl = parseInt(document.getElementById('ds-hearts-ml')?.value) || null;
      const cutoffActual = parseFloat(document.getElementById('ds-cutoff-actual')?.value) || null;
      const cutoffClean = document.getElementById('ds-cutoff-clean')?.value || null;
      const quality = document.getElementById('ds-quality')?.value || null;
      const powerActual = parseInt(document.getElementById('ds-power-actual')?.value) || null;
      const note = document.getElementById('ds-notes')?.value || '';

      completeRun(run, { heartsMl, cutoffActual, cutoffClean, quality, powerActual, note });
      refresh();
    }
  }, { signal: ac.signal });

  // Auto-save on change for inputs
  screen.addEventListener('change', (e) => {
    const input = e.target.closest('[data-action]');
    if (!input) return;
    const action = input.dataset.action;
    const value = parseFloat(input.value);
    if (isNaN(value)) return;

    if (action === 'save-ambient') setAmbientTemp(run, value);
    if (action === 'save-power') setPower(run, 'hearts', Math.round(value));
    if (action === 'save-cutoff') setCutoffTemp(run, value);
  }, { signal: ac.signal });
}

// ── Ferment actions ────────────────────────────

async function confirmAndStartFerment(recipe, initialTemp, initialOG, startDate) {
  const existing = getActiveFerment();
  let proceed = true;

  if (existing) {
    proceed = confirm(
      `You have an active ferment for "${existing.recipeName}".\n\n` +
      `Start a new ferment for "${recipe.name}" and stop the current one?`
    );
  }

  if (!proceed) return;

  const state = startFerment(recipe, startDate);

  // Log initial temp if provided
  if (initialTemp != null && !isNaN(initialTemp)) {
    logTemp(initialTemp);
    localStorage.setItem('stillkickin-last-temp', initialTemp);
  }

  // Log initial gravity if provided
  if (initialOG != null && !isNaN(initialOG)) {
    logGravity('og', initialOG);
  }

  // Offer calendar integration
  const addCal = confirm(
    'Ferment started!\n\nAdd nutrient reminders and finish date to your calendar?'
  );

  if (addCal) {
    await shareCalendarFile(state);
  }

  // Re-render the current page with ferment bar
  window.location.reload();
}

function attachFermentEvents(recipeId, recipe) {
  const container = document.getElementById('tracker-container');
  if (!container) return;

  // Use AbortController to remove old handler without cloning
  if (container._fermentAbort) {
    container._fermentAbort.abort();
  }
  const ac = new AbortController();
  container._fermentAbort = ac;

  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;

    if (action === 'show-start-form') {
      const form = document.getElementById('fm-start-form');
      const startBtn = container.querySelector('.fm-start');
      if (form && startBtn) {
        form.classList.remove('hidden');
        startBtn.classList.add('hidden');
        // Default date to today
        const dateInput = document.getElementById('fm-start-date');
        if (dateInput && !dateInput.value) {
          dateInput.value = new Date().toISOString().slice(0, 10);
        }
        // Pre-fill with last used temperature
        const tempInput = document.getElementById('fm-start-temp');
        if (tempInput) {
          const lastTemp = localStorage.getItem('stillkickin-last-temp');
          if (lastTemp) tempInput.value = lastTemp;
        }
        // Calculate and show estimated finish
        const estimateEl = document.getElementById('fm-start-estimate');
        if (estimateEl && recipe) {
        const days = parseFermentDays(recipe.fermentationTime);
          const startDate = dateInput?.value ? new Date(dateInput.value + 'T00:00:00') : new Date();
          const finish = new Date(startDate);
          finish.setDate(finish.getDate() + days.upper);
          const finishStr = finish.toLocaleDateString('en-GB', {
            weekday: 'short', month: 'short', day: 'numeric',
          });
          estimateEl.textContent = `Est. finish: ${finishStr} (${days.lower}-${days.upper} days)`;
        }
        // Focus the temp input
        setTimeout(() => document.getElementById('fm-start-temp')?.focus(), 50);
      }
      return;
    }

    if (action === 'hide-start-form') {
      const form = document.getElementById('fm-start-form');
      const startBtn = container.querySelector('.fm-start');
      if (form && startBtn) {
        form.classList.add('hidden');
        startBtn.classList.remove('hidden');
      }
      return;
    }

    if (action === 'start-ferment') {
      const input = document.getElementById('fm-start-temp');
      const ogInput = document.getElementById('fm-start-og');
      const dateInput = document.getElementById('fm-start-date');
      const temp = input ? parseFloat(input.value) : null;
      const og = ogInput ? parseFloat(ogInput.value) : null;
      const startDate = dateInput?.value || null;
      if (input && (isNaN(temp) || temp < 0 || temp > 40)) {
        input.style.borderColor = 'var(--color-secondary)';
        return;
      }
      await confirmAndStartFerment(recipe, temp, og, startDate);
    }

    if (action === 'stop-ferment') {
      const sure = confirm(`Stop the ferment for "${recipe.name}"?`);
      if (!sure) return;
      stopFerment();
      window.location.reload();
    }

    if (action === 'start-distill') {
      const ferment = getActiveFerment();
      if (!ferment) return;
      const washVolume = parseInt(recipe.targetVolume) || 25;
      const profiles = Object.values(getAllProfiles());
      const preferred = recipe.recommendedStillType
        ? profiles.find(p => p.context?.stillType === recipe.recommendedStillType)
        : null;
      const chosenId = preferred?.id || profiles[0]?.id || 'digiboil-reflux';
      const run = createRun(ferment.recipeId, ferment.recipeName, washVolume, chosenId);
      startRun(run);
      window.location.hash = '#/distill/' + run.id + '/setup';
    }

    if (action === 'nutrient-done') {
      const index = parseInt(btn.dataset.index);
      if (isNaN(index)) return;
      markNutrientDone(index);
      const ferment = getActiveFerment();
      if (ferment && ferment.recipeId === recipeId) {
        const progress = getProgress(ferment);
        const overdue = getOverdueNutrients(ferment);
        container.innerHTML = renderFermentBar(ferment, progress, overdue, recipe);
        attachFermentEvents(recipeId, recipe);
      }
    }
  }, { signal: ac.signal });

  // Auto-save temp and FG on change — no button needed
  container.addEventListener('change', (e) => {
    const input = e.target.closest('.fm-auto-save');
    if (!input) return;
    const action = input.dataset.action;
    const value = parseFloat(input.value);
    if (isNaN(value)) return;

    const ferment = getActiveFerment();
    if (!ferment || ferment.recipeId !== recipeId) return;

    if (action === 'save-temp' && value >= 0 && value <= 40) {
      logTemp(value);
    }
    if (action === 'save-fg' && value >= 0.980 && value <= 1.200) {
      logGravity('fg', value);
    }

    const progress = getProgress(ferment);
    const overdue = getOverdueNutrients(ferment);
    container.innerHTML = renderFermentBar(ferment, progress, overdue, recipe);
    attachFermentEvents(recipeId, recipe);
  }, { signal: ac.signal });
}

// ── Boot ────────────────────────────────────────

router.start();

// Register service worker for offline support + automatic update pickup
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          reg.update().catch(() => {});
        }
      });
    }).catch((err) => {
      // Offline support is the point of this app. A registration failure
      // means the user silently loses it, so say so out loud.
      console.error('Service worker registration failed:', err);
    });
  });
}
