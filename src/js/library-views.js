/**
 * Community Library view renderers — browse, download to device,
 * and author-only add/edit forms for wash recipes and equipment setups.
 */

import { isRecipeSaved, isSetupSaved, DEFAULT_POT_STEPS, DEFAULT_POT_COPY } from './library.js';

function h(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

export function renderLibraryPage({
  activeTab,
  user,
  builtinRecipes = [],
  builtinSetups = [],
  recipes = [],
  setups = [],
  loading,
  offlineError,
  query,
}) {
  const builtinRecipeIds = new Set(builtinRecipes.map(r => r.id));
  const allRecipes = [
    ...builtinRecipes.map(r => ({ ...r, _builtin: true })),
    ...recipes.filter(r => !builtinRecipeIds.has(r.id)),
  ];

  const builtinSetupIds = new Set(builtinSetups.map(s => s.id));
  const allSetups = [
    ...builtinSetups.map(s => ({ ...s, _builtin: true })),
    ...setups.filter(s => !builtinSetupIds.has(s.id)),
  ];

  const authBar = user
    ? `
      <div class="lib-auth-bar">
        <div class="lib-auth-info">
          <span class="lib-user-dot">●</span>
          <span>Signed in as <strong>${h(user.displayName || user.email || 'Distiller')}</strong></span>
        </div>
        <button class="lib-btn lib-btn-ghost" data-action="lib-signout">Sign out</button>
      </div>`
    : `
      <div class="lib-auth-bar">
        <div class="lib-auth-info">
          <span>Browse &amp; install freely. Sign in to add or edit your own.</span>
        </div>
        <button class="lib-btn lib-btn-primary" data-action="lib-signin">Sign in with Google</button>
      </div>`;

  const subTabs = `
    <div class="lib-controls">
      <div class="lib-subtabs">
        <button class="lib-subtab ${activeTab === 'recipes' ? 'active' : ''}" data-action="lib-tab" data-tab="recipes">
          Recipes (${allRecipes.length})
        </button>
        <button class="lib-subtab ${activeTab === 'setups' ? 'active' : ''}" data-action="lib-tab" data-tab="setups">
          Setups (${allSetups.length})
        </button>
      </div>
      ${user ? `
        <a href="#/library/${activeTab === 'recipes' ? 'recipe' : 'setup'}/new" class="lib-btn lib-btn-primary">
          + Add ${activeTab === 'recipes' ? 'recipe' : 'setup'}
        </a>` : ''}
    </div>
    <div class="lib-search-row">
      <input type="search" id="lib-search" class="ds-input ds-input-flex"
             placeholder="Filter ${activeTab}..." value="${h(query || '')}" />
    </div>`;

  const offlineBanner = offlineError
    ? `<div class="lib-offline-banner">⚠ Offline or unable to reach community library (${h(offlineError)}). Showing built-in items; your installed recipes &amp; setups remain available offline.</div>`
    : '';

  const loadingNote = loading
    ? `<p class="lib-loading-note">Syncing community library…</p>`
    : '';

  const content = activeTab === 'recipes'
    ? renderCommunityRecipes(allRecipes, user, query)
    : renderCommunitySetups(allSetups, user, query);

  return `
    <h1 class="page-title">Library</h1>
    <p class="page-subtitle">Built-in &amp; community wash recipes and still setups. Install what you want for offline use.</p>
    ${authBar}
    ${offlineBanner}
    ${subTabs}
    ${loadingNote}
    ${content}`;
}

function matchesQuery(item, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    (item.name || '').toLowerCase().includes(q) ||
    (item.description || '').toLowerCase().includes(q) ||
    (item.authorName || '').toLowerCase().includes(q)
  );
}

