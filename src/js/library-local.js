/**
 * Local offline storage, templates, backup/restore, and raw recipe parser.
 *
 * Intentionally imports ZERO Firebase modules so the main app bundle stays
 * lightweight (~60 KB). Cloud Auth & Firestore live in `library.js` and are
 * lazy-loaded only when the user visits the Library.
 */

const SAVED_RECIPES_KEY = 'stillkickin-saved-recipes';
const SAVED_SETUPS_KEY = 'stillkickin-saved-setups';

const BACKUP_KEYS = [
  'stillkickin-ferment',
  'stillkickin-distill-run',
  'stillkickin-distill-runs',
  'stillkickin-calculator',
  'stillkickin-last-temp',
  SAVED_RECIPES_KEY,
  SAVED_SETUPS_KEY,
];

// ── Timestamp helper ────────────────────────────

export function getUpdatedMs(item) {
  if (!item) return 0;
  if (typeof item._sourceUpdatedMs === 'number') return item._sourceUpdatedMs;
  const ts = item.updatedAt || item.createdAt;
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : 0;
}

// ── Local "Installed on device" storage (offline) ──

export function getSavedRecipes() {
  try {
    const raw = localStorage.getItem(SAVED_RECIPES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

export function getSavedRecipe(id) {
  return getSavedRecipes().find(r => r.id === id) || null;
}

export function isRecipeSaved(id) {
  return Boolean(getSavedRecipe(id));
}

export function hasRecipeUpdate(remote) {
  const local = getSavedRecipe(remote?.id);
  if (!local) return false;
  const remoteMs = getUpdatedMs(remote);
  const localMs = local._sourceUpdatedMs || 0;
  return remoteMs > 0 && remoteMs > localMs;
}

export function saveRecipeLocally(recipe) {
  const list = getSavedRecipes().filter(r => r.id !== recipe.id);
  const clean = {
    id: recipe.id,
    name: recipe.name || 'Untitled wash',
    description: recipe.description || '',
    targetVolume: recipe.targetVolume || '25 L',
    estimatedAbv: recipe.estimatedAbv || '',
    fermentationTime: recipe.fermentationTime || '',
    fermentationTemp: recipe.fermentationTemp || '',
    expectedFG: typeof recipe.expectedFG === 'number' ? recipe.expectedFG : 0.990,
    recommendedStillType: recipe.recommendedStillType || '',
    ingredients: Array.isArray(recipe.ingredients) ? recipe.ingredients : [],
    instructions: Array.isArray(recipe.instructions) ? recipe.instructions : [],
    tips: Array.isArray(recipe.tips) ? recipe.tips : [],
    authorName: recipe.authorName || '',
    authorUid: recipe.authorUid || '',
    _savedFromLibrary: true,
    _savedAt: new Date().toISOString(),
    _sourceUpdatedMs: getUpdatedMs(recipe) || Date.now(),
  };
  list.unshift(clean);
  localStorage.setItem(SAVED_RECIPES_KEY, JSON.stringify(list));
  return clean;
}

export function removeSavedRecipe(id) {
  const list = getSavedRecipes().filter(r => r.id !== id);
  localStorage.setItem(SAVED_RECIPES_KEY, JSON.stringify(list));
}

export function getSavedSetups() {
  try {
    const raw = localStorage.getItem(SAVED_SETUPS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

export function getSavedSetup(id) {
  return getSavedSetups().find(s => s.id === id) || null;
}

export function isSetupSaved(id) {
  return Boolean(getSavedSetup(id));
}

export function hasSetupUpdate(remote) {
  const local = getSavedSetup(remote?.id);
  if (!local) return false;
  const remoteMs = getUpdatedMs(remote);
  const localMs = local._sourceUpdatedMs || 0;
  return remoteMs > 0 && remoteMs > localMs;
}

export function saveSetupLocally(setup) {
  const list = getSavedSetups().filter(s => s.id !== setup.id);
  const clean = {
    id: setup.id,
    name: setup.name || 'Untitled setup',
    description: setup.description || '',
    context: setup.context && typeof setup.context === 'object' ? { ...setup.context } : {},
    checklist: Array.isArray(setup.checklist) ? setup.checklist : [],
    notes: Array.isArray(setup.notes) ? setup.notes : [],
    elements: setup.elements || { heatUp: 1, run: 1 },
    hasVoltageController: Boolean(setup.hasVoltageController),
    hasTempCutoff: Boolean(setup.hasTempCutoff),
    hasPlates: setup.hasPlates ?? 0,
    hasSightGlass: Boolean(setup.hasSightGlass),
    defaultCutoffTemp: typeof setup.defaultCutoffTemp === 'number' ? setup.defaultCutoffTemp : 78.8,
    defaultPowerProfile: setup.defaultPowerProfile || {
      heatUp: 100,
      equilibrium: 50,
      foreshotsHeads: 40,
      hearts: 50,
    },
    steps: Array.isArray(setup.steps) && setup.steps.length ? setup.steps : DEFAULT_POT_STEPS,
    stepCopy: setup.stepCopy && typeof setup.stepCopy === 'object' ? setup.stepCopy : DEFAULT_POT_COPY,
    authorName: setup.authorName || '',
    authorUid: setup.authorUid || '',
    _savedFromLibrary: true,
    _savedAt: new Date().toISOString(),
    _sourceUpdatedMs: getUpdatedMs(setup) || Date.now(),
  };
  list.unshift(clean);
  localStorage.setItem(SAVED_SETUPS_KEY, JSON.stringify(list));
  return clean;
}

export function removeSavedSetup(id) {
  const list = getSavedSetups().filter(s => s.id !== id);
  localStorage.setItem(SAVED_SETUPS_KEY, JSON.stringify(list));
}

/**
 * Turn a plain-JSON setup (from localStorage or Firestore) into a full
 * runtime equipment profile with a .stepCopy(stepId) function.
 */
export function normalizeSetup(raw) {
  const copyMap = raw.stepCopy && typeof raw.stepCopy === 'object' ? raw.stepCopy : {};
  const steps = Array.isArray(raw.steps) && raw.steps.length ? raw.steps : DEFAULT_POT_STEPS;
  return {
    ...raw,
    context: raw.context && typeof raw.context === 'object' ? raw.context : {},
    checklist: Array.isArray(raw.checklist) ? raw.checklist : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    elements: raw.elements || { heatUp: 1, run: 1 },
    defaultCutoffTemp: typeof raw.defaultCutoffTemp === 'number' ? raw.defaultCutoffTemp : 78.8,
    defaultPowerProfile: raw.defaultPowerProfile || {
      heatUp: 100,
      equilibrium: 50,
      foreshotsHeads: 40,
      hearts: 50,
    },
    steps,
    stepCopy(stepId) {
      return copyMap[stepId] || { heading: stepId, body: '' };
    },
  };
}

// ── Setup starter templates & context options ───

export const STILL_TYPE_OPTIONS = [
  'Pot still',
  'Reflux',
  'Plated / Reflux',
  'Air Still',
  'Hybrid',
];

export const RUN_TYPE_OPTIONS = [
  'Spirit run',
  'Stripping run',
  'Single-pass neutral',
  'Gin / Botanical',
];

export const SUPERVISION_OPTIONS = [
  'Fully attended',
  'Auto cut-off / unattended hearts',
];

export const DEFAULT_POT_CHECKLIST = [
  'Boiler charged with cleared wash',
  'Still column / lid clamped and sealed',
  'Cooling water lines connected and tested',
  'Collection jars clean and ready',
];

export const DEFAULT_POT_STEPS = [
  { id: 'heatup',    label: 'Heat-up',   attended: true, hasTracker: false, hasTimer: false },
  { id: 'foreshots', label: 'Foreshots', attended: true, hasTracker: true,  hasTimer: false, trackerPhase: 'foreshots' },
  { id: 'hearts',    label: 'Hearts',    attended: true, hasTracker: false, hasTimer: false },
  { id: 'postrun',   label: 'Post-run',  attended: true, hasTracker: false, hasTimer: false, isPostRun: true },
];

export const DEFAULT_POT_COPY = {
  heatup: {
    heading: 'Heat-up — bring wash to boil',
    body: 'Turn on heat and bring the wash up to temperature. Turn on cooling water before vapor reaches the condenser.',
  },
  foreshots: {
    heading: 'Foreshots — slow drip, discard',
    body: 'Dial power down once product starts dripping. Collect and discard foreshots safely.',
    discardNote: 'Do not drink foreshots. Discard safely.',
  },
  hearts: {
    heading: 'Hearts — steady stream',
    body: 'Collect hearts in clean jars at a steady broken stream or fast drip. Taste and smell for tails.',
  },
  postrun: {
    heading: 'Post-run — log your results',
    body: 'Shut down power and cooling water once finished, and record your yield and notes.',
  },
};

// ── Local JSON Backup & Restore ─────────────────

export function exportBackupJson() {
  const data = {};
  for (const key of BACKUP_KEYS) {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      try {
        data[key] = JSON.parse(raw);
      } catch (_) {
        data[key] = raw;
      }
    }
  }
  return JSON.stringify({
    app: 'StillKickin',
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  }, null, 2);
}

export function downloadBackupFile() {
  const json = exportBackupJson();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stillkickin-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function restoreBackupJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || parsed.app !== 'StillKickin' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('Not a valid StillKickin backup file.');
  }
  let restored = 0;
  for (const key of BACKUP_KEYS) {
    if (key in parsed.data) {
      const val = parsed.data[key];
      localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
      restored++;
    }
  }
  return restored;
}

// ── Smart Paste-a-Recipe Parser (offline-safe) ──

/**
 * Parse unstructured forum/notes text into StillKickin's structured recipe
 * fields so users can paste a recipe and tweak instead of typing from scratch.
 */
export function parseRawRecipeText(raw) {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (!lines.length) throw new Error('Paste some recipe text first.');

  const fullText = lines.join('\n');
  const volMatch = fullText.match(/\b(\d+(?:\.\d+)?\s*(?:L|litres?|liters?|gal(?:lons?)?))\b/i);
  const abvMatch = fullText.match(/(~?\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*%\s*(?:ABV)?)/i);
  const timeMatch = fullText.match(/\b(\d+(?:\s*[-–]\s*\d+)?\s*(?:days?|hours?|hrs?|weeks?))\b/i);
  const tempMatch = fullText.match(/\b(\d+(?:\s*[-–]\s*\d+)?\s*°?\s*[CF])\b/);

  let name = lines[0].replace(/^#+\s*/, '').slice(0, 120);
  const descLines = [];
  const ingredients = [];
  const instructions = [];
  const tips = [];

  let section = 'intro';
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^#*\s*ingredients?:?$/i.test(line)) { section = 'ingredients'; continue; }
    if (/^#*\s*(instructions?|steps?|method|directions?):?$/i.test(line)) { section = 'instructions'; continue; }
    if (/^#*\s*(tips?|notes?):?$/i.test(line)) { section = 'tips'; continue; }

    if (section === 'intro') {
      // Detect bulleted ingredient lines even without an "Ingredients:" header
      if (/^[-*•]\s+/.test(line) && /\d/.test(line)) {
        section = 'ingredients';
      } else if (/^\d+[.)]\s+/.test(line)) {
        section = 'instructions';
      } else {
        descLines.push(line);
        continue;
      }
    }

    if (section === 'ingredients') {
      if (/^\d+[.)]\s+/.test(line) && line.length > 35) {
        section = 'instructions';
      } else {
        const cleaned = line.replace(/^[-*•]\s+/, '');
        const qtyFirst = cleaned.match(/^([\d.,/]+\s*(?:kg|g|ml|l|L|tsp|tbsp|cup|cups|sachets?|packs?|cans?|jars?|oz|lb|lbs)?)\s+(.+)$/i);
        if (qtyFirst) {
          ingredients.push({ name: qtyFirst[2].trim(), amount: qtyFirst[1].trim() });
        } else {
          const split = cleaned.split(/[-–:]/);
          if (split.length >= 2) {
            ingredients.push({ name: split[0].trim(), amount: split.slice(1).join('-').trim() });
          } else {
            ingredients.push({ name: cleaned, amount: '' });
          }
        }
        continue;
      }
    }

    if (section === 'instructions') {
      const cleaned = line.replace(/^\d+[.)]\s+|^[-*•]\s+/, '');
      const colonIdx = cleaned.indexOf(':');
      if (colonIdx > 2 && colonIdx < 48) {
        instructions.push({
          title: cleaned.slice(0, colonIdx).trim(),
          detail: cleaned.slice(colonIdx + 1).trim(),
          timeHint: '',
        });
      } else {
        instructions.push({
          title: `Step ${instructions.length + 1}`,
          detail: cleaned,
          timeHint: '',
        });
      }
      continue;
    }

    if (section === 'tips') {
      tips.push(line.replace(/^[-*•]\s+/, ''));
    }
  }

  return {
    name,
    description: descLines.join(' ').slice(0, 600),
    targetVolume: volMatch ? volMatch[1] : '25 L',
    estimatedAbv: abvMatch ? abvMatch[1] : '',
    fermentationTime: timeMatch ? timeMatch[1] : '',
    fermentationTemp: tempMatch ? tempMatch[1] : '',
    ingredients,
    instructions,
    tips,
  };
}
