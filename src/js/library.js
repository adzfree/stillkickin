/**
 * Cloud Community Library — Firebase Auth + Cloud Firestore CRUD.
 *
 * Lazy-loaded via dynamic `import('./library.js')` only when the user opens
 * the Library or Setup/Recipe editors so the core app bundle stays tiny.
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
import {
  isRecipeSaved,
  saveRecipeLocally,
  isSetupSaved,
  saveSetupLocally,
  DEFAULT_POT_STEPS,
  DEFAULT_POT_COPY,
} from './library-local.js';

// Complete any pending redirect sign-in (iOS standalone PWA fallback)
if (typeof window !== 'undefined') {
  getRedirectResult(auth).catch(() => {});
}

// ── Auth helpers ────────────────────────────────

export function getCurrentUser() {
  return auth.currentUser;
}

export function onAuthChange(cb) {
  return onAuthStateChanged(auth, cb);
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
    recommendedStillType: String(data.recommendedStillType || '').trim().slice(0, 64),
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
  return { ...payload, id, _sourceUpdatedMs: Date.now() };
}

export async function updateCommunityRecipe(id, data) {
  const user = requireUser();
  const payload = sanitizeRecipePayload(data, user, id);
  await updateDoc(doc(db, 'recipes', id), payload);
  if (isRecipeSaved(id)) {
    saveRecipeLocally({ ...payload, id, _sourceUpdatedMs: Date.now() });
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
  return { ...payload, id, _sourceUpdatedMs: Date.now() };
}

export async function updateCommunitySetup(id, data) {
  const user = requireUser();
  const payload = sanitizeSetupPayload(data, user, id);
  await updateDoc(doc(db, 'setups', id), payload);
  if (isSetupSaved(id)) {
    saveSetupLocally({ ...payload, id, _sourceUpdatedMs: Date.now() });
  }
  return { ...payload, id };
}

export async function deleteCommunitySetup(id) {
  requireUser();
  await deleteDoc(doc(db, 'setups', id));
}
