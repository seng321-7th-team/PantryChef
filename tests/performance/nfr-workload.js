import http from 'k6/http';
import exec from 'k6/execution';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// Run only after the independent, isolated performance fixture has been verified.
const mode = __ENV.PERF_MODE;
const runId = __ENV.PERF_RUN_ID;
const origin = __ENV.PERF_BASE_URL;
if (!['smoke', 'formal'].includes(mode)) throw new Error('Select PERF_MODE=smoke or formal');
if (!runId || !/^[A-Za-z0-9_-]{8,24}$/.test(runId)) throw new Error('Supply a unique 8–24 character PERF_RUN_ID');
if (!origin || !/^http:\/\/(127\.0\.0\.1|localhost)(:[0-9]+)?$/.test(origin)) throw new Error('Use the isolated loopback API origin');
if (__ENV.FINAL_FIXTURE_ENV !== 'performance' || __ENV.FINAL_TOMATO_OPENING_STOCK !== '540000') throw new Error('Performance fixture configuration is required');
if (mode === 'formal' && __ENV.PERF_PROTOCOL_CONFIRMED !== 'yes') throw new Error('Formal execution requires recorded operational protocol confirmation');

const routes = ['orders_read', 'inventory_read', 'orders_create'];
const phases = ['warmup', 'measurement', 'smoke'];
const mix = [0, 1, 0, 1, 2];
const metrics = {};
for (const phase of phases) {
  metrics[phase] = {};
  for (const route of routes) {
    const prefix = `${phase}_${route}`;
    metrics[phase][route] = {
      attempts: new Counter(`${prefix}_attempts`),
      successes: new Counter(`${prefix}_successes`),
      unexpected: new Counter(`${prefix}_unexpected`),
      timeouts: new Counter(`${prefix}_timeouts`),
      latency: new Trend(`${prefix}_successful_latency_ms`, true),
    };
  }
}
// Local JSON output carries per-write attempt/completion markers (no credentials or raw response bodies).
const postAttempt = new Counter('perf_post_attempt');
const postOutcome = new Counter('perf_post_outcome');
const iterationComplete = new Trend('perf_iteration_complete_ms', true);
export const options = {
  scenarios: mode === 'smoke'
    ? { preflight: { executor: 'shared-iterations', vus: 1, iterations: 5, maxDuration: '40s' } }
    : { workload: { executor: 'constant-vus', vus: 20, duration: '360s', gracefulStop: '12s' } },
  thresholds: mode === 'smoke' ? {
    smoke_orders_read_successes: ['count>=2'], smoke_inventory_read_successes: ['count>=2'], smoke_orders_create_successes: ['count>=1'],
  } : {}, // The final verdict also requires the post-run SQL/ledger reconciliation.
  summaryTrendStats: ['count', 'avg', 'min', 'med', 'p(95)', 'max'],
};

function params(token, phase, route, key, identity = {}) {
  return {
    timeout: '10s', redirects: 0,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
    tags: { phase, endpoint: route, ...identity },
  };
}
function get(path, token) {
  const response = http.get(`${origin}/v1${path}`, params(token, 'setup', 'fixture'));
  if (response.status !== 200) throw new Error(`Fixture read failed: ${path}, HTTP ${response.status}`);
  return response.json();
}
function login(username, password, role) {
  const response = http.post(`${origin}/v1/auth/login`, JSON.stringify({ username, password }), {
    timeout: '10s', redirects: 0, headers: { 'Content-Type': 'application/json' }, tags: { phase: 'setup', endpoint: 'login' },
  });
  if (response.status !== 200) throw new Error(`Fixture login failed: ${role}, HTTP ${response.status}`);
  const session = response.json();
  if (!session.accessToken || session.user?.role !== role || session.expiresIn < 420) throw new Error(`Invalid fixture session for ${role}`);
  return session.accessToken;
}
export function setup() {
  if (!__ENV.PERF_DEMO_PASSWORD) throw new Error('Supply the isolated fixture password through the environment');
  const manager = login('demo_manager', __ENV.PERF_DEMO_PASSWORD, 'MANAGER');
  const waiter = login('demo_waiter', __ENV.PERF_DEMO_PASSWORD, 'WAITER');
  const inventory = get('/inventory?page=1&size=100', manager);
  const tomato = inventory.items.find(i => i.ingredientName === 'Tomato');
  const reference = inventory.items.find(i => i.ingredientName === 'S4 Performance Reference Ingredient');
  const menu = get('/menu-items?page=1&size=100', manager);
  const soup = menu.items.find(i => i.name === 'Tomato Soup' && i.active);
  const allOrders = get('/orders?page=1&size=1', manager);
  const readyOrders = get('/orders?status=READY&page=1&size=1', manager);
  if (inventory.page.totalItems !== 55 || menu.page.totalItems !== 20 || !soup || !tomato || !reference ||
      tomato.onHand !== 540000 || tomato.reserved !== 0 || tomato.available !== 540000 ||
      reference.onHand !== 50000 || reference.reserved !== 0 || reference.available !== 50000 || allOrders.page.totalItems !== 500 || readyOrders.page.totalItems !== 500) {
    throw new Error('Performance fixture is not a verified clean baseline');
  }
  const recipe = get(`/recipes/${soup.id}`, manager);
  if (recipe.lines.length !== 1 || recipe.lines[0].ingredientId !== tomato.ingredientId || recipe.lines[0].quantity !== 300 || recipe.lines[0].unit !== 'g') throw new Error('Unexpected Tomato Soup recipe');
  return { manager, waiter, menuItemId: soup.id };
}

