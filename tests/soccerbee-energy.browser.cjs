// Run against a local clone and its extracted pre-change tree. Firebase is always loopback.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chromium } = require(process.env.GGFC_PLAYWRIGHT);

const current = path.resolve(__dirname, '..');
const [baseline, sdkDirectory, reportFile] = process.argv.slice(2).map(value => path.resolve(value));
const emulator = 'http://127.0.0.1:19188';
const project = 'demo-ggfc-soccerbee-regression';
const actor = 'local-soccerbee-admin';
const approved = { sub: actor, user_id: actor, email: 'ggfc-admin@example.com', firebase: { sign_in_provider: 'password' } };
const errors = [];
const results = {};
const contentTypes = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff': 'font/woff', '.woff2': 'font/woff2'
};
const mime = file => contentTypes[path.extname(file)] || 'application/octet-stream';
const hash = value => createHash('sha256').update(value).digest('hex');
const originalWorker = fs.readFileSync(path.join(baseline, 'service-worker.js'), 'utf8');
const originalHashes = new Map(['ASSETS', 'LAZY_ASSETS'].flatMap(key => {
  const entries = JSON.parse(originalWorker.match(new RegExp('const ' + key + ' = (\\[[\\s\\S]*?\\]);'))[1]);
  return entries.map(item => [item.url.split('?')[0], item.sha256]);
}));
const expectedNewRelease = /const RELEASE = "([^"]+)"/.exec(fs.readFileSync(path.join(current, 'service-worker.js'), 'utf8'))[1];
const name = '테스트 선수';
let origin;
let pwaRoot = baseline;

const server = http.createServer((request, response) => {
  const url = new URL(request.url, origin);
  const [route, ...parts] = url.pathname.slice(1).split('/').map(decodeURIComponent);
  const file = parts.join('/') || 'index.html';
  if (file === 'firebase-config.js') {
    response.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    response.end('window.GGFC_CONFIG={};');
    return;
  }
  const directory = route === 'before' ? baseline : route === 'pwa' ? pwaRoot : route === 'sdk' ? sdkDirectory : current;
  const source = path.resolve(directory, file);
  if (!source.startsWith(directory + path.sep) || !fs.existsSync(source) || !fs.statSync(source).isFile()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': mime(source), 'Cache-Control': 'no-store' });
  if (route === 'after' && file === 'assets/ggfc-sync.js') {
    const testConnection = `window.__testConnect=(db,uid)=>{
      database=db;dataRef=db.ref('ggfc/v3');state.user={uid};state.authorized=true;setAdmin(true);
      database.ref('.info/connected').on('value',snap=>{state.connected=snap.val()===true;refreshUI()});
      dataRef.on('value',snap=>receive(snap.val()));
    };\n  `;
    response.end(fs.readFileSync(source, 'utf8').replace('function canEdit(){', testConnection + 'function canEdit(){'));
    return;
  }
  if (route === 'pwa' && directory === baseline && originalHashes.has(file)) {
    const bytes = fs.readFileSync(source);
    // Reproduce an installed 127 cache using its original LF files when the GitHub copy has CRLF.
    const expected = originalHashes.get(file);
    const cached = hash(bytes) === expected ? bytes : Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'));
    assert.equal(hash(cached), expected, file);
    response.end(cached);
    return;
  }
  fs.createReadStream(source).pipe(response);
});

async function rest(route, method = 'GET', value) {
  const response = await fetch(emulator + '/' + route + '?ns=' + project, {
    method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: value === undefined ? undefined : JSON.stringify(value), signal: AbortSignal.timeout(5000)
  });
  assert.ok(response.ok, method + ' ' + route + ' ' + response.status);
  return response.json();
}

async function boot(browser, route, mobile = false, worker = 'block') {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', serviceWorkers: worker
  });
  await context.route('**/*', request => {
    const url = new URL(request.request().url());
    return url.origin === origin || url.origin === emulator ? request.continue() : request.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(route + ': ' + error.message));
  await page.goto(origin + '/' + route + '/' + (mobile ? 'mobile.html' : 'index.html?view=desktop') + '#home', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof soccerBeeDayRows === 'function');
  return { page, context };
}

