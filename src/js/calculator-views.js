/**
 * Calculator page rendering — unified dilution + temp correction panel.
 */
import { calculateDilution, correctTemp } from './calculator.js';

function h(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

const STORAGE_KEY = 'stillkickin-calculator';

function loadCalcState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function saveCalcState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function renderCalculator() {
  const s = loadCalcState();
  return `
    <div id="distill-screen">
      <div id="distill-step-area">
        <h1 class="page-title">Spirit Calculator</h1>
        <p class="page-subtitle">Dilute to proof with temperature correction</p>

        <div class="ds-card">
          <h3>Alcoholmeter reading</h3>

          <div class="ds-field-row">
            <label>Measured ABV</label>
            <input type="number" class="ds-input ds-input-lg" id="calc-abv"
                   step="0.1" min="0" max="100" inputmode="decimal"
                   value="${s.abv || ''}" />
            <span class="ds-unit">%</span>
          </div>

          <div class="ds-field-row">
            <label>Spirit temp</label>
            <input type="number" class="ds-input ds-input-lg" id="calc-temp"
                   step="0.5" min="0" max="50" inputmode="decimal"
                   value="${s.temp || ''}" />
            <span class="ds-unit">°C</span>
          </div>

          <div id="calc-temp-result" class="calc-result">
            <div class="calc-result-row">
              <span class="calc-result-label">Actual ABV @ 20°C</span>
              <span class="calc-result-value" id="calc-actual-abv">—</span>
            </div>
          </div>
        </div>

        <div class="ds-card">
          <h3>Dilution</h3>

          <div class="ds-field-row">
            <label>Volume</label>
            <input type="number" class="ds-input ds-input-lg" id="calc-vol"
                   step="50" min="0" inputmode="numeric"
                   value="${s.vol || ''}" />
            <span class="ds-unit">ml</span>
          </div>

          <div class="ds-field-row">
            <label>Target ABV</label>
            <input type="number" class="ds-input ds-input-lg" id="calc-target"
                   step="0.1" min="0" max="100" inputmode="decimal"
                   value="${s.target || ''}" />
            <span class="ds-unit">%</span>
          </div>

          <div id="calc-dilution-result" class="calc-result">
            <div class="calc-result-row">
              <span class="calc-result-label">Water to add</span>
              <span class="calc-result-value" id="calc-water-ml">—</span>
            </div>
            <div class="calc-result-row">
              <span class="calc-result-label">Total volume</span>
              <span class="calc-result-value" id="calc-total-ml">—</span>
            </div>
            <div class="calc-result-row">
              <span class="calc-result-label">Result ABV</span>
              <span class="calc-result-value" id="calc-result-abv">—</span>
            </div>
          </div>
        </div>

        <div class="ds-page-spacer"></div>
      </div>
    </div>`;
}

export function attachCalculatorEvents() {
  const screen = document.getElementById('distill-screen');
  if (!screen) return;

  if (screen._calcAbort) screen._calcAbort.abort();
  const ac = new AbortController();
  screen._calcAbort = ac;

  function update() {
    const measuredAbv = parseFloat(document.getElementById('calc-abv')?.value);
    const temp = parseFloat(document.getElementById('calc-temp')?.value);
    const vol = parseFloat(document.getElementById('calc-vol')?.value);
    const target = parseFloat(document.getElementById('calc-target')?.value);

    // Temp correction
    const actualAbvEl = document.getElementById('calc-actual-abv');
    if (isNaN(measuredAbv) || isNaN(temp) || measuredAbv <= 0) {
      actualAbvEl.textContent = '—';
    } else {
      const tc = correctTemp(measuredAbv, temp);
      actualAbvEl.textContent = tc.actualAbv + '%';
    }

    // Dilution — uses actual (corrected) ABV if available
    const actualAbv = (!isNaN(measuredAbv) && !isNaN(temp) && measuredAbv > 0)
      ? correctTemp(measuredAbv, temp).actualAbv
      : measuredAbv;

    const waterEl = document.getElementById('calc-water-ml');
    const totalEl = document.getElementById('calc-total-ml');
    const resultEl = document.getElementById('calc-result-abv');

    if (isNaN(vol) || isNaN(actualAbv) || isNaN(target) || vol <= 0 || actualAbv <= 0 || target <= 0 || actualAbv <= target) {
      waterEl.textContent = '—';
      totalEl.textContent = '—';
      resultEl.textContent = '—';
      return;
    }

    const r = calculateDilution(vol, actualAbv, target);
    waterEl.textContent = r.waterMl + ' ml';
    totalEl.textContent = r.totalMl + ' ml';
    resultEl.textContent = r.resultAbv + '%';
  }

  screen.addEventListener('input', (e) => {
    update();
    saveCalcState({
      abv: document.getElementById('calc-abv')?.value || '',
      temp: document.getElementById('calc-temp')?.value || '',
      vol: document.getElementById('calc-vol')?.value || '',
      target: document.getElementById('calc-target')?.value || '',
    });
  }, { signal: ac.signal });

  update();
}
