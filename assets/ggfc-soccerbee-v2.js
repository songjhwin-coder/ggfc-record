/* SoccerBee V2 administrator preview. Takes caller-supplied data and never persists results. */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GGFCSoccerBeeV2Preview = api;
})(globalThis, () => {
  'use strict';

  const MODEL_VERSION = 'soccerbee-v2-preview.1';
  const WEIGHTS = Object.freeze({
    pac: Object.freeze({ maxSpeed: .35, hsrRatio: .25, hpm: .20, hapm: .10, highAccelPerMin: .10 }),
    dri: Object.freeze({ apm: .45, hapm: .30, activityRange: .25 }),
    def: Object.freeze({ decelPerMin: .35, highDecelPerMin: .25, hapm: .25, dpm: .15 }),
    phy: Object.freeze({ dpm: .55, hapm: .25, activityRange: .20 }),
  });
  // Phase 1 player-median P10/P25/P50/P75/P90. These anchors are provisional.
  const PHASE1_CRITERIA = Object.freeze({
    highAccelPerMin: Object.freeze([.5173850574712644, .7142857142857143, .7432432432432432, .9022556390977443, 1.1923890063424951]),
    decelPerMin: Object.freeze([1.5202702702702702, 1.5862068965517242, 1.7355371900826446, 2.463768115942029, 3.7196013289036545]),
    highDecelPerMin: Object.freeze([.6727719454992183, .7246376811594203, .8333333333333334, 1.008682675349342, 2.043853820598007]),
  });
  const DERIVED = { highAccelPerMin: 'highAccel', decelPerMin: 'decel', highDecelPerMin: 'highDecel' };
  const RATE_METRICS = new Set(['hpm', 'apm', 'hapm', 'dpm', ...Object.keys(DERIVED)]);
  const SOURCE_METRICS = ['minutes', 'distanceKm', 'maxSpeed', 'hsrRatio', 'hpm', 'hapm',
    'apm', 'activityRange', 'dpm', ...Object.values(DERIVED)];
  const AXES = Object.keys(WEIGHTS);
  const MIN_COVERAGE = .70;
  const MIN_METRICS = 2;
  const WEIGHT_EPSILON = 1e-12;

  function validateWeights(weights) {
    if (!weights || Object.keys(weights).length !== AXES.length) return 'PAC·DRI·DEF·PHY 가중치를 모두 입력해 주세요.';
    for (const axis of AXES) {
      const expected = Object.keys(WEIGHTS[axis]);
      const plan = weights[axis];
      if (!plan || Object.keys(plan).length !== expected.length) return axis.toUpperCase() + ' 지표 가중치를 모두 입력해 주세요.';
      const values = expected.map(metric => plan[metric]);
      if (values.some(value => !Number.isFinite(value) || value < 0 || value > 1)) return axis.toUpperCase() + ' 가중치는 0~100%여야 합니다.';
      if (Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) > WEIGHT_EPSILON) return axis.toUpperCase() + ' 가중치 합계는 100%여야 합니다.';
    }
    return '';
  }

  function measurement(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function normalizedDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
    const time = Date.parse(value);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : '';
  }

  function prepareSession(row, player, date) {
    const metrics = Object.fromEntries(SOURCE_METRICS.map(metric => [metric, measurement(row[metric])]));
    for (const key of Object.values(DERIVED)) {
      if (!Number.isSafeInteger(metrics[key])) metrics[key] = null;
    }
    for (const key of ['hsrRatio', 'activityRange']) {
      if (metrics[key] > 100) metrics[key] = null;
    }
    if (!(metrics.minutes > 0)) metrics.minutes = null;
    return { player, date, matchSeq: row.matchSeq, ...metrics };
  }

  function criteriaFor(existingCriteria, previewCriteria) {
    const definitions = {};
    for (const metric of new Set(AXES.flatMap(axis => Object.keys(WEIGHTS[axis])))) {
      const override = Object.hasOwn(previewCriteria, metric);
      const provisional = Object.hasOwn(PHASE1_CRITERIA, metric);
      const supplied = override ? previewCriteria[metric] :
        provisional ? PHASE1_CRITERIA[metric] : existingCriteria[metric];
      const anchors = Array.isArray(supplied) ? supplied.map(measurement) : [];
      const valid = anchors.length === 5 && anchors.every((value, i) => value !== null && (!i || value > anchors[i - 1]));
      definitions[metric] = {
        anchors: valid ? anchors : null,
        status: valid ? 'available' : supplied == null ? 'criteria-missing' : 'criteria-invalid',
        source: override ? 'preview-override' : provisional ? 'phase-1-provisional' : 'existing-v1',
      };
    }
    return definitions;
  }

  function interpolate(value, anchors) {
    if (value <= anchors[0]) return 0;
    if (value >= anchors[4]) return 100;
    const upper = anchors.findIndex(anchor => value <= anchor);
    const lower = upper - 1;
    return 25 * (lower + (value - anchors[lower]) / (anchors[upper] - anchors[lower]));
  }

  function assessDay(day, definitions) {
    const minutes = measurement(day.minutes);
    const metrics = {};
    for (const [metric, definition] of Object.entries(definitions)) {
      const countField = DERIVED[metric];
      const sourceValue = measurement(day[countField || metric]);
      const hasTime = minutes !== null && minutes > 0;
      const value = countField ? (hasTime && sourceValue !== null ? sourceValue / minutes : null) : sourceValue;
      const status = RATE_METRICS.has(metric) && !hasTime ? 'minutes-missing' :
        value === null ? 'measurement-missing' :
        definition.anchors ? 'scored' : definition.status;
      metrics[metric] = {
        value,
        score: status === 'scored' ? interpolate(value, definition.anchors) : null,
        status,
        criteriaStatus: definition.status,
        criteriaSource: definition.source,
      };
    }
    return metrics;
  }

  function assessAxis(weights, metrics, range) {
    const entries = Object.entries(weights).filter(([, weight]) => weight > 0);
    const observed = entries.filter(([metric]) => metrics[metric].status === 'scored');
    const coverage = observed.reduce((sum, [, weight]) => sum + weight, 0);
    const reasons = [];
    if (coverage + WEIGHT_EPSILON < MIN_COVERAGE) reasons.push('weight-coverage-below-70-percent');
    if (observed.length < MIN_METRICS) reasons.push('fewer-than-two-scored-metrics');
    const usedWeights = reasons.length ? {} :
      Object.fromEntries(observed.map(([metric, weight]) => [metric, weight / coverage]));
    const absolute = reasons.length ? null : Math.min(100, Object.entries(usedWeights)
      .reduce((sum, [metric, weight]) => sum + metrics[metric].score * weight, 0));
    return {
      coverage,
      usedWeights,
      missingMetrics: entries.filter(([metric]) => metrics[metric].status !== 'scored')
        .map(([metric]) => ({ metric, reason: metrics[metric].status })),
      reasons,
      absolute,
      ability: absolute === null ? null : range?range.min+(range.max-range.min)*absolute/100:68+19*absolute/100,
    };
  }

  function measurePlayer(player, days, definitions, previousV1, weights, axisRange) {
    const last = new Map();
    const history = [];
    for (const [date, day] of days) {
      const metrics = assessDay(day, definitions);
      const axes = Object.fromEntries(AXES.map(axis => [axis, assessAxis(weights[axis], metrics, axisRange(axis,date))]));
      const byAxis = select => Object.fromEntries(AXES.map(axis => [axis, select(axis, axes[axis])]));
      const values = byAxis((axis, result) => {
        if (result.ability !== null) last.set(axis, { date, value: result.ability });
        return last.get(axis)?.value ?? null;
      });
      history.push({
        player,
        date,
        modelVersion: MODEL_VERSION,
        mode: 'preview',
        eligibleForProduction: false,
        ...values,
        metrics,
        metricScores: Object.fromEntries(Object.entries(metrics).map(([metric, detail]) => [metric, detail.score])),
        metricWeights: weights,
        effectiveWeights: byAxis((axis, result) => result.usedWeights),
        measurementCoverage: byAxis((axis, result) => result.coverage),
        missingMetrics: byAxis((axis, result) => result.missingMetrics),
        evaluationStatus: byAxis((axis, result) => ({
          status: result.ability !== null ? 'evaluated' : last.has(axis) ? 'retained' : 'pending',
          scoreDate: last.get(axis)?.date ?? null,
          reasons: result.reasons,
        })),
      });
    }
    const latest = history[history.length - 1];
    if (!latest) return null;
    const comparison = previousV1 ? Object.fromEntries(AXES.map(axis => {
      const v1 = measurement(previousV1[axis]);
      const v2 = latest[axis];
      return [axis, { v1, v2, difference: v1 !== null && v2 !== null ? v2 - v1 : null,
        v1ScoreDate: previousV1.measurementDates?.[axis] ?? null,
        v2ScoreDate: latest.evaluationStatus[axis].scoreDate }];
    })) : null;
    return { ...latest, comparison, history };
  }

  function evaluate(rows, {
    dayRows, existingCriteria = {}, previewCriteria = {}, resolvePlayer = value => value.trim(),
    startDate = '', cutoffDate = '', v1ByPlayer = {}, weights = WEIGHTS, axisRange = () => undefined,
  } = {}) {
    if (typeof dayRows !== 'function') throw new TypeError('Pass the existing soccerBeeDayRows function as dayRows.');
    if (!Array.isArray(rows)) throw new TypeError('Expected SoccerBee measurement rows.');
    const weightError = validateWeights(weights);
    if (weightError) throw new RangeError(weightError);
    if ((startDate && !normalizedDate(startDate)) || (cutoffDate && !normalizedDate(cutoffDate)) ||
      (startDate && cutoffDate && startDate > cutoffDate)) throw new RangeError('Invalid measurement date range.');
    const byPlayer = new Map();
    for (const row of rows) {
      if (!row || typeof row.player !== 'string') continue;
      const date = normalizedDate(row.date);
      if (!date || (startDate && date < startDate) || (cutoffDate && date > cutoffDate)) continue;
      const player = resolvePlayer(row.player);
      if (typeof player !== 'string' || !player) continue;
      if (!byPlayer.has(player)) byPlayer.set(player, []);
      byPlayer.get(player).push(prepareSession(row, player, date));
    }
    const definitions = criteriaFor(existingCriteria, previewCriteria);
    const results = [];
    for (const [player, sessions] of byPlayer) {
      const dates = dayRows(sessions).map(day => [day.date, day]).sort(([a], [b]) => a.localeCompare(b));
      const v1 = Object.hasOwn(v1ByPlayer, player) ? v1ByPlayer[player] : null;
      const latest = measurePlayer(player, dates, definitions, v1, weights, axisRange);
      if (latest) results.push(latest);
    }
    return results;
  }

  return Object.freeze({ MODEL_VERSION, PHASE1_CRITERIA, WEIGHTS, validateWeights, evaluate });
});