async function seed(page) {
  return page.evaluate(({ name, actor }) => {
    const data = sampleData();
    const original = data.roster[0].player;
    for (const field of ['attendance', 'goals', 'saves', 'fouls', 'moms', 'roster']) {
      for (const row of data[field]) if (row.player === original) row.player = name;
    }
    const first = { player: name, date: '2026-03-01', matchSeq: 1, minutes: 20, distanceKm: 1.5,
      energy: 6.5, dpm: 73.25, activityRange: 58, avgSpeed: 5, maxSpeed: 23, hsr: 6, hpm: 0.3,
      hsrDistance: 40, hsrRatio: 10, sprint: 4, spm: 0.2, sprintDistance: 32, sprintRatio: 3,
      action: 28, accel: 10, decel: 18, apm: 1.4, highAction: 14, highAccel: 10, highDecel: 4, hapm: 0.7 };
    const second = { ...first, date: '2026-05-21', energy: 6.6, dpm: 78, maxSpeed: 24.5, hapm: 0.8 };
    data.settings.ability = { enabled: true, config: deepClone(ABILITY_DEFAULTS) };
    data.soccerbee = [first, second];
    return GGFC.split(data, 10, actor, Date.now());
  }, { name, actor });
}

const closeTo = (value, expected, label) => assert.ok(Math.abs(value - expected) < 1e-10, label + ': ' + value + ' vs ' + expected);

async function measure(page, energies) {
  return page.evaluate(({ name, energies }) => {
    const defaults = abilityConfig().soccerbee;
    const output = [];
    for (const energy of energies) {
      DB.soccerbee = DB.soccerbee.map(row => ({ ...row, energy }));
      invalidateVerifiedRecords();
      const day = soccerBeeAbilityBaseMap('2026-06-30')[name];
      const player = playerAbilityRecordAtDate(name, '2026', 'H1', '2026-06-30');
      const weights = playerOvrProfile(name, '2026', abilityConfig()).weights;
      output.push({
        energy, measured: [day.pac, day.dri, day.def, day.phy], details: day.metricScores, coverage: day.coverage,
        base: player.baseOvrRaw, current: player.currentOvrRaw, baseDisplay: player.baseOvr, currentDisplay: player.currentOvr,
        phy: player.phy, measuredPhy: player.measurementBase.phy, retestPhy: player.retestGrowth.phy,
        measurementDates: player.measurementDates, form: player.form, longForm: player.longForm,
        growth: player.matchGrowth, position: player.position, weight: weights.phy / Object.values(weights).reduce((a, b) => a + b, 0)
      });
    }
    return { weights: defaults.weights.phy, output };
  }, { name, energies });
}

async function workbook(page, includeEnergy, energy, omit = '', day = '2026-03-01') {
  const bytes = await page.evaluate(async ({ name, includeEnergy, energy, omit, day }) => {
    const data = { 이름: name, 날짜: day, 경기순번: 1, 출전시간: 20, 거리: 1.5,
      DPM: 73.25, 활동범위: 58, 평균속도: 5, 최고속도: 23, HSR: 6, HPM: 0.3, HSR거리: 40, HSR비율: 10,
      스프린트: 4, SPM: 0.2, 스프린트거리: 32, 스프린트비율: 3, 가속감속액션: 28, 가속: 10,
      감속: 18, APM: 1.4, 고강도가속감속액션: 14, 고강도가속: 10, 고강도감속: 4, HAPM: 0.7 };
    if (includeEnergy) data.에너지점수 = energy ?? '';
    delete data[omit];
    const file = buildXlsx([{ name: 'SoccerBee', head: Object.keys(data).join(','), rows: [Object.values(data)] }]);
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  }, { name, includeEnergy, energy, omit, day });
  return Buffer.from(bytes);
}

async function upload(page, bytes) {
  return page.evaluate(bytes => importSoccerBeeXlsx(Uint8Array.from(bytes).buffer), [...bytes]);
}