function renderCommunityRecipes(recipes, user, query) {
  const filtered = recipes.filter(r => matchesQuery(r, query));
  if (filtered.length === 0) {
    return `
      <div class="empty-state">
        <h2>${recipes.length === 0 ? 'No community recipes yet' : 'No matching recipes'}</h2>
        <p>${recipes.length === 0 ? 'Sign in to publish the first wash recipe to the library.' : 'Try a different search term.'}</p>
      </div>`;
  }

  const cards = filtered.map(r => {
    const isBuiltin = Boolean(r._builtin);
    const installed = isBuiltin || isRecipeSaved(r.id);
    const isMine = !isBuiltin && user && r.authorUid === user.uid;
    const authorText = isBuiltin ? 'Built-in' : `by ${h(r.authorName || 'Distiller')}`;
    const installedPill = installed
      ? `<span class="lib-installed-pill">✓ Installed</span>`
      : '';
    return `
      <div class="lib-card ${installed ? 'lib-card-installed' : ''}">
        <div class="lib-card-head">
          <h2>${h(r.name)} ${installedPill}</h2>
          <span class="lib-author">${authorText}</span>
        </div>
        ${r.description ? `<p class="lib-desc">${h(r.description)}</p>` : ''}
        <div class="recipe-stats">
          <div class="stat">Volume: <span>${h(r.targetVolume || '—')}</span></div>
          <div class="stat">Est. ABV: <span>${h(r.estimatedAbv || '—')}</span></div>
          <div class="stat">Ferment: <span>${h(r.fermentationTime || '—')}</span></div>
        </div>
        <div class="lib-card-actions">
          ${installed ? `<a href="#/recipe/${h(r.id)}" class="lib-btn lib-btn-ghost">Open</a>` : ''}
          ${!isBuiltin && !installed
            ? `<button class="lib-btn lib-btn-primary" data-action="lib-save-recipe" data-id="${h(r.id)}">↓ Install to device</button>`
            : ''}
          ${!isBuiltin && installed
            ? `<button class="lib-btn lib-btn-ghost" data-action="lib-remove-recipe" data-id="${h(r.id)}">Uninstall</button>`
            : ''}
          ${isMine ? `
            <a href="#/library/recipe/${h(r.id)}/edit" class="lib-btn lib-btn-ghost">Edit</a>
            <button class="lib-btn lib-btn-danger" data-action="lib-delete-recipe" data-id="${h(r.id)}">Delete</button>
          ` : ''}
        </div>
      </div>`;
  }).join('');

  return `<div class="recipe-grid">${cards}</div>`;
}

function renderCommunitySetups(setups, user, query) {
  const filtered = setups.filter(s => matchesQuery(s, query));
  if (filtered.length === 0) {
    return `
      <div class="empty-state">
        <h2>${setups.length === 0 ? 'No community setups yet' : 'No matching setups'}</h2>
        <p>${setups.length === 0 ? 'Sign in to share your still setup with the community.' : 'Try a different search term.'}</p>
      </div>`;
  }

  const cards = filtered.map(s => {
    const isBuiltin = Boolean(s._builtin);
    const installed = isBuiltin || isSetupSaved(s.id);
    const isMine = !isBuiltin && user && s.authorUid === user.uid;
    const stepCount = Array.isArray(s.steps) ? s.steps.length : 0;
    const platesLabel = s.hasPlates ? `${s.hasPlates} plate${s.hasPlates === 1 ? '' : 's'}` : 'Pot / No plates';
    const authorText = isBuiltin ? 'Built-in' : `by ${h(s.authorName || 'Distiller')}`;
    const installedPill = installed
      ? `<span class="lib-installed-pill">✓ Installed</span>`
      : '';
    const desc = s.description || (isBuiltin
      ? 'Built-in still profile with 2 elements, voltage controller, sight glass, and MKII temperature cut-off.'
      : '');
    return `
      <div class="lib-card ${installed ? 'lib-card-installed' : ''}">
        <div class="lib-card-head">
          <h2>${h(s.name)} ${installedPill}</h2>
          <span class="lib-author">${authorText}</span>
        </div>
        ${desc ? `<p class="lib-desc">${h(desc)}</p>` : ''}
        <div class="recipe-stats">
          <div class="stat">Config: <span>${h(platesLabel)}</span></div>
          <div class="stat">Cut-off: <span>${h(s.defaultCutoffTemp ?? '—')}°C</span></div>
          <div class="stat">Steps: <span>${stepCount}</span></div>
        </div>
        <div class="lib-card-actions">
          ${!isBuiltin && !installed
            ? `<button class="lib-btn lib-btn-primary" data-action="lib-save-setup" data-id="${h(s.id)}">↓ Install to device</button>`
            : ''}
          ${!isBuiltin && installed
            ? `<button class="lib-btn lib-btn-ghost" data-action="lib-remove-setup" data-id="${h(s.id)}">Uninstall</button>`
            : ''}
          ${isMine ? `
            <a href="#/library/setup/${h(s.id)}/edit" class="lib-btn lib-btn-ghost">Edit</a>
            <button class="lib-btn lib-btn-danger" data-action="lib-delete-setup" data-id="${h(s.id)}">Delete</button>
          ` : ''}
        </div>
      </div>`;
  }).join('');

  return `<div class="recipe-grid">${cards}</div>`;
}

