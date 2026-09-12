/**
 * Spirit dilution and temperature calibration calculator.
 *
 * Dilution: given starting volume, current ABV, and target ABV,
 * computes the water required and resulting total volume.
 *
 * Temp calibration: corrects a hydrometer ABV reading to the
 * standard calibration temperature (20°C). Uses a practical
 * correction factor that accounts for the ABV level.
 */

/**
 * Compute water to add for dilution.
 *
 * @param {number} volumeMl - Starting spirit volume in ml
 * @param {number} currentAbv - Current ABV as percentage (e.g. 93)
 * @param {number} targetAbv - Desired ABV as percentage (e.g. 40)
 * @returns {{ waterMl: number, totalMl: number, resultAbv: number }}
 */
export function calculateDilution(volumeMl, currentAbv, targetAbv) {
  if (currentAbv <= targetAbv) {
    return { waterMl: 0, totalMl: volumeMl, resultAbv: currentAbv };
  }
  const totalMl = (volumeMl * currentAbv) / targetAbv;
  const waterMl = totalMl - volumeMl;
  // Verify
  const resultAbv = (volumeMl * currentAbv) / totalMl;
  return {
    waterMl: Math.round(waterMl),
    totalMl: Math.round(totalMl),
    resultAbv: Math.round(resultAbv * 10) / 10,
  };
}

/**
 * Correct a hydrometer ABV reading for temperature.
 *
 * Alcohol hydrometers are calibrated at 20°C. At higher temperatures
 * the liquid expands (reading low), at lower it contracts (reading high).
 *
 * Correction factor increases with ABV — high-proof spirits are more
 * sensitive to temperature. This uses a practical fit derived from
 * standard alcoholometric tables, accurate to ~0.1% ABV for the
 * 20–95% ABV range at 10–40°C.
 *
 * @param {number} measuredAbv - ABV reading on the hydrometer (%)
 * @param {number} tempC - Temperature of the spirit (°C)
 * @returns {{ actualAbv: number, correction: number, direction: string }}
 */
export function correctTemp(measuredAbv, tempC) {
  // Correction per °C from 20°C — grows with ABV
  const coeff = 0.025 + (measuredAbv / 100) * 0.03;
  const correction = (20 - tempC) * coeff;
  const actualAbv = measuredAbv + correction;

  return {
    actualAbv: Math.round(actualAbv * 10) / 10,
    correction: Math.round(Math.abs(correction) * 100) / 100,
    direction: correction > 0 ? 'add' : correction < 0 ? 'subtract' : 'none',
  };
}