function classify(response, route, key) {
  if (response.status === 0 && (response.error_code === 1050 || /timeout/i.test(response.error || ''))) return { outcome: 'timeout' };
  const expectedStatus = route === 'orders_create' ? 201 : 200;
  if (response.status !== expectedStatus) return { outcome: 'unexpected' };
  try {
    const body = response.json();
    if (route === 'orders_create') {
      if (typeof body.id !== 'string' || body.status !== 'PENDING' || body.note !== key || body.items?.length !== 1 || body.items[0].quantity !== 1) return { outcome: 'unexpected' };
      return { outcome: 'success', orderId: body.id };
    }
    return { outcome: Array.isArray(body.items) && typeof body.page?.totalItems === 'number' ? 'success' : 'unexpected' };
  } catch (_) {
    return { outcome: 'unexpected' };
  }
}

export default function (data) {
  const progress = exec.scenario.progress;
  if (mode === 'formal' && progress >= 1) return;
  // Classify by request start. The executor's progress is relative to the 360-second load scenario,
  // so authentication/setup and the end-of-run completion window do not extend measurement.
  const phase = mode === 'smoke' ? 'smoke' : progress < 1 / 6 ? 'warmup' : 'measurement';
  const route = routes[mix[exec.scenario.iterationInTest % mix.length]];
  const metric = metrics[phase][route];
  const identity = { run_id: runId, attempt_id: String(exec.scenario.iterationInTest), vu: String(exec.vu.idInTest) };
  const key = route === 'orders_create' ? `s4perf-${runId}-${identity.vu}-${identity.attempt_id}` : undefined;
  const elapsed = mode === 'formal' ? progress * 360000 : exec.instance.currentTestRunDuration;
  metric.attempts.add(1, { ...identity, elapsed_ms: String(elapsed), active_vus: String(exec.instance.vusActive) });
  let response;
  if (route === 'orders_create') {
    postAttempt.add(1, { ...identity, phase, key });
    response = http.post(`${origin}/v1/orders`, JSON.stringify({ note: key, items: [{ menuItemId: data.menuItemId, quantity: 1 }] }), params(data.waiter, phase, route, key, identity));
  } else {
    const path = route === 'orders_read' ? 'orders' : 'inventory';
    response = http.get(`${origin}/v1/${path}?page=1&size=20`, params(data.manager, phase, route, undefined, identity));
  }
  const result = classify(response, route, key);
  if (result.outcome === 'success') {
    metric.successes.add(1, identity);
    metric.latency.add(response.timings.duration, identity);
  } else if (result.outcome === 'timeout') metric.timeouts.add(1, identity);
  else metric.unexpected.add(1, identity);
  if (key) postOutcome.add(1, { ...identity, phase, key, outcome: result.outcome, http_status: String(response.status), order_id: result.orderId || '' });
  sleep(1);
  iterationComplete.add(mode === 'formal' ? exec.scenario.progress * 360000 : exec.instance.currentTestRunDuration, { ...identity, phase, endpoint: route });
}

export function handleSummary(data) {
  const result = { mode, runId, phases: {}, execution: { testRunDurationMs: data.state?.testRunDurationMs ?? null } };
  for (const phase of phases) {
    result.phases[phase] = {};
    for (const route of routes) {
      const prefix = `${phase}_${route}`;
      const count = suffix => data.metrics[`${prefix}_${suffix}`]?.values.count ?? 0;
      const attempts = count('attempts');
      const successes = count('successes');
      const unexpected = count('unexpected');
      const timeouts = count('timeouts');
      result.phases[phase][route] = {
        attempts, successes, unexpected, timeouts, incomplete: attempts - successes - unexpected - timeouts,
        p95Ms: successes ? data.metrics[`${prefix}_successful_latency_ms`]?.values['p(95)'] ?? null : null,
      };
    }
  }
  const measured = Object.values(result.phases.measurement);
  const attempts = measured.reduce((total, route) => total + route.attempts, 0);
  const failures = measured.reduce((total, route) => total + route.unexpected + route.timeouts, 0);
  const incomplete = measured.reduce((total, route) => total + route.incomplete, 0);
  const sufficient = measured.every(route => route.successes >= 200 && Number.isFinite(route.p95Ms) && route.p95Ms >= 0);
  const errorRate = attempts ? failures / attempts : null;
  const violatesLatency = measured.some((route, index) => route.successes >= 200 && route.p95Ms !== null && route.p95Ms > (index === 2 ? 3000 : 2000));
  result.measurement = { attempts, failures, incomplete, errorRate, sufficient, latencyVerdict: mode !== 'formal' ? 'NOT RUN' : errorRate > 0.01 || violatesLatency ? 'FAIL' : !sufficient || incomplete !== 0 ? 'INCONCLUSIVE' : 'PASS' };
  result.finalVerdict = mode === 'smoke' ? 'NOT RUN' : 'PENDING SQL AND ATTEMPT RECONCILIATION';
  return { stdout: JSON.stringify(result, null, 2) + '\n', [__ENV.PERF_SUMMARY_PATH || 'performance-summary.json']: JSON.stringify(result, null, 2) + '\n' };
}
