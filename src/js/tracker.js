/**
 * Tracker — bulk ingredient counter for recipe pages.
 *
 * Scans recipe ingredients for anything measured in kg or L
 * (with a target ≥ 2 units) and renders a sticky counter bar.
 * State persists in sessionStorage keyed by recipe ID.
 */

const MIN_TRACKABLE = 2; // minimum target amount to get a counter

// ── Parsing ─────────────────────────────────────

/**
 * Try to extract { value, unit } from an ingredient amount string.
 * Handles: "7.0 kg", "8 kg", "to 25 L total", "3 L", "3 kg"
 * Returns null for non-trackable amounts (g, tsp, sachets, etc.).
 */
function parseAmount(amount) {
  const match = amount.match(/(\d+(?:\.\d+)?)\s*(kg|L)/i);
  if (!match) return null;
  return {
    value: parseFloat(match[1]),
    unit: match[2].toLowerCase() === 'l' ? 'L' : 'kg',
  };
}

/**
 * Return trackable ingredients from a recipe — bulk items
 * with a target value ≥ MIN_TRACKABLE.
 */
export function getTrackableIngredients(recipe) {
  const items = [];
  for (const ing of recipe.ingredients) {
    const parsed = parseAmount(ing.amount);
    if (!parsed) continue;
    if (parsed.value < MIN_TRACKABLE) continue;
    items.push({
      id: slug(ing.name, parsed.value, parsed.unit),
      name: ing.name,
      target: parsed.value,
      unit: parsed.unit,
      step: parsed.unit === 'L' ? 1 : 1,       // +1 increments always
      stepLarge: parsed.unit === 'L' ? 5 : null, // +5 for litres only
      count: 0,
    });
  }
  return items;
}

function slug(name, target, unit) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') + '-' + target + '-' + unit;
}

// ── State management ────────────────────────────

function storageKey(recipeId) {
  return 'stillkickin-tracker-' + recipeId;
}

export function loadState(recipeId, items) {
  try {
    const raw = sessionStorage.getItem(storageKey(recipeId));
    if (raw) {
      const saved = JSON.parse(raw);
      // Merge saved counts into parsed items
      for (const item of items) {
        if (saved[item.id] !== undefined) {
          item.count = saved[item.id];
        }
      }
    }
  } catch (_) { /* ignore corrupt storage */ }
  return items;
}

export function saveState(recipeId, items) {
  const data = {};
  for (const item of items) {
    data[item.id] = item.count;
  }
  try {
    sessionStorage.setItem(storageKey(recipeId), JSON.stringify(data));
  } catch (_) { /* storage full — silently fail */ }
}

// ── Rendering ───────────────────────────────────

export function renderTracker(items) {
  if (items.length === 0) return '';

  const rows = items.map(item => {
    const pct = Math.min((item.count / item.target) * 100, 100);
    const over = item.count > item.target;
    const doneClass = item.count === item.target ? ' done' : '';
    const overClass = over ? ' over' : '';

    const stepLargeBtn = item.stepLarge
      ? `<button class="trk-btn trk-plus-lg" data-tracker-action="inc-lg" data-tracker-id="${item.id}">+${item.stepLarge}</button>`
      : `<span class="trk-plus-lg"></span>`;

    return `
      <div class="trk-row${doneClass}${overClass}">
        <div class="trk-left">
          <span class="trk-label">${h(item.name)}</span>
          <button class="trk-btn trk-minus" data-tracker-action="dec" data-tracker-id="${item.id}">−</button>
        </div>
        <div class="trk-bar-wrap">
          <div class="trk-bar" style="width:${pct}%"></div>
        </div>
        <div class="trk-right">
          <span class="trk-value">${item.count}/${item.target} ${item.unit}</span>
          <button class="trk-btn trk-plus" data-tracker-action="inc" data-tracker-id="${item.id}">+${item.step}</button>
          ${stepLargeBtn}
        </div>
      </div>`;
  }).join('');

  return `
    <div class="tracker" id="tracker">
      <div class="trk-rows">${rows}</div>
      <button class="trk-reset" data-tracker-action="reset">reset</button>
    </div>`;
}

// ── Event handling ──────────────────────────────

/**
 * Attach a single delegated click listener on the tracker container.
 * Returns the cleanup function.
 */
export function attachTrackerEvents(recipeId, items, onUpdate) {
  const container = document.getElementById('tracker-container');
  if (!container) return () => {};

  // Remove old tracker handler via AbortController
  if (container._trackerAbort) {
    container._trackerAbort.abort();
  }
  const ac = new AbortController();
  container._trackerAbort = ac;

  const handler = (e) => {
    const btn = e.target.closest('[data-tracker-action]');
    if (!btn) return;

    const action = btn.dataset.trackerAction;
    const id = btn.dataset.trackerId;

    if (action === 'reset') {
      for (const item of items) item.count = 0;
    } else {
      const item = items.find(i => i.id === id);
      if (!item) return;

      if (action === 'inc') item.count = Number((item.count + item.step).toFixed(1));
      if (action === 'inc-lg' && item.stepLarge) item.count = Number((item.count + item.stepLarge).toFixed(1));
      if (action === 'dec') item.count = Number(Math.max(0, item.count - item.step).toFixed(1));
    }

    saveState(recipeId, items);
    onUpdate(items);
  };

  container.addEventListener('click', handler, { signal: ac.signal });
  return () => ac.abort();
}

function h(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