// ── Recipe Add / Edit Form ──────────────────────

export function renderRecipeForm(existing) {
  const isEdit = Boolean(existing);
  const ingredientsText = existing?.ingredients?.length
    ? existing.ingredients.map(i => [i.name, i.amount, i.notes || ''].filter(Boolean).join(' | ')).join('\n')
    : 'Dextrose (glucose) | 6 kg\nYeast | 1 sachet\nWater | to 25 L total';
  const instructionsText = existing?.instructions?.length
    ? existing.instructions.map(s => [s.title, s.detail, s.timeHint || ''].filter(Boolean).join(' | ')).join('\n')
    : 'Sanitise | Clean and sanitise fermenter and tools.\nDissolve sugars | Dissolve sugars in warm water and top up to volume. | ~15 min\nPitch yeast | Cool to target temp and pitch yeast. | ~10 min';
  const tipsText = existing?.tips?.length ? existing.tips.join('\n') : '';

  return `
    <div class="lib-form-wrap">
      <h1 class="page-title">${isEdit ? 'Edit Wash Recipe' : 'Add Wash Recipe'}</h1>
      <p class="page-subtitle">Published publicly to the library; only you can edit or delete it.</p>

      <form id="lib-recipe-form" class="lib-form">
        <div class="ds-card">
          <div class="lib-field">
            <label for="rf-name">Recipe name *</label>
            <input type="text" id="rf-name" class="ds-input ds-input-flex" required maxlength="200"
                   placeholder="e.g. TPW (Tomato Paste Wash)" value="${h(existing?.name || '')}" />
          </div>
          <div class="lib-field">
            <label for="rf-desc">Description</label>
            <textarea id="rf-desc" class="lib-textarea" rows="3" maxlength="5000"
                      placeholder="Short summary of flavour, yeast, and what it's best for...">${h(existing?.description || '')}</textarea>
          </div>
          <div class="lib-grid-2">
            <div class="lib-field">
              <label for="rf-vol">Target volume</label>
              <input type="text" id="rf-vol" class="ds-input ds-input-flex" maxlength="64"
                     placeholder="25 L" value="${h(existing?.targetVolume || '25 L')}" />
            </div>
            <div class="lib-field">
              <label for="rf-abv">Est. ABV</label>
              <input type="text" id="rf-abv" class="ds-input ds-input-flex" maxlength="64"
                     placeholder="~10-12%" value="${h(existing?.estimatedAbv || '')}" />
            </div>
            <div class="lib-field">
              <label for="rf-time">Ferment time</label>
              <input type="text" id="rf-time" class="ds-input ds-input-flex" maxlength="120"
                     placeholder="7-10 days" value="${h(existing?.fermentationTime || '')}" />
            </div>
            <div class="lib-field">
              <label for="rf-temp">Ideal temp</label>
              <input type="text" id="rf-temp" class="ds-input ds-input-flex" maxlength="120"
                     placeholder="20-26°C" value="${h(existing?.fermentationTemp || '')}" />
            </div>
            <div class="lib-field">
              <label for="rf-fg">Expected FG</label>
              <input type="number" id="rf-fg" class="ds-input ds-input-flex" step="0.001" min="0.800" max="1.500"
                     value="${h(existing?.expectedFG ?? 0.990)}" />
            </div>
          </div>
        </div>

        <div class="ds-card">
          <div class="lib-field">
            <label for="rf-ingredients">Ingredients (one per line: <code>Name | Amount | Notes</code>)</label>
            <textarea id="rf-ingredients" class="lib-textarea" rows="6">${h(ingredientsText)}</textarea>
          </div>
          <div class="lib-field">
            <label for="rf-instructions">Steps (one per line: <code>Title | Detail | Time hint</code>)</label>
            <textarea id="rf-instructions" class="lib-textarea" rows="7">${h(instructionsText)}</textarea>
          </div>
          <div class="lib-field">
            <label for="rf-tips">Tips (one per line, optional)</label>
            <textarea id="rf-tips" class="lib-textarea" rows="4">${h(tipsText)}</textarea>
          </div>
        </div>

        <div id="lib-form-error" class="lib-error hidden"></div>

        <div class="lib-form-actions">
          <a href="#/library" class="lib-btn lib-btn-ghost">Cancel</a>
          <button type="submit" class="ds-btn-primary" id="lib-submit-btn">
            ${isEdit ? 'Save changes' : 'Publish to library'}
          </button>
        </div>
      </form>
    </div>`;
}

