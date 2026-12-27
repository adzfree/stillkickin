/**
 * Distillation screen rendering.
 */
import { getProfile, getActiveRun, getAllProfiles, getArchivedRuns } from './distill.js';
import { DEFAULT_POT_CHECKLIST } from './library-local.js';

function h(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ── Main distillation screen (all steps on one page) ──

export function renderDistillScreen(run) {
  const profile = getProfile(run);
  const steps = profile.steps;
  // Clamp currentStep for stale data (old code saved step 7 past array end)
  if (run.currentStep >= steps.length) run.currentStep = steps.length - 1;

  // Build all step cards
  const foreshotsMl = run.phases.foreshots.targetMl;
  const washVolume = Math.round(foreshotsMl / 4);

  const washInfo = `
    <div class="ds-info-row">
      <div><span class="ds-info-label">Wash</span> ${h(run.washName)}</div>
      <div><span class="ds-info-label">Volume</span> ${washVolume} L</div>
      <div><span class="ds-info-label">Foreshots</span> ~${foreshotsMl} ml</div>
      <div><span class="ds-info-label">Max yield</span> ~${(washVolume * 0.10 / 0.93).toFixed(1)} L</div>
    </div>`;

  const cards = steps.map((step, i) => {
    const copy = profile.stepCopy(step.id);
    const isCurrent = i === run.currentStep;
    const isPast = i < run.currentStep;
    const isFuture = i > run.currentStep;
    const cls = isCurrent ? 'current' : isPast ? 'past' : 'future';

    return `
      <div class="ds-step-card ds-step-${cls}" id="ds-step-${step.id}">
        <div class="ds-step-head">
          <span class="ds-step-num">${i + 1}</span>
          <span class="ds-step-title">${step.label}</span>
          ${isPast ? '<span class="ds-step-check">✓</span>' : ''}
          ${isCurrent ? '<span class="ds-step-now">now</span>' : ''}
          ${isCurrent && i > 0 && !step.isPostRun ? '<button class="ds-step-done-btn" data-action="previous-step">← Back</button>' : ''}
          ${isCurrent && !step.unattended && !step.isPostRun ? '<button class="ds-step-done-btn" data-action="advance-step">Done →</button>' : ''}
        </div>
        <div class="ds-step-body">
          ${renderStepBody(run, profile, step, copy, isCurrent)}
        </div>
      </div>`;
  }).join('');

  return `
    <div id="distill-screen">
      <div id="distill-step-area">
        ${washInfo}
        ${cards}
        <div class="ds-page-spacer"></div>
      </div>
      <div id="distill-bottom"></div>
    </div>`;
}

function renderStepBody(run, profile, step, copy, isActive) {
  let body = `<p>${h(copy.body)}</p>`;

  // Ambient field (was setup, now at top of page as washInfo)
  if (copy.ambientField) {
    body += `
      <div class="ds-field-row">
        <label>Ambient temp</label>
        <input type="number" class="ds-input" id="ds-ambient"
               placeholder="°C" step="0.5" min="0" max="45"
               value="${run.ambientTemp || ''}" data-action="save-ambient" />
      </div>`;
  }

  // Visual cues
  if (copy.visualCues) {
    body += `<div class="ds-cue">👁 ${h(copy.visualCues)}</div>`;
  }

  // Target temp
  if (copy.targetTemp) {
    body += `<div class="ds-target">${h(copy.targetTemp)}</div>`;
  }

  // Timer (equilibrium)
  if (step.hasTimer && !step.unattended) {
    body += `
      <div class="ds-timer" id="ds-timer">
        <button class="ds-timer-btn" data-action="start-timer">▶ Start timer</button>
        <span class="ds-timer-display">00:00</span>
      </div>`;
  }

  // Power hint (switch step)
  if (copy.powerHint) {
    body += `
      <div class="ds-field-row">
        <label>Voltage controller</label>
        <input type="number" class="ds-input" id="ds-power"
               step="1" min="0" max="100"
               value="${run.powerProfile.hearts || ''}" data-action="save-power" />
        <span class="ds-unit">%</span>
      </div>`;
  }

  // Checklist
  if (copy.checklist) {
    body += `<div class="ds-checklist">${copy.checklist.map(c => `<label class="ds-check-item"><input type="checkbox" /> ${h(c)}</label>`).join('')}</div>`;
  }

  // Discard note (foreshots)
  if (copy.discardNote) {
    body += `<div class="ds-discard-note">⚠ ${h(copy.discardNote)}</div>`;
  }

  // Cut-off field
  if (step.id === 'cutoff') {
    body += `
      <div class="ds-cutoff-field">
        <label>MKII cut-off temp</label>
        <input type="number" class="ds-input ds-input-lg" id="ds-cutoff"
               step="0.1" min="75" max="85"
               value="${run.cutoffTemp}" data-action="save-cutoff" />
        <span class="ds-unit">°C</span>
      </div>`;
  }

  // Unattended banner (hearts) — only when current
  if (step.unattended && isActive) {
    body += `
      <div class="ds-unattended-banner">
        <div class="ds-unattended-icon">⏳</div>
        <div class="ds-unattended-text">
          <strong>Unattended hearts run</strong>
          <span>MKII cut-off: ${run.cutoffTemp}°C · Power: ~${run.powerProfile.hearts}%</span>
          ${run.unattendedStartedAt ? `<div class="ds-running-time" id="ds-running-time" data-started="${run.unattendedStartedAt}">running...</div>` : ''}
        </div>
      </div>`;
  }

  // Advance button removed from body — now in step header
  // Post-run form — always show, pre-filled if data exists
  if (isActive && step.isPostRun) {
    body += renderPostRunForm(run);
  }

  // Complete button (hearts)
  if (isActive && step.unattended) {
    body += `<button class="ds-btn-primary" data-action="complete-run">Run finished — log results</button>`;
  }

  return body;
}

// ── Post-run form (shown when on postrun step) ──

function renderPostRunForm(run) {
  return `
    <div class="ds-card">
      <h3>Log your results</h3>

      <div class="ds-field-row">
        <label>Total hearts collected</label>
        <input type="number" class="ds-input ds-input-lg" id="ds-hearts-ml"
               step="50" min="0" inputmode="numeric"
               value="${run.phases.hearts.totalMl || ''}" />
        <span class="ds-unit">ml</span>
      </div>

      <div class="ds-field-row">
        <label>Cut-off triggered at</label>
        <input type="number" class="ds-input" id="ds-cutoff-actual"
               step="0.1" min="75" max="85"
               value="${run.phases.hearts.cutoffActual || run.cutoffTemp}" />
        <span class="ds-unit">°C</span>
      </div>

      <div class="ds-field-row">
        <label>Shut down</label>
        <select class="ds-select" id="ds-cutoff-clean">
          <option value="">—</option>
          <option value="yes" ${run.phases.hearts.cutoffClean === 'yes' ? 'selected' : ''}>Clean stop</option>
          <option value="early" ${run.phases.hearts.cutoffClean === 'early' ? 'selected' : ''}>Stopped early</option>
          <option value="late" ${run.phases.hearts.cutoffClean === 'late' ? 'selected' : ''}>Ran into tails</option>
        </select>
      </div>

      <div class="ds-field-row">
        <label>Voltage controller</label>
        <input type="number" class="ds-input" id="ds-power-actual"
               step="1" min="0" max="100"
               value="${run.phases.hearts.powerActual || run.powerProfile.hearts || ''}" />
        <span class="ds-unit">%</span>
      </div>

      <div class="ds-field-row">
        <label>Hearts quality</label>
        <select class="ds-select" id="ds-quality">
          <option value="">—</option>
          <option value="clean" ${run.phases.hearts.quality === 'clean' ? 'selected' : ''}>Very clean</option>
          <option value="slight-heads" ${run.phases.hearts.quality === 'slight-heads' ? 'selected' : ''}>Slight heads</option>
          <option value="slight-tails" ${run.phases.hearts.quality === 'slight-tails' ? 'selected' : ''}>Slight tails</option>
          <option value="mixed" ${run.phases.hearts.quality === 'mixed' ? 'selected' : ''}>Mixed</option>
        </select>
      </div>

      <div class="ds-field-row">
        <label>Notes</label>
        <textarea class="ds-textarea" id="ds-notes" rows="2"
                  placeholder="Anything worth remembering...">${h(run.phases.hearts.note || '')}</textarea>
      </div>

      <button class="ds-btn-primary" data-action="save-postrun">Save & finish</button>
    </div>`;
}

// ── Bottom bar ──────────────────────────────────

export function renderDistillBottom(run) {
  const profile = getProfile(run);
  const step = profile.steps[run.currentStep];
  if (!step) return '<div class="ferment-bar"></div>';

  // Post-run — step card shows the form, bottom bar is empty
  if (step.isPostRun) {
    return `<div class="ferment-bar"></div>`;
  }

  // Collector tracker for foreshots/heads
  if (step.hasTracker && !step.unattended) {
    return renderCollectorTracker(run, step);
  }

  // Unattended
  if (step.unattended) {
    return `
      <div class="ferment-bar">
        <div class="ds-unattended-status">
          Hearts running — cut-off ${run.cutoffTemp}°C
        </div>
      </div>`;
  }

  // Default
  return `
    <div class="ferment-bar">
      <div class="ds-nav-row">
        <button class="ds-nav-btn" data-action="edit-setup">⚙ Setup</button>
        <button class="ds-nav-btn" data-action="snapshot">📸 snapshot</button>
        <button class="ds-nav-btn" id="ds-wakelock-btn" data-action="toggle-wakelock">☀ Wake</button>
      </div>
    </div>`;
}

function renderCollectorTracker(run, step) {
  const phase = step.trackerPhase;
  let body = '';

  if (phase === 'foreshots') {
    const collected = run.phases.foreshots.collectedMl;
    const target = run.phases.foreshots.targetMl;
    const pct = target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0;
    body = `
      <div class="ds-collect-header">
        <span>Foreshots: ${collected} / ${target} ml</span>
        <span class="ds-collect-pct">${pct}%</span>
      </div>
      <div class="fm-bar-wrap"><div class="fm-bar" style="width:${pct}%"></div></div>
      <div class="ds-collect-btns">
        <button class="ds-collect-btn" data-action="foreshots-add" data-ml="10">+10ml</button>
        <button class="ds-collect-btn" data-action="foreshots-add" data-ml="25">+25ml</button>
        <button class="ds-collect-btn" data-action="foreshots-add" data-ml="50">+50ml</button>
      </div>`;
  }

  if (phase === 'heads') {
    const jars = run.phases.heads.jars;
    const currentJar = jars.length > 0 ? jars[jars.length - 1] : null;
    const totalMl = jars.reduce((sum, j) => sum + j.ml, 0);
    body = `
      <div class="ds-collect-header">
        <span>Heads: ${totalMl} ml (${jars.length} jar${jars.length !== 1 ? 's' : ''})</span>
        ${currentJar ? `<span class="ds-collect-pct">Jar ${jars.length}: ${currentJar.ml}ml</span>` : ''}
      </div>
      <div class="ds-collect-btns">
        <button class="ds-collect-btn" data-action="heads-add" data-ml="10">+10ml</button>
        <button class="ds-collect-btn" data-action="heads-add" data-ml="25">+25ml</button>
        <button class="ds-collect-btn" data-action="heads-add" data-ml="50">+50ml</button>
        <button class="ds-collect-btn ds-collect-btn-jar" data-action="heads-new-jar">new jar</button>
      </div>`;
  }

  return `
    <div class="ferment-bar">
      ${body}
      <div class="ds-nav-row ds-nav-row-mt">
        <button class="ds-nav-btn" data-action="edit-setup">⚙ Setup</button>
        <button class="ds-nav-btn" data-action="snapshot">📸 snapshot</button>
        <button class="ds-nav-btn" id="ds-wakelock-btn" data-action="toggle-wakelock">☀ Wake</button>
      </div>
    </div>`;
}

// ── Setup edit page ────────────────────────────

export function renderEquipmentChecklist(profile) {
  const items = Array.isArray(profile?.checklist) && profile.checklist.length
    ? profile.checklist
    : DEFAULT_POT_CHECKLIST;
  return items
    .map(item => `<label class="ds-check-item"><input type="checkbox" /> ${h(item)}</label>`)
    .join('');
}

export function renderSetupPage(run) {
  const volume = Math.round(run.phases.foreshots.targetMl / 4);
  const profile = getProfile(run);
  const archived = getArchivedRuns();
  const stripRuns = archived.filter(r => r.runMode === 'strip');
  const linkableRuns = stripRuns.length ? stripRuns : archived;
  const runMode = run.runMode || 'standard';

  return `
    <div id="distill-screen">
      <div id="distill-step-area">
        <h1 class="page-title">Run setup</h1>
        <p class="page-subtitle">Edit parameters for this run.</p>

        <div class="ds-card">
          <div class="ds-field-row">
            <label>Wash name</label>
            <input type="text" class="ds-input ds-input-flex" id="ds-setup-name"
                   value="${h(run.washName)}" />
          </div>

          <div class="ds-field-row">
            <label>Wash volume</label>
            <input type="number" class="ds-input ds-input-lg" id="ds-setup-volume"
                   value="${volume}" step="1" min="1" max="100" />
            <span class="ds-unit">L</span>
          </div>

          <div class="ds-field-row">
            <label>Equipment</label>
            <select class="ds-select" id="ds-setup-equipment">
              ${Object.values(getAllProfiles()).map(p =>
                `<option value="${h(p.id)}" ${run.equipment === p.id ? 'selected' : ''}>${h(p.name)}${p._savedFromLibrary ? ' (Installed)' : ''}</option>`
              ).join('')}
            </select>
          </div>

          <div class="ds-field-row">
            <label>Run type</label>
            <select class="ds-select" id="ds-setup-mode">
              <option value="standard" ${runMode === 'standard' ? 'selected' : ''}>Standard / Single-pass</option>
              <option value="strip" ${runMode === 'strip' ? 'selected' : ''}>Stripping run (low wines)</option>
              <option value="spirit" ${runMode === 'spirit' ? 'selected' : ''}>Spirit run (from low wines)</option>
            </select>
          </div>

          <div class="ds-field-row ${runMode === 'spirit' ? '' : 'hidden'}" id="ds-source-strip-row">
            <label>Low wines from</label>
            <select class="ds-select" id="ds-setup-source-strip">
              <option value="">— Select previous run —</option>
              ${linkableRuns.map(r => {
                const yieldL = r.phases?.hearts?.totalMl ? ` (${(r.phases.hearts.totalMl / 1000).toFixed(1)} L)` : '';
                return `<option value="${h(r.id)}" ${run.sourceStripRunId === r.id ? 'selected' : ''}>${h(r.washName || 'Run')}${h(yieldL)}</option>`;
              }).join('')}
            </select>
          </div>
        </div>

        <div class="ds-card">
          <h3>Equipment checklist</h3>
          <div class="ds-checklist" id="ds-setup-checklist">
            ${renderEquipmentChecklist(profile)}
          </div>
        </div>

        <div class="ds-card">
          <div class="ds-field-row">
            <label>Ambient temp</label>
            <input type="number" class="ds-input" id="ds-setup-ambient"
                   step="0.5" min="0" max="45"
                   value="${run.ambientTemp || ''}" />
            <span class="ds-unit">°C</span>
          </div>

          <div class="ds-field-row">
            <label>MKII cut-off</label>
            <input type="number" class="ds-input" id="ds-setup-cutoff"
                   step="0.1" min="75" max="85"
                   value="${run.cutoffTemp}" />
            <span class="ds-unit">°C</span>
          </div>

          <div class="ds-field-row">
            <label>Hearts power</label>
            <input type="number" class="ds-input" id="ds-setup-power"
                   step="1" min="0" max="100"
                   value="${run.powerProfile.hearts}" />
            <span class="ds-unit">%</span>
          </div>
        </div>

        <button class="ds-btn-primary" id="ds-setup-save">Save</button>
      </div>
    </div>`;
}

export function renderDistillStartButton() {
  return `
    <div class="ferment-bar">
      <button class="fm-start" data-action="start-distill">🍶 Start distillation run</button>
    </div>`;
}

// ── Runs list ──────────────────────────────────

function renderRunInsights(runs) {
  if (!runs || runs.length === 0) return '';
  const bySetup = new Map();
  for (const r of runs) {
    const key = r.equipment || 'digiboil-reflux';
    if (!bySetup.has(key)) bySetup.set(key, []);
    bySetup.get(key).push(r);
  }

  const rows = [];
  for (const [eqId, list] of bySetup.entries()) {
    const profile = getAllProfiles()[eqId];
    const name = profile?.name || eqId;
    const recent = list.slice(0, 5);
    const cutoffs = recent.map(r => r.phases?.hearts?.cutoffActual).filter(v => typeof v === 'number' && !isNaN(v));
    const powers = recent.map(r => r.phases?.hearts?.powerActual).filter(v => typeof v === 'number' && !isNaN(v));
    const yields = recent.map(r => r.phases?.hearts?.totalMl).filter(v => typeof v === 'number' && v > 0);
    const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
    const avgCut = avg(cutoffs);
    const avgPow = avg(powers);
    const avgYield = avg(yields);

    rows.push(`
      <div class="ds-insight-row">
        <div class="ds-insight-name">${h(name)} <span class="lib-author">(${list.length} run${list.length === 1 ? '' : 's'})</span></div>
        <div class="recipe-stats">
          <div class="stat">Avg cut-off: <span>${avgCut != null ? avgCut.toFixed(1) + '°C' : '—'}</span></div>
          <div class="stat">Avg power: <span>${avgPow != null ? Math.round(avgPow) + '%' : '—'}</span></div>
          <div class="stat">Avg yield: <span>${avgYield != null ? (avgYield / 1000).toFixed(1) + ' L' : '—'}</span></div>
        </div>
      </div>`);
  }

  return `
    <div class="ds-insights-card">
      <h3>Run History Insights</h3>
      ${rows.join('')}
    </div>`;
}

function renderBackupCard() {
  return `
    <div class="lib-backup-card">
      <div class="lib-backup-text">
        <strong>Device Backup</strong>
        <span>Export or restore your ferments, runs, and installed library items (.json).</span>
      </div>
      <div class="lib-card-actions">
        <button class="lib-btn lib-btn-ghost" data-action="export-backup">↓ Export backup</button>
        <label class="lib-btn lib-btn-ghost lib-file-label">
          ↑ Restore backup
          <input type="file" id="sk-restore-input" accept="application/json,.json" hidden />
        </label>
      </div>
    </div>`;
}

export function renderRunsList(runs) {
  const active = getActiveRun();
  let activeBanner = '';
  if (active && !active.finishedAt) {
    const profile = getProfile(active);
    const date = new Date(active.startedAt).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
    const step = profile.steps[active.currentStep];
    activeBanner = `
      <a href="#/distill/${active.id}" class="recipe-card recipe-card-active">
        <h2>● ${h(active.washName || 'Distillation run')} <span class="ferment-pill">active</span></h2>
        <p>${h(profile?.name || '')} · ${date} · Step: ${step?.label || '?'}</p>
      </a>`;
  }

  if (!runs || runs.length === 0) {
    return activeBanner + `
      <div class="empty-state">
        <h2>No runs yet</h2>
        <p>Start a distillation run from an active ferment, or create one manually.</p>
      </div>
      <a href="#/distill/new" class="fm-start ds-new-run-empty">+ New run</a>
      ${renderBackupCard()}`;
  }

  const cards = runs.map(r => {
    const profile = getProfile(r);
    const date = new Date(r.startedAt).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
    const heartsL = r.phases.hearts.totalMl
      ? (r.phases.hearts.totalMl / 1000).toFixed(1) + ' L'
      : '—';
    const quality = r.phases.hearts.quality || '—';
    const cutoff = r.phases.hearts.cutoffActual
      ? r.phases.hearts.cutoffActual + '°C'
      : '—';
    const modeBadge = r.runMode === 'strip'
      ? ' <span class="lib-chip">Strip</span>'
      : r.runMode === 'spirit'
        ? ' <span class="lib-chip">Spirit</span>'
        : '';

    return `
      <a href="#/distill/${r.id}" class="recipe-card">
        <button class="recipe-delete-btn" data-action="delete-run" data-run-id="${r.id}">delete</button>
        <h2>${h(r.washName || 'Distillation run')}${modeBadge}</h2>
        <p>${h(profile?.name || '')} · ${date}</p>
        <div class="recipe-stats">
          <div class="stat">Hearts: <span>${heartsL}</span></div>
          <div class="stat">Cut-off: <span>${cutoff}</span></div>
          <div class="stat">Quality: <span>${quality}</span></div>
        </div>
      </a>`;
  }).join('');

  return `
    <h1 class="page-title">Distillation Runs</h1>
    <p class="page-subtitle">${runs.length} run${runs.length !== 1 ? 's' : ''} recorded · <a href="#/distill/new" class="ds-show-form">+ New run</a></p>
    ${activeBanner}
    ${renderRunInsights(runs)}
    <div class="recipe-grid">${cards}</div>
    ${renderBackupCard()}`;
}