async function inject(page) {
  await page.addScriptTag({ url: origin + '/sdk/firebase-app-compat.js' });
  await page.addScriptTag({ url: origin + '/sdk/firebase-database-compat.js' });
  await page.evaluate(({ project, approved, actor }) => {
    const app = firebase.initializeApp({ projectId: project, databaseURL: 'http://127.0.0.1:19188?ns=' + project });
    const db = app.database();
    db.useEmulator('127.0.0.1', 19188, { mockUserToken: approved });
    window.__testConnect(db, actor);
  }, { project, approved, actor });
  await page.waitForFunction(() => GGFC.canEdit());
}

async function checkCalculationAndExcel(browser) {
  const before = await boot(browser, 'before');
  const after = await boot(browser, 'after');
  try {
    const wire = await seed(before.page);
    for (const { page } of [before, after]) await page.evaluate(wire => GGFC.receive(wire), wire);
    const old = await measure(before.page, [6.5]);
    const currentValues = await measure(after.page, [6.5, 65, null, 0, 80]);
    closeTo(Object.values(old.weights).reduce((a, b) => a + b, 0), 1, 'old weight total');
    closeTo(Object.values(currentValues.weights).reduce((a, b) => a + b, 0), 1, 'new weight total');
    assert.equal(currentValues.weights.energy ?? 0, 0);
    for (const [metric, value] of Object.entries(currentValues.weights)) closeTo(value, old.weights[metric] / 0.83, metric);
    const [oldPlayer] = old.output;
    const [newPlayer] = currentValues.output;
    assert.deepEqual(oldPlayer.measured.slice(0, 3), newPlayer.measured.slice(0, 3));
    assert.deepEqual(oldPlayer.form, newPlayer.form);
    const { coreOvr: oldLongCore, ...oldLongForm } = oldPlayer.longForm;
    const { coreOvr: newLongCore, ...newLongForm } = newPlayer.longForm;
    assert.deepEqual(oldLongForm, newLongForm);
    const { phy: oldPhyGrowth, ...oldGrowth } = oldPlayer.growth;
    const { phy: newPhyGrowth, ...newGrowth } = newPlayer.growth;
    assert.deepEqual(oldGrowth, newGrowth);
    assert.deepEqual(oldPlayer.measurementDates, newPlayer.measurementDates);
    closeTo(newPlayer.base - oldPlayer.base, (newPlayer.phy - oldPlayer.phy) * newPlayer.weight, 'only PHY BASE contribution');
    closeTo(newPlayer.current - oldPlayer.current, newPlayer.base - oldPlayer.base, 'only BASE contribution to CURRENT');
    closeTo(newLongCore - oldLongCore, newPlayer.base - oldPlayer.base, 'LONG FORM displays the changed core OVR only');
    assert.notEqual(newPlayer.phy, oldPlayer.phy);
    assert.notEqual(newPlayer.retestPhy, 0);
    for (const { energy, ...evaluation } of currentValues.output) {
      assert.deepEqual(evaluation, Object.fromEntries(Object.entries(newPlayer).filter(([key]) => key !== 'energy')), String(energy));
      assert.ok(!Object.hasOwn(evaluation.details.phy, 'energy'));
    }
    const persistedValues = [];
    for (const energy of [6.5, 65, 80, 0]) {
      assert.equal(await upload(after.page, await workbook(after.page, true, energy)), 1);
      persistedValues.push(await after.page.evaluate(() => DB.soccerbee[0].energy));
    }
    assert.deepEqual(persistedValues, [6.5, 65, 80, 0]);
    assert.equal(await upload(after.page, await workbook(after.page, false)), 1);
    assert.equal(await after.page.evaluate(() => DB.soccerbee[0].energy), 0);
    assert.equal(await upload(after.page, await workbook(after.page, false, null, '', '2026-03-02')), 1);
    assert.equal(await after.page.evaluate(() => DB.soccerbee[0].energy), null);
    assert.equal(await upload(after.page, await workbook(after.page, true, null, '', '2026-03-03')), 1);
    assert.equal(await after.page.evaluate(() => DB.soccerbee[0].energy), null);
    const retained = await after.page.evaluate(() => JSON.stringify(DB.soccerbee));
    await assert.rejects(upload(after.page, await workbook(after.page, false, null, 'DPM')), /dpm/);
    assert.equal(await after.page.evaluate(() => JSON.stringify(DB.soccerbee)), retained);
    results.weightAndScores = { old: old.weights, updated: currentValues.weights,
      before: [oldPlayer.measured, oldPlayer.phy, oldPlayer.base, oldPlayer.current, oldPlayer.baseDisplay, oldPlayer.currentDisplay],
      after: [newPlayer.measured, newPlayer.phy, newPlayer.base, newPlayer.current, newPlayer.baseDisplay, newPlayer.currentDisplay],
      firstAndRetest: [newPlayer.measuredPhy, newPlayer.retestPhy], phyGrowthUnderExistingRules: [oldPhyGrowth, newPhyGrowth],
      otherSkillMetricsAndFormUnchanged: true };
    results.excel = { preserved: persistedValues, missingColumnImported: true, storedZeroRetainedOnReimport: true,
      newBlankStoredAsNull: true, otherRequiredHeaderStillRejected: true };
    return wire;
  } finally {
    await before.context.close();
    await after.context.close();
  }
}

