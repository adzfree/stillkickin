/**
 * Ferment state management.
 *
 * One active ferment at a time, stored in localStorage.
 * Handles: start/stop, temp logging, nutrient tracking,
 * progress calculation, ICS calendar event generation.
 */

const STORAGE_KEY = 'stillkickin-ferment';

// ── State ───────────────────────────────────────

export function getActiveFerment() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function saveFerment(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function stopFerment() {
  localStorage.removeItem(STORAGE_KEY);
}

export function startFerment(recipe, startDate) {
  const startedAt = startDate
    ? new Date(startDate + 'T00:00:00').toISOString()
    : new Date().toISOString();
  const rawNutrients = parseNutrientSchedule(recipe);

  // Calculate estimated finish from recipe's fermentationTime.
  const finishDays = parseFermentDays(recipe.fermentationTime);
  const startedDate = new Date(startedAt);
  const estimatedFinish = new Date(startedDate);
  estimatedFinish.setDate(estimatedFinish.getDate() + finishDays.upper);

  const nutrients = fillNutrientTimes(rawNutrients, startedAt).map(n => ({
    ...n,
    done: false,
  }));

  const state = {
    recipeId: recipe.id,
    recipeName: recipe.name,
    startedAt,
    og: null,    // { value: number, loggedAt: ISO }
    fg: null,    // { value: number, loggedAt: ISO }
    temp: null,
    nutrients,
    estimatedFinish: estimatedFinish.toISOString(),
    estimatedFinishDays: finishDays,
  };

  saveFerment(state);
  return state;
}

export function logTemp(value) {
  const state = getActiveFerment();
  if (!state) return null;
  state.temp = { value, loggedAt: new Date().toISOString() };
  saveFerment(state);
  return state;
}

export function logGravity(type, value) {
  const state = getActiveFerment();
  if (!state) return null;
  const entry = { value, loggedAt: new Date().toISOString() };
  if (type === 'og') state.og = entry;
  if (type === 'fg') state.fg = entry;
  saveFerment(state);
  return state;
}

export function markNutrientDone(index) {
  const state = getActiveFerment();
  if (!state) return null;
  if (state.nutrients[index]) {
    state.nutrients[index].done = true;
  }
  saveFerment(state);
  return state;
}

// ── Progress ────────────────────────────────────

export function getProgress(state) {
  if (!state) return null;

  const now = Date.now();
  const start = new Date(state.startedAt).getTime();
  const end = new Date(state.estimatedFinish).getTime();
  const elapsed = now - start;
  const total = end - start;
  const pct = total > 0 ? Math.min(100, Math.round((elapsed / total) * 100)) : 0;
  const day = Math.max(1, Math.ceil(elapsed / (1000 * 60 * 60 * 24)));

  return {
    day,
    pct,
    totalDays: state.estimatedFinishDays.upper,
    lowerDays: state.estimatedFinishDays.lower,
    isOverdue: now > end,
  };
}

export function getOverdueNutrients(state) {
  if (!state || !state.nutrients) return [];
  const now = Date.now();
  return state.nutrients
    .filter(n => !n.done && new Date(n.dueAt).getTime() < now)
    .map(n => ({
      ...n,
      overdueMs: now - new Date(n.dueAt).getTime(),
    }));
}

// ── Nutrient schedule parsing ───────────────────

/**
 * Scan a recipe's instruction details for timed nutrient additions.
 * Looks for patterns like "24 hours after pitching" or "48h after pitch"
 * paired with a gram amount near "Fermaid" or "nutrient".
 */
function parseNutrientSchedule(recipe) {
  const nutrients = [];

  for (const step of recipe.instructions) {
    const detail = step.detail;

    // Only match steps mentioning nutrient-related terms
    if (!/fermaid|nutrient|dose/i.test(detail)) continue;

    // Try to extract time-from-pitch: "24 hours", "48h", etc.
    const timeMatch = detail.match(/(\d+)\s*(?:hours?|hrs?|h)\s*(?:after\s*(?:pitch(?:ing)?|yeast))/i);
    const hoursMatch = timeMatch ? parseInt(timeMatch[1]) : null;

    // Try to extract amount in grams near "Fermaid" or "nutrient"
    const amountMatch = detail.match(/(\d+)\s*g\b/);
    const amount = amountMatch ? parseInt(amountMatch[1]) : null;

    if (hoursMatch && amount) {
      const dueAt = new Date();
      // We don't know startedAt yet during parse, so store the offset.
      // The actual dueAt is calculated during startFerment.
      nutrients.push({
        label: step.title.replace(/^.*?dose\s*/i, '').trim() || `${amount}g nutrient`,
        hoursOffset: hoursMatch,
        amount,
        stepTitle: step.title,
      });
    }
  }

  // If parsing didn't find anything, look for the common pattern:
  // staggered doses with explicit timing in the step title
  if (nutrients.length === 0) {
    for (const step of recipe.instructions) {
      const title = step.title;
      const timeMatch = title.match(/(\d+)\s*(?:hours?|hrs?|h)/i);
      const doseMatch = title.match(/second|third|(\d)(?:st|nd|rd|th)\s*dose/i);
      const amountMatch = step.detail.match(/(\d+)\s*g\b/);

      if (timeMatch && (doseMatch || /fermaid|nutrient/i.test(title))) {
        nutrients.push({
          label: title,
          hoursOffset: parseInt(timeMatch[1]),
          amount: amountMatch ? parseInt(amountMatch[1]) : null,
          stepTitle: title,
        });
      }
    }
  }

  return nutrients;
}

// After start, fill in actual dueAt times
export function fillNutrientTimes(nutrients, startedAt) {
  const start = new Date(startedAt);
  return nutrients.map(n => ({
    ...n,
    dueAt: new Date(start.getTime() + n.hoursOffset * 60 * 60 * 1000).toISOString(),
  }));
}

// ── Fermentation time parsing ───────────────────

/**
 * Parse fermentationTime strings like:
 *   "10-14 days"          → { lower: 10, upper: 14 }
 *   "24-48 hours"         → { lower: 1, upper: 2 }
 *   "5-10 days"           → { lower: 5, upper: 10 }
 *   "7-14 days"           → { lower: 7, upper: 14 }
 *   "24-48 hours (plus 1-2 days clearing)" → { lower: 1, upper: 2 }
 * Returns number of days.
 */
export function parseFermentDays(str) {
  // Extract the first number range in hours or days
  const match = str.match(/(\d+)(?:-(\d+))?\s*(hours?|hrs?|days?)/i);
  if (!match) return { lower: 10, upper: 14 }; // fallback

  const lower = parseInt(match[1]);
  const upper = match[2] ? parseInt(match[2]) : lower;
  const unit = match[3].toLowerCase();

  if (unit.startsWith('h')) {
    // Convert hours to days (round up for safety)
    return {
      lower: Math.ceil(lower / 24),
      upper: Math.ceil(upper / 24),
    };
  }

  return { lower, upper };
}

// ── ICS calendar generation ─────────────────────

export function generateCalendarFile(state) {
  const events = [];
  const start = new Date(state.startedAt);

  // Nutrient events
  for (const n of state.nutrients) {
    const dueAt = new Date(n.dueAt);
    events.push({
      start: dueAt,
      title: `${n.stepTitle || n.label} (${n.amount ? n.amount + 'g' : ''}Fermaid O)`,
      description: `${state.recipeName}\n\nAdd ${n.amount || ''}g Fermaid O to the fermenter. Stir gently to degas, then reseal.`,
    });
  }

  // Finish event
  const finish = new Date(state.estimatedFinish);
  events.push({
    start: finish,
    title: `StillKickin: Wash should be finished`,
    description: `${state.recipeName}\n\nCheck with hydrometer. SG should be at or below 0.990. If stable for two days, the wash is ready to settle before distilling.`,
  });

  return buildIcsString(events);
}

function buildIcsString(events) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//StillKickin//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const ev of events) {
    const dtStart = formatIcsDate(ev.start);
    const dtEnd = formatIcsDate(new Date(ev.start.getTime() + 30 * 60 * 1000)); // 30 min

    lines.push(
      'BEGIN:VEVENT',
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeIcs(ev.title)}`,
      `DESCRIPTION:${escapeIcs(ev.description)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT30M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcs(ev.title)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function formatIcsDate(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeIcs(str) {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

export async function shareCalendarFile(state) {
  const icsContent = generateCalendarFile(state);

  // Try Web Share API with file
  if (navigator.share && navigator.canShare) {
    const file = new File([icsContent], 'stillkickin-ferment.ics', { type: 'text/calendar' });
    const shareData = {
      title: 'StillKickin — Ferment Schedule',
      text: `Nutrient reminders and finish date for ${state.recipeName}`,
      files: [file],
    };

    if (navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return true;
      } catch (err) {
        // User cancelled share sheet — not an error
        if (err.name === 'AbortError') return false;
      }
    }
  }

  // Fallback: download the .ics file
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'stillkickin-ferment.ics';
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
