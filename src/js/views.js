/**
 * View rendering functions.
 * Each returns an HTML string for the #app-main container.
 */

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

export function renderList(recipes, activeFerment) {
  if (!recipes || recipes.length === 0) {
    return `
      <div class="empty-state">
        <h2>No recipes yet</h2>
        <p>Check back soon.</p>
      </div>`;
  }

  const cards = recipes.map(r => {
    const isActive = activeFerment && activeFerment.recipeId === r.id;
    const fermentBadge = isActive
      ? `<div class="ferment-badge">● Fermenting — Day ${activeFerment._progress ? activeFerment._progress.day : '?'}</div>`
      : '';

    const savedBadge = r._savedFromLibrary
      ? ` <span class="lib-saved-pill">saved</span>`
      : '';
    const removeBtn = r._savedFromLibrary
      ? `<button class="recipe-delete-btn" data-action="remove-saved-recipe" data-recipe-id="${escapeHtml(r.id)}">remove</button>`
      : '';

    return `
      <a href="#/recipe/${r.id}" class="recipe-card">
        ${removeBtn}
        <h2>${escapeHtml(r.name)}${isActive ? ' <span class="ferment-pill">active</span>' : ''}${savedBadge}</h2>
        <p>${escapeHtml(r.description)}</p>
        ${fermentBadge}
        <div class="recipe-stats">
          <div class="stat">Volume: <span>${escapeHtml(r.targetVolume)}</span></div>
          <div class="stat">Est. ABV: <span>${escapeHtml(r.estimatedAbv)}</span></div>
          <div class="stat">Ferment: <span>${escapeHtml(r.fermentationTime)}</span></div>
        </div>
      </a>`;
  }).join('');

  return `
    <h1 class="page-title">Wash Recipes</h1>
    <p class="page-subtitle">Choose a recipe to get started</p>
    <div class="recipe-grid">${cards}</div>`;
}

export function renderDetail(recipe, fermentState) {
  const isFermenting = fermentState && fermentState.recipeId === recipe.id;

  // Ingredients
  const ingredients = recipe.ingredients.map(ing => `
    <div class="ingredient-row">
      <div class="ingredient-info">
        <span class="name">${escapeHtml(ing.name)}</span>
        ${ing.notes ? `<span class="notes">${escapeHtml(ing.notes)}</span>` : ''}
      </div>
      <span class="ingredient-amount">${escapeHtml(ing.amount)}</span>
    </div>
  `).join('');

  // Instructions
  const steps = recipe.instructions.map(step => `
    <div class="step-card">
      <div class="step-number">${step.stepNumber}</div>
      <div class="step-content">
        <div class="step-header">
          <h3>${escapeHtml(step.title)}</h3>
          ${step.timeHint ? `<span class="step-time">${escapeHtml(step.timeHint)}</span>` : ''}
        </div>
        <p class="step-detail">${escapeHtml(step.detail)}</p>
      </div>
    </div>
  `).join('');

  // Tips
  const tipsHtml = recipe.tips && recipe.tips.length
    ? `
      <h2 class="section-title">Tips &amp; Notes</h2>
      <div class="tips-card">
        <ul>${recipe.tips.map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
      </div>`
    : '';

  // Banner for fermenting a different recipe
  const banner = (fermentState && !isFermenting)
    ? `<div class="ferment-banner">● Currently fermenting <a href="#/recipe/${fermentState.recipeId}">${escapeHtml(fermentState.recipeName)}</a></div>`
    : '';

  return `
    <div id="detail-scroll">
      ${banner}
      <div class="detail-hero">
        <p>${escapeHtml(recipe.description)}</p>
        <div class="detail-meta">
          <div><strong>Target Volume</strong>${escapeHtml(recipe.targetVolume)}</div>
          <div><strong>Est. ABV</strong>${escapeHtml(recipe.estimatedAbv)}</div>
          <div><strong>Fermentation</strong>${escapeHtml(recipe.fermentationTime)}</div>
        </div>
        <div class="detail-meta detail-meta-top">
          <div><strong>Ideal Temp</strong>${escapeHtml(recipe.fermentationTemp)}</div>
          ${recipe.recommendedStillType ? `<div><strong>Best Still</strong>${escapeHtml(recipe.recommendedStillType)}</div>` : ''}
        </div>
      </div>

      <h2 class="section-title">Ingredients</h2>
      <div class="ingredients-card">${ingredients}</div>

      <h2 class="section-title">Instructions</h2>
      ${steps}

      ${tipsHtml}

      <div class="tracker-spacer"></div>
    </div>
    <div id="tracker-container"></div>`;
}

export function renderNotFound() {
  return `
    <div class="empty-state">
      <h2>Recipe not found</h2>
      <p><a href="#/">← Back to recipes</a></p>
    </div>`;
}

// ── Ferment bar rendering ──────────────────────