async function checkAdminAndFirebase(browser, wire) {
  const legacy = { dpm: 0.40, hapm: 0.20, activityRange: 0.15, energy: 0.25 };
  wire.settings.ability.config.soccerbee.weights.phy = legacy;
  await rest('.settings/rules.json', 'PUT', JSON.parse(fs.readFileSync(path.join(current, 'database.rules.json'), 'utf8')));
  await rest('ggfc/v3.json', 'PUT', wire);
  const storedBefore = await rest('ggfc/v3.json');
  const desktop = await boot(browser, 'after');
  const mobile = await boot(browser, 'after', true);
  try {
    const { page } = desktop;
    await inject(page);
    const initial = await page.evaluate(() => {
      openMenuFromNavigation('abilitycfg');
      const one = abilityConfig().soccerbee;
      const two = abilityConfig().soccerbee;
      return { weights: one.weights.phy, backup: one.phyWeightsBeforeEnergyExclusion,
        stable: JSON.stringify(one) === JSON.stringify(two), original: DB.settings.ability.config.soccerbee.weights.phy };
    });
    assert.deepEqual(initial.original, legacy);
    assert.deepEqual(initial.backup, legacy);
    assert.ok(initial.stable);
    assert.deepEqual(Object.keys(initial.weights).sort(), ['activityRange', 'dpm', 'hapm']);
    for (const key of Object.keys(initial.weights)) closeTo(initial.weights[key], legacy[key] / 0.75, key);
    assert.deepEqual((await rest('ggfc/v3.json')).settings.ability.config.soccerbee.weights.phy, legacy);
    await page.locator('#abilityConfigBody').getByText('에너지점수는 참고 기록으로만 표시하며 능력치 평가에서 제외됩니다.').waitFor();
    assert.equal(await page.locator('[data-ability-cfg*=".energy"]').count(), 0);
    await page.locator('#abilityCfgSave').click();
    await page.waitForFunction(() => GGFC.publicCounterContext().revision === 11 && !GGFC.pending);
    const saved = await rest('ggfc/v3.json');
    assert.deepEqual(saved.settings.ability.config.soccerbee.weights.phy, initial.weights);
    assert.deepEqual(saved.settings.ability.config.soccerbee.phyWeightsBeforeEnergyExclusion, legacy);
    assert.deepEqual(saved.records, storedBefore.records);
    assert.deepEqual(saved.players, storedBefore.players);
    assert.deepEqual(saved.settings.ability.config.growthPolicy, wire.settings.ability.config.growthPolicy);
    await page.reload();
    await inject(page);
    assert.deepEqual(await page.evaluate(() => abilityConfig().soccerbee.weights.phy), initial.weights);
    await page.evaluate(() => openMenuFromNavigation('abilitycfg'));
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#abilityCfgReset').click();
    await page.waitForFunction(() => GGFC.publicCounterContext().revision === 12 && !GGFC.pending);
    const restored = await rest('ggfc/v3.json');
    assert.deepEqual(restored.settings.ability.config.soccerbee.phyWeightsBeforeEnergyExclusion, legacy);
    assert.equal(restored.settings.ability.config.soccerbee.weights.phy.energy ?? 0, 0);
    assert.deepEqual(restored.records, storedBefore.records);
    assert.deepEqual(restored.players, storedBefore.players);

    const invalid = { ...restored, settings: structuredClone(restored.settings) };
    invalid.meta = { ...restored.meta, revision: 13 };
    invalid.settings.ability.config.soccerbee.weights.phy = { energy: 1 };
    await rest('ggfc/v3.json', 'PUT', invalid);
    await inject(mobile.page);
    await mobile.page.evaluate(() => openMenuFromNavigation('abilitycfg'));
    await mobile.page.getByText(/에너지 외 유효한 비중이 없어 기본 비중을 사용/).waitFor();
    assert.deepEqual(await mobile.page.evaluate(() => abilityConfig().soccerbee.weights.phy), restored.settings.ability.config.soccerbee.weights.phy);
    assert.deepEqual((await rest('ggfc/v3.json')).settings.ability.config.soccerbee.weights.phy, { energy: 1 });

    for (const { page: view } of [desktop, mobile]) {
      const display = await view.evaluate(name => {
        openPlayerCard(name, { start: '2026-01-01', end: '2026-06-30', asOf: '2026-06-30', allCompetitions: true });
        const history = playerSoccerBeeHistory(name, { start: '2026-01-01', end: '2026-06-30' }, 'MATCH', 'energy');
        const energyBar = [...document.querySelectorAll('#playerCardSoccerBeeChart .player-card-chart-row')][0];
        return { width: innerWidth, mobile: document.documentElement.classList.contains('ggfc-mobile'),
          history: history.rows.map(row => row.value), raw: document.querySelector('#playerCardSoccerBeeMetrics').textContent,
          bar: energyBar?.textContent, percentBar: !!energyBar?.querySelector('.player-card-chart-fill'),
          metrics: document.querySelector('#playerCardSoccerBeeOnly').textContent };
      }, name);
      assert.deepEqual(display.history, [6.5, 6.6]);
      assert.match(display.raw, /에너지 · 참고6\.6/);
      assert.match(display.bar, /평가 제외/);
      assert.equal(display.percentBar, false);
      for (const axis of ['PAC', 'DRI', 'DEF', 'PHY']) assert.ok(display.metrics.includes(axis));
      results[display.mobile ? 'mobile390' : 'desktop1440'] = display;
    }
    results.adminAndFirebase = { beforeReadUnchanged: true, preservedCustomRatio: initial.weights, backedUpLegacy: true,
      savedRevision: saved.meta.revision, resetRevision: restored.meta.revision, reconnect: true, dataIntact: true, invalidFallbackShown: true };
  } finally {
    await desktop.context.close();
    await mobile.context.close();
  }
}