export function parseRecipeForm(form) {
  const name = form.querySelector('#rf-name').value.trim();
  const description = form.querySelector('#rf-desc').value.trim();
  const targetVolume = form.querySelector('#rf-vol').value.trim() || '25 L';
  const estimatedAbv = form.querySelector('#rf-abv').value.trim();
  const fermentationTime = form.querySelector('#rf-time').value.trim();
  const fermentationTemp = form.querySelector('#rf-temp').value.trim();
  const expectedFG = parseFloat(form.querySelector('#rf-fg').value);

  const ingredients = form.querySelector('#rf-ingredients').value
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(line => {
      const [ingName = '', amount = '', notes = ''] = line.split('|').map(p => p.trim());
      const obj = { name: ingName, amount };
      if (notes) obj.notes = notes;
      return obj;
    })
    .filter(i => i.name);

  const instructions = form.querySelector('#rf-instructions').value
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const [title = '', detail = '', timeHint = ''] = line.split('|').map(p => p.trim());
      return {
        stepNumber: idx + 1,
        title: title || `Step ${idx + 1}`,
        detail: detail || title,
        timeHint,
      };
    });

  const tips = form.querySelector('#rf-tips').value
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  return {
    name,
    description,
    targetVolume,
    estimatedAbv,
    fermentationTime,
    fermentationTemp,
    expectedFG: Number.isFinite(expectedFG) ? expectedFG : 0.990,
    ingredients,
    instructions,
    tips,
  };
}

// ── Equipment Setup Add / Edit Form ─────────────

export function renderSetupForm(existing) {
  const isEdit = Boolean(existing);
  const steps = existing?.steps?.length ? existing.steps : DEFAULT_POT_STEPS;
  const copyMap = existing?.stepCopy || DEFAULT_POT_COPY;
  const stepsText = steps
    .map(s => {
      const copy = copyMap[s.id] || {};
      return `${s.label} | ${copy.body || ''}`;
    })
    .join('\n');

  return `
    <div class="lib-form-wrap">
      <h1 class="page-title">${isEdit ? 'Edit Equipment Setup' : 'Add Equipment Setup'}</h1>
      <p class="page-subtitle">Published publicly to the library; only you can edit or delete it.</p>

      <form id="lib-setup-form" class="lib-form">
        <div class="ds-card">
          <div class="lib-field">
            <label for="sf-name">Setup name *</label>
            <input type="text" id="sf-name" class="ds-input ds-input-flex" required maxlength="200"
                   placeholder="e.g. T500 Copper Reflux Still" value="${h(existing?.name || '')}" />
          </div>
          <div class="lib-field">
            <label for="sf-desc">Description</label>
            <textarea id="sf-desc" class="lib-textarea" rows="3" maxlength="5000"
                      placeholder="Boiler size, column type, cooling setup, notes...">${h(existing?.description || '')}</textarea>
          </div>
          <div class="lib-grid-2">
            <div class="lib-field">
              <label for="sf-el-heat">Heat-up elements</label>
              <input type="number" id="sf-el-heat" class="ds-input ds-input-flex" min="1" max="10"
                     value="${h(existing?.elements?.heatUp ?? 1)}" />
            </div>
            <div class="lib-field">
              <label for="sf-el-run">Run elements</label>
              <input type="number" id="sf-el-run" class="ds-input ds-input-flex" min="1" max="10"
                     value="${h(existing?.elements?.run ?? 1)}" />
            </div>
            <div class="lib-field">
              <label for="sf-plates">Bubble plates (0 = pot/packed)</label>
              <input type="number" id="sf-plates" class="ds-input ds-input-flex" min="0" max="50"
                     value="${h(existing?.hasPlates ?? 0)}" />
            </div>
            <div class="lib-field">
              <label for="sf-cutoff">Default cut-off temp (°C)</label>
              <input type="number" id="sf-cutoff" class="ds-input ds-input-flex" step="0.1" min="0" max="200"
                     value="${h(existing?.defaultCutoffTemp ?? 78.8)}" />
            </div>
            <div class="lib-field">
              <label for="sf-hearts-power">Default hearts power (%)</label>
              <input type="number" id="sf-hearts-power" class="ds-input ds-input-flex" min="0" max="100"
                     value="${h(existing?.defaultPowerProfile?.hearts ?? 50)}" />
            </div>
          </div>

          <div class="lib-checks">
            <label class="ds-check-item">
              <input type="checkbox" id="sf-vc" ${existing?.hasVoltageController ? 'checked' : ''} />
              Voltage controller
            </label>
            <label class="ds-check-item">
              <input type="checkbox" id="sf-tc" ${existing?.hasTempCutoff ? 'checked' : ''} />
              Temp cut-off controller
            </label>
            <label class="ds-check-item">
              <input type="checkbox" id="sf-sg" ${existing?.hasSightGlass ? 'checked' : ''} />
              Sight glass
            </label>
          </div>
        </div>

        <div class="ds-card">
          <div class="lib-field">
            <label for="sf-steps">Run steps (one per line: <code>Step Label | Instructions</code>)</label>
            <textarea id="sf-steps" class="lib-textarea" rows="8">${h(stepsText)}</textarea>
          </div>
        </div>

        <div id="lib-form-error" class="lib-error hidden"></div>

        <div class="lib-form-actions">
          <a href="#/library" class="lib-btn lib-btn-ghost">Cancel</a>
          <button type="submit" class="ds-btn-primary" id="lib-submit-btn">
            ${isEdit ? 'Save changes' : 'Publish to library'}
          </button>
        </div>
      </form>
    </div>`;
}

