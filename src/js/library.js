/**
 * Community Library — Firebase Auth, Cloud Firestore CRUD, and local offline
 * "Save to device" storage for shared wash recipes and equipment setups.
 *
 * Public read: anyone can browse and download items without signing in.
 * Authenticated write: signed-in users can add items and edit/delete only
 * their own (enforced server-side by firestore.rules).
 */

import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase.js';

const SAVED_RECIPES_KEY = 'stillkickin-saved-recipes';
const SAVED_SETUPS_KEY = 'stillkickin-saved-setups';

// ── Auth helpers ────────────────────────────────

export function getCurrentUser() {
  return auth.currentUser;
}

export function onAuthChange(cb) {
  return onAuthStateChanged(auth, cb);
}

// Complete any pending redirect sign-in (iOS standalone PWA fallback)
if (typeof window !== 'undefined') {
  getRedirectResult(auth).catch(() => {});
}

export async function signInWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    if (
      err?.code === 'auth/popup-blocked' ||
      err?.code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signOutUser() {
  await signOut(auth);
}

// ── Local "Saved to device" storage (offline) ───

export function getSavedRecipes() {
  try {
    const raw = localStorage.getItem(SAVED_RECIPES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

export function isRecipeSaved(id) {
  return getSavedRecipes().some(r => r.id === id);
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
    ingredients: Array.isArray(recipe.ingredients) ? recipe.ingredients : [],
    instructions: Array.isArray(recipe.instructions) ? recipe.instructions : [],
    tips: Array.isArray(recipe.tips) ? recipe.tips : [],
    authorName: recipe.authorName || '',
    authorUid: recipe.authorUid || '',
    _savedFromLibrary: true,
    _savedAt: new Date().toISOString(),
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

export function isSetupSaved(id) {
  return getSavedSetups().some(s => s.id === id);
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

// ── Helpers for Firestore rules compliance ──────

function makeSafeId(name) {
  const base = String(name || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'item';
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base}-${suffix}`;
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  return user;
}

// ── Firestore Reads (public) ────────────────────

export async function fetchCommunityRecipes() {
  const snap = await getDocs(collection(db, 'recipes'));
  const items = [];
  snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  return items;
}

export async function fetchCommunityRecipe(id) {
  const snap = await getDoc(doc(db, 'recipes', id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function fetchCommunitySetups() {
  const snap = await getDocs(collection(db, 'setups'));
  const items = [];
  snap.forEach(d => items.push({ id: d.id, ...d.data() }));
  items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  return items;
}

export async function fetchCommunitySetup(id) {
  const snap = await getDoc(doc(db, 'setups', id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// ── Firestore Writes (author-only) ──────────────

function sanitizeRecipePayload(data, user, id) {
  const fg = Number(data.expectedFG);
  const payload = {
    id,
    name: String(data.name || '').trim().slice(0, 200),
    description: String(data.description || '').trim().slice(0, 5000),
    targetVolume: String(data.targetVolume || '25 L').trim().slice(0, 64),
    estimatedAbv: String(data.estimatedAbv || '').trim().slice(0, 64),
    fermentationTime: String(data.fermentationTime || '').trim().slice(0, 120),
    fermentationTemp: String(data.fermentationTemp || '').trim().slice(0, 120),
    expectedFG: Number.isFinite(fg) && fg >= 0.8 && fg <= 1.5 ? fg : 0.990,
    ingredients: Array.isArray(data.ingredients) ? data.ingredients.slice(0, 100) : [],
    instructions: Array.isArray(data.instructions) ? data.instructions.slice(0, 100) : [],
    tips: Array.isArray(data.tips) ? data.tips.slice(0, 50) : [],
    authorUid: user.uid,
    authorName: String(user.displayName || user.email || 'Distiller').slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  if (!payload.name) throw new Error('Recipe name is required.');
  return payload;
}

export async function createCommunityRecipe(data) {
  const user = requireUser();
  const id = makeSafeId(data.name);
  const payload = {
    ...sanitizeRecipePayload(data, user, id),
    createdAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'recipes', id), payload);
  return { ...payload, id };
}

export async function updateCommunityRecipe(id, data) {
  const user = requireUser();
  const payload = sanitizeRecipePayload(data, user, id);
  // Firestore rules forbid changing authorUid or createdAt on update;
  // keeping authorUid equal to existing passes the rule check.
  await updateDoc(doc(db, 'recipes', id), payload);
  // Keep local saved copy in sync if present
  if (isRecipeSaved(id)) {
    saveRecipeLocally({ ...payload, id });
  }
  return { ...payload, id };
}

export async function deleteCommunityRecipe(id) {
  requireUser();
  await deleteDoc(doc(db, 'recipes', id));
}

function sanitizeContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return {};
  const cleanStr = (v, max = 120) => String(v || '').trim().slice(0, max);
  const out = {};
  const fields = [
    'stillType', 'runType', 'targetOutput', 'boilerSize', 'runTime',
    'supervision', 'heatSource', 'packing', 'cooling',
    'probePlacement', 'cutoffController',
  ];
  for (const k of fields) {
    const val = cleanStr(ctx[k]);
    if (val) out[k] = val;
  }
  if (typeof ctx.hasGinBasket === 'boolean') {
    out.hasGinBasket = ctx.hasGinBasket;
  }
  return out;
}

function sanitizeSetupPayload(data, user, id) {
  const cutoff = Number(data.defaultCutoffTemp);
  const plates = Number(data.hasPlates);
  const payload = {
    id,
    name: String(data.name || '').trim().slice(0, 200),
    description: String(data.description || '').trim().slice(0, 5000),
    context: sanitizeContext(data.context),
    checklist: Array.isArray(data.checklist)
      ? data.checklist.map(s => String(s || '').trim().slice(0, 200)).filter(Boolean).slice(0, 30)
      : [],
    notes: Array.isArray(data.notes)
      ? data.notes.map(s => String(s || '').trim().slice(0, 500)).filter(Boolean).slice(0, 30)
      : [],
    elements: {
      heatUp: Math.max(1, Math.min(10, Number(data.elements?.heatUp) || 1)),
      run: Math.max(1, Math.min(10, Number(data.elements?.run) || 1)),
    },
    hasVoltageController: Boolean(data.hasVoltageController),
    hasTempCutoff: Boolean(data.hasTempCutoff),
    hasPlates: Number.isFinite(plates) && plates >= 0 && plates <= 50 ? plates : 0,
    hasSightGlass: Boolean(data.hasSightGlass),
    defaultCutoffTemp: Number.isFinite(cutoff) && cutoff >= 0 && cutoff <= 200 ? cutoff : 78.8,
    defaultPowerProfile: {
      heatUp: Number(data.defaultPowerProfile?.heatUp) || 100,
      equilibrium: Number(data.defaultPowerProfile?.equilibrium) || 50,
      foreshotsHeads: Number(data.defaultPowerProfile?.foreshotsHeads) || 40,
      hearts: Number(data.defaultPowerProfile?.hearts) || 50,
    },
    steps: Array.isArray(data.steps) && data.steps.length ? data.steps.slice(0, 50) : DEFAULT_POT_STEPS,
    stepCopy: data.stepCopy && typeof data.stepCopy === 'object' ? data.stepCopy : DEFAULT_POT_COPY,
    authorUid: user.uid,
    authorName: String(user.displayName || user.email || 'Distiller').slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  if (!payload.name) throw new Error('Setup name is required.');
  return payload;
}

export async function createCommunitySetup(data) {
  const user = requireUser();
  const id = makeSafeId(data.name);
  const payload = {
    ...sanitizeSetupPayload(data, user, id),
    createdAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'setups', id), payload);
  return { ...payload, id };
}

export async function updateCommunitySetup(id, data) {
  const user = requireUser();
  const payload = sanitizeSetupPayload(data, user, id);
  await updateDoc(doc(db, 'setups', id), payload);
  if (isSetupSaved(id)) {
    saveSetupLocally({ ...payload, id });
  }
  return { ...payload, id };
}

export async function deleteCommunitySetup(id) {
  requireUser();
  await deleteDoc(doc(db, 'setups', id));
}
