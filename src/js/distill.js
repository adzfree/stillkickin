/**
 * Distillation run state management and equipment profiles.
 *
 * Equipment profiles define the step flow, power defaults, and behavior
 * (attended vs unattended) for a specific still configuration.
 * To add a new setup, add an entry to EQUIPMENT_PROFILES.
 */

import { getSavedSetups, normalizeSetup } from './library-local.js';

const STORAGE_KEY = 'stillkickin-distill-run';
const ARCHIVE_KEY = 'stillkickin-distill-runs';

// ── Equipment profiles ─────────────────────────

export const EQUIPMENT_PROFILES = {
  'digiboil-reflux': {
    id: 'digiboil-reflux',
    name: 'DigiBoil + AlcoEngine Reflux',
    description: '30 L DigiBoil electric boiler topped with an AlcoEngine reflux column, 2 bubble plates, sight glass, voltage controller, and MKII temperature cut-off for unattended hearts.',
    context: {
      stillType: 'Plated / Reflux',
      runType: 'Single-pass neutral',
      targetOutput: '~92–94% ABV neutral',
      boilerSize: '30 L',
      runTime: '5–6 hrs',
      supervision: 'Auto cut-off / unattended hearts',
      heatSource: 'Electric (500W + 1900W)',
      packing: '2 bubble plates',
      cooling: 'Recirculating IBC + pump',
      probePlacement: 'Column top (MKII)',
      cutoffController: 'MKII temp controller',
      hasGinBasket: false,
    },
    checklist: [
      'Wash loaded into 30L DigiBoil',
      '2 bubble plates installed',
      'Sight glass clean',
      'MKII probe seated at column top',
      'Cooling pump connected to IBC',
      'Voltage controller connected',
    ],
    notes: [
      'Requires an MKII (or equivalent) temperature cut-off controller before leaving the hearts step unattended.',
      'Watch the sight glass during equilibrium — reduce power slightly if plates begin to flood.',
      'Recirculating IBC water warms over a long run; check condenser exit flow periodically.',
    ],
    elements: { heatUp: 2, run: 1 },
    hasVoltageController: true,
    hasTempCutoff: true,
    hasPlates: 2,
    hasSightGlass: true,
    defaultCutoffTemp: 78.8,
    defaultPowerProfile: { heatUp: 100, equilibrium: 35, foreshotsHeads: 30, hearts: 35 },
    steps: [
      { id: 'heatup',      label: 'Heat-up',            attended: true,  hasTracker: false, hasTimer: false },
      { id: 'equilibrium', label: 'Equilibrium',        attended: true,  hasTracker: false, hasTimer: true,  timerMinutes: 15 },
      { id: 'switch',      label: 'Switch to single',   attended: true,  hasTracker: false, hasTimer: false },
      { id: 'foreshots',   label: 'Foreshots',          attended: true,  hasTracker: true,  hasTimer: false, trackerPhase: 'foreshots' },
      { id: 'cutoff',      label: 'Set cut-off',        attended: true,  hasTracker: false, hasTimer: false },
      { id: 'hearts',      label: 'Hearts',             attended: false, hasTracker: false, hasTimer: true,  unattended: true },
      { id: 'postrun',     label: 'Post-run',           attended: true,  hasTracker: false, hasTimer: false, isPostRun: true },
    ],
    // Copy for each step card
    stepCopy(stepId) {
      const copy = {
        heatup: {
          heading: 'Heat-up — both elements, full power',
          body: 'Turn ON both DigiBoil elements. Set voltage controller to full / bypass. Cooling water stays OFF. Watch the MKII temperature probe — the column top will start climbing as vapor rises through the plates.',
          visualCues: 'Sight glass: plates will begin bubbling as vapor reaches them. This is normal — you\'re just bringing the system up to temperature.',
        },
        equilibrium: {
          heading: 'Equilibrium — total reflux',
          body: 'When the MKII probe reads ~75-76°C and vapor is reaching the head, turn ON the cooling pump. Keep the product valve fully closed — this is total reflux. Let the column stabilize for 10-20 minutes.',
          targetTemp: 'Target: MKII stable at ~78°C (±0.2°C)',
          visualCues: 'Both plates should be bubbling evenly, not flooding. If liquid level climbs too high on the plates, reduce power slightly via the voltage controller. If plates go dry, increase power.',
          timerDefault: 15,
        },
        switch: {
          heading: 'Switch to single element',
          body: 'Turn OFF one DigiBoil element — you\'re now running on a single element. Set the voltage controller to your collection power starting point. Confirm the plates stay active and MKII remains stable around 78°C.',
          powerHint: true,
        },
        foreshots: {
          heading: 'Foreshots — slow drip, discard',
          body: 'Crack the product valve open just enough for a slow drip — about 1-2 drops per second. This is the last fully attended phase. Maintain the MKII temperature with small power tweaks on the voltage controller. Collect and discard the foreshots.',
          discardNote: 'These contain methanol and acetone — do not drink. Discard safely.',
        },
        cutoff: {
          heading: 'Set MKII temp cut-off',
          body: 'This is the most important step. Set the MKII temperature controller cut-off to your target — this will automatically shut down the still before tails, allowing the hearts run to proceed unattended.',
          checklist: [
            'Single element ON',
            'Voltage controller at hearts power',
            'Cooling water flowing steadily',
            'MKII cut-off temperature set',
          ],
        },
        hearts: {
          heading: 'Hearts — unattended run',
          body: 'The still is now running under MKII control. You can safely leave it. The controller will cut power when the column-top temperature reaches the set point, stopping the run before tails.',
          statusNote: 'Come back when the still has cooled. Do not open or adjust anything while it\'s running — the MKII has it.',
        },
        postrun: {
          heading: 'Post-run — log your results',
          body: 'The run is complete. Record what you collected and how the cut-off performed. This data is what you\'ll use to tune future runs.',
        },
      };
      return copy[stepId] || { heading: stepId, body: '' };
    },
  },
};