export function parseSetupForm(form) {
  const name = form.querySelector('#sf-name').value.trim();
  const description = form.querySelector('#sf-desc').value.trim();
  const heatUp = parseInt(form.querySelector('#sf-el-heat').value, 10) || 1;
  const run = parseInt(form.querySelector('#sf-el-run').value, 10) || 1;
  const hasPlates = parseInt(form.querySelector('#sf-plates').value, 10) || 0;
  const defaultCutoffTemp = parseFloat(form.querySelector('#sf-cutoff').value);
  const heartsPower = parseInt(form.querySelector('#sf-hearts-power').value, 10) || 50;

  const hasVoltageController = form.querySelector('#sf-vc').checked;
  const hasTempCutoff = form.querySelector('#sf-tc').checked;
  const hasSightGlass = form.querySelector('#sf-sg').checked;

  const rawLines = form.querySelector('#sf-steps').value
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  const steps = [];
  const stepCopy = {};
  rawLines.forEach((line, idx) => {
    const [label = `Step ${idx + 1}`, body = ''] = line.split('|').map(p => p.trim());
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `step-${idx + 1}`;
    const uniqueId = stepCopy[id] ? `${id}-${idx + 1}` : id;
    const isForeshots = /foreshot/i.test(label);
    const isPostRun = idx === rawLines.length - 1 || /post[-\s]?run/i.test(label);
    steps.push({
      id: uniqueId,
      label,
      attended: true,
      hasTracker: isForeshots,
      hasTimer: /equilib/i.test(label),
      ...(isForeshots ? { trackerPhase: 'foreshots' } : {}),
      ...(isPostRun ? { isPostRun: true } : {}),
    });
    stepCopy[uniqueId] = {
      heading: label,
      body: body || label,
    };
  });

  return {
    name,
    description,
    elements: { heatUp, run },
    hasVoltageController,
    hasTempCutoff,
    hasPlates,
    hasSightGlass,
    defaultCutoffTemp: Number.isFinite(defaultCutoffTemp) ? defaultCutoffTemp : 78.8,
    defaultPowerProfile: {
      heatUp: 100,
      equilibrium: Math.min(100, heartsPower),
      foreshotsHeads: Math.max(10, heartsPower - 5),
      hearts: heartsPower,
    },
    steps: steps.length ? steps : DEFAULT_POT_STEPS,
    stepCopy: Object.keys(stepCopy).length ? stepCopy : DEFAULT_POT_COPY,
  };
}