async function checkPwa(browser) {
  const { page, context } = await boot(browser, 'pwa', false, 'allow');
  try {
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 25000 });
    assert.equal(await page.evaluate(() => window.GGFC_VERSION), '3.25.127');
    pwaRoot = current;
    await page.evaluate(() => GGFCPWA.check());
    await page.locator('#pwaApply').waitFor({ state: 'visible', timeout: 25000 });
    await page.locator('#pwaApply').click();
    await page.waitForFunction(() => window.GGFC_VERSION === '3.25.128', undefined, { timeout: 20000 });
    const currentScript = await page.locator('script[src*="assets/ggfc-app.js?v="]').getAttribute('src');
    const expectedScript = 'assets/ggfc-app.js?v=' + hash(fs.readFileSync(path.join(current, 'assets/ggfc-app.js'))).slice(0, 16);
    assert.equal(currentScript, expectedScript);
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.GGFC_VERSION === '3.25.128', undefined, { timeout: 16000 });
    assert.equal(await page.evaluate(() => soccerBeeMetricAbsoluteScore(65, 'energy')), null);
    results.pwa = { release: expectedNewRelease, old: '3.25.127', new: '3.25.128', offlineReload: true, currentScript };
  } finally {
    await context.close();
  }
}

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.GGFC_CHROMIUM });
  try {
    const wire = await checkCalculationAndExcel(browser);
    await checkAdminAndFirebase(browser, wire);
    await checkPwa(browser);
    assert.deepEqual(errors, []);
  } finally {
    fs.writeFileSync(reportFile, JSON.stringify({ results, errors }, null, 2) + '\n');
    await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