export function renderFermentBar(state, progress, overdue, recipe) {
  const now = Date.now();

  // Nutrient rows
  const nutrientRows = state.nutrients.map((n, i) => {
    const due = new Date(n.dueAt).getTime();
    const diff = due - now;
    const absDiff = Math.abs(diff);
    const hours = Math.floor(absDiff / (1000 * 60 * 60));
    const mins = Math.floor((absDiff % (1000 * 60 * 60)) / (1000 * 60));

    let statusClass = '';
    let statusText = '';

    if (n.done) {
      statusClass = 'done';
      statusText = '✓ done';
    } else if (diff < 0) {
      statusClass = 'overdue';
      statusText = hours > 0 ? `overdue ${hours}h` : `overdue ${mins}m`;
    } else if (hours < 6) {
      statusClass = 'soon';
      statusText = hours > 0 ? `due in ${hours}h ${mins}m` : `due in ${mins}m`;
    } else {
      statusText = hours > 24
        ? `due in ${Math.floor(hours / 24)}d ${hours % 24}h`
        : `due in ${hours}h`;
    }

    return `
      <div class="fm-nutrient ${statusClass}" data-nutrient-index="${i}">
        <span class="fm-nut-dot">${n.done ? '●' : '○'}</span>
        <span class="fm-nut-label">${h(n.label)}</span>
        <span class="fm-nut-time">${statusText}</span>
        ${!n.done ? `<button class="fm-nut-done" data-action="nutrient-done" data-index="${i}">done</button>` : ''}
      </div>`;
  }).join('');

  // Temp row
  const tempHtml = state.temp
    ? `<span class="fm-temp-last">last: ${state.temp.value}°C</span>`
    : '<span class="fm-temp-last">none logged</span>';

  // Gravity summary
  let gravSummary = '';
  if (state.og && recipe && recipe.expectedFG) {
    const og = state.og.value;
    const efg = recipe.expectedFG;
    const expectedAbv = ((og - efg) * 131.25).toFixed(1);
    gravSummary = `
      <div class="fm-grav-summary">
        <span>OG ${og.toFixed(3)}</span>
        <span class="fm-grav-arrow">→</span>
        <span>FG ${efg.toFixed(3)}</span>
        <span class="fm-grav-arrow">=</span>
        <span>~${expectedAbv}% ABV</span>
      </div>`;
  }

  // OG/FG display
  const ogHtml = state.og
    ? `<span class="fm-temp-last">OG: ${state.og.value.toFixed(3)}</span>`
    : '<span class="fm-temp-last">OG: —</span>';
  const fgHtml = state.fg
    ? `<span class="fm-temp-last">FG: ${state.fg.value.toFixed(3)}</span>`
    : '';

  // Finish date
  const finishDate = new Date(state.estimatedFinish);
  const finishStr = finishDate.toLocaleDateString('en-GB', {
    weekday: 'short', month: 'short', day: 'numeric',
  });

  return `
    <div class="ferment-bar" id="ferment-bar">
      <div class="fm-progress-section">
        <span class="fm-day-label">Fermenting — Day ${progress.day} of ~${progress.totalDays}</span>
        <span class="fm-finish">finish ~${finishStr}</span>
        <span class="fm-pct">${progress.pct}%</span>
      </div>
      <div class="fm-bar-wrap">
        <div class="fm-bar" style="width:${progress.pct}%"></div>
      </div>

      ${gravSummary}

      ${state.nutrients.length > 0 ? `
        <div class="fm-nutrients">
          ${nutrientRows}
        </div>
      ` : ''}

      <div class="fm-bottom-row">
        <label class="fm-bottom-label">Temp</label>
        <input type="number" class="fm-temp-input fm-auto-save" id="fm-temp-input"
               placeholder="°C" step="0.5" min="0" max="40" inputmode="decimal"
               data-action="save-temp" />
        <span class="fm-temp-last-sm">${state.temp ? state.temp.value + '°C' : '—'}</span>

        <span class="fm-bottom-sep"></span>

        <label class="fm-bottom-label">FG</label>
        <input type="number" class="fm-temp-input fm-auto-save" id="fm-fg-input"
               placeholder="0.xxx" step="0.001" min="0.980" max="1.200" inputmode="decimal"
               data-action="save-fg" />
        <span class="fm-temp-last-sm">${state.fg ? state.fg.value.toFixed(3) : '—'}</span>

        <span class="fm-bottom-spacer"></span>
        <button class="fm-stop" data-action="stop-ferment">stop</button>
      </div>
      <button class="fm-distill-btn" data-action="start-distill">🍶 Start distillation run</button>
    </div>`;
}

export function renderStartButton(recipeId) {
  const today = new Date();
  // Default estimate based on recipe fermentationTime — actual calculation
  // happens in ferment.js; this is just the button state
  return `
    <div class="ferment-bar" id="ferment-bar">
      <button class="fm-start" data-action="show-start-form">▶ Start Ferment</button>
      <div class="fm-start-form hidden" id="fm-start-form">
        <div class="fm-start-form-row">
          <label class="fm-start-label">Started</label>
          <input type="date" class="fm-start-date" id="fm-start-date" />
        </div>
        <div class="fm-start-form-row">
          <label class="fm-start-label">Temp</label>
          <input type="number" class="fm-temp-input" id="fm-start-temp"
                 placeholder="°C" step="0.5" min="0" max="40" inputmode="decimal" />
          <label class="fm-start-label">OG</label>
          <input type="number" class="fm-temp-input" id="fm-start-og"
                 placeholder="1.xxx" step="0.001" min="1.000" max="1.200" inputmode="decimal" />
        </div>
        <div class="fm-start-est" id="fm-start-estimate"></div>
        <div class="fm-start-actions">
          <button class="fm-start-confirm" data-action="start-ferment">Start</button>
          <button class="fm-start-cancel" data-action="hide-start-form">Cancel</button>
        </div>
      </div>
    </div>`;
}

function h(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