// ── State management ────────────────────────────

export function getActiveRun() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function saveRun(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function getArchivedRuns() {
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function archiveRun(run) {
  const runs = getArchivedRuns();
  runs.unshift(run);
  if (runs.length > 50) runs.length = 50;
  localStorage.setItem(ARCHIVE_KEY, JSON.stringify(runs));
}

export function deleteRun() {
  localStorage.removeItem(STORAGE_KEY);
}

export function deleteArchivedRun(runId) {
  const runs = getArchivedRuns();
  const filtered = runs.filter(r => r.id !== runId);
  localStorage.setItem(ARCHIVE_KEY, JSON.stringify(filtered));
}

export function createRun(washId, washName, washVolume, equipmentId) {
  const profile = getAllProfiles()[equipmentId];
  if (!profile) throw new Error(`Unknown equipment: ${equipmentId}`);

  // Calculate foreshots target from wash volume
  const foreshotsTarget = washVolume
    ? Math.round((washVolume / 25) * 100)
    : 100;

  const now = new Date().toISOString();

  return {
    id: 'run-' + Date.now(),
    washId,
    washName,
    equipment: equipmentId,
    startedAt: now,
    finishedAt: null,
    currentStep: 0,
    ambientTemp: null,
    powerProfile: { ...profile.defaultPowerProfile },
    cutoffTemp: profile.defaultCutoffTemp,
    phases: {
      foreshots: { targetMl: foreshotsTarget, collectedMl: 0 },
      heads: { jars: [] },
      hearts: { totalMl: null, cutoffActual: null, cutoffClean: null, quality: null },
      tails: { collectedMl: 0 },
    },
    snapshots: [],
    unattendedStartedAt: null,
  };
}

export function startRun(run) {
  saveRun(run);
  return run;
}

export function advanceStep(run) {
  const profile = getProfile(run);
  if (run.currentStep < profile.steps.length - 1) {
    run.currentStep++;
  }
  saveRun(run);
  return run;
}

export function previousStep(run) {
  if (run.currentStep > 0) {
    run.currentStep--;
  }
  saveRun(run);
  return run;
}

export function setAmbientTemp(run, temp) {
  run.ambientTemp = temp;
  saveRun(run);
  return run;
}

export function setCutoffTemp(run, temp) {
  run.cutoffTemp = temp;
  saveRun(run);
  return run;
}

export function setPower(run, phase, value) {
  run.powerProfile[phase] = value;
  saveRun(run);
  return run;
}

export function addForeshotsMl(run, ml) {
  run.phases.foreshots.collectedMl += ml;
  saveRun(run);
  return run;
}

export function addHeadsJar(run, ml) {
  run.phases.heads.jars.push({ ml, note: '' });
  saveRun(run);
  return run;
}

export function updateHeadsJar(run, index, ml) {
  if (run.phases.heads.jars[index]) {
    run.phases.heads.jars[index].ml = ml;
  }
  saveRun(run);
  return run;
}

export function addSnapshot(run, data) {
  run.snapshots.push({
    time: new Date().toISOString(),
    step: run.currentStep,
    ...data,
  });
  saveRun(run);
  return run;
}

export function startUnattended(run) {
  const profile = getProfile(run);
  const idx = profile.steps.findIndex(s => s.unattended);
  run.unattendedStartedAt = new Date().toISOString();
  if (idx !== -1) run.currentStep = idx;
  saveRun(run);
  return run;
}

export function completeRun(run, data) {
  const profile = getProfile(run);
  run.finishedAt = new Date().toISOString();
  run.phases.hearts.totalMl = data.heartsMl || null;
  run.phases.hearts.cutoffActual = data.cutoffActual || null;
  run.phases.hearts.cutoffClean = data.cutoffClean || null;
  run.phases.hearts.quality = data.quality || null;
  run.phases.hearts.powerActual = data.powerActual || null;
  run.phases.hearts.note = data.note || '';
  run.currentStep = Math.max(0, profile.steps.length - 1);
  archiveRun(run);
  saveRun(run);
  return run;
}

/** Return all available equipment profiles (built-in + saved from library). */
export function getAllProfiles() {
  const all = { ...EQUIPMENT_PROFILES };
  for (const raw of getSavedSetups()) {
    if (raw && raw.id) {
      all[raw.id] = normalizeSetup(raw);
    }
  }
  return all;
}

/** Get equipment profile for a run */
export function getProfile(run) {
  const all = getAllProfiles();
  return all[run.equipment] || EQUIPMENT_PROFILES['digiboil-reflux'];
}
