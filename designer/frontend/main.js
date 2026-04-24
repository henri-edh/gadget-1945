const state = {
  material: 'U235',
  coreRadiusCm: 8.37,
  tamperEnabled: true,
  tamperMaterial: 'NatU',
  tamperThicknessCm: 10,
  colormap: 'plasma',
  particleCount: 5000,
  autoRotate: true,
};

const results = {
  kEff: '—',
  status: 'awaiting run',
  criticalRadiusCm: '—',
  criticalMassKg: '—',
  bMaterialSq: '—',
  bGeometricSq: '—',
};

const sceneHost = document.querySelector('#scene');
const chartCanvas = document.querySelector('#flux-chart');
const statusLamp = document.querySelector('[data-status-lamp]');
const statusText = document.querySelector('[data-status-text]');
const statusChip = document.querySelector('[data-status-chip]');
const kEffValue = document.querySelector('[data-k-eff]');
const criticalRadiusValue = document.querySelector('[data-critical-radius]');
const criticalMassValue = document.querySelector('[data-critical-mass]');
const savingsValue = document.querySelector('[data-savings]');
const statusTextSecondary = document.querySelector('[data-status-text-secondary]');
const boundaryValue = document.querySelector('[data-boundary]');
const sweepNote = document.querySelector('[data-sweep-note]');
const materialNote = document.querySelector('[data-material-note]');
const aboutToggle = document.querySelector('[data-about-toggle]');
const aboutBody = document.querySelector('[data-about-body]');
const drawerToggle = document.querySelector('[data-drawer-toggle]');
const drawerLabel = document.querySelector('[data-drawer-label]');
const drawerIcon = document.querySelector('[data-drawer-icon]');
const sidebar = document.querySelector('[data-sidebar]');
const guiHost = document.querySelector('#gui-host');
const sceneMessage = document.querySelector('[data-scene-message]');
const chartMessage = document.querySelector('[data-chart-message]');
const controlsFallback = document.querySelector('[data-controls-fallback]');

let materialsCatalog = null;
let pendingSimulation = null;
let pendingSweep = null;
let latestSimulation = null;
let sphere = null;
let profile = null;
let controlsReady = false;

function formatStatus(status) {
  return status.replace(/(^\w|\s\w)/g, (match) => match.toUpperCase());
}

function setSceneMessage(message, tone = 'info', hidden = false) {
  sceneMessage.textContent = message;
  sceneMessage.dataset.tone = tone;
  sceneMessage.hidden = hidden;
}

function setChartMessage(message, hidden = false) {
  chartMessage.textContent = message;
  chartMessage.hidden = hidden;
}

function setControlsMessage(message, hidden = false) {
  controlsFallback.textContent = message;
  controlsFallback.hidden = hidden;
}

function setStatusAppearance(status) {
  statusLamp.dataset.state = status;
  statusText.textContent = status;
  statusChip.dataset.state = status;
  statusChip.textContent = formatStatus(status);
  if (statusTextSecondary) {
    statusTextSecondary.textContent = formatStatus(status);
  }
}

function setDrawerState(open) {
  sidebar.dataset.open = String(open);
  const label = open ? 'Close instrument panel' : 'Open instrument panel';
  drawerLabel.textContent = label;
  drawerIcon.textContent = open ? '←' : '→';
  drawerToggle.setAttribute('aria-expanded', String(open));
}

function payloadFromState() {
  return {
    material: state.material,
    core_radius_cm: Number(state.coreRadiusCm),
    reflector: {
      enabled: Boolean(state.tamperEnabled),
      material: state.tamperMaterial,
      thickness_cm: Number(state.tamperThicknessCm),
    },
    radial_points: 240,
  };
}

function updateResults(simulation) {
  latestSimulation = simulation;
  const statusLabel = simulation.status;
  results.kEff = simulation.k_eff.toFixed(4);
  results.status = statusLabel;
  results.criticalRadiusCm = `${simulation.critical_radius_cm.toFixed(2)} cm`;
  results.criticalMassKg = `${simulation.critical_mass_kg.toFixed(1)} kg`;
  results.bMaterialSq = simulation.b_material_sq.toFixed(4);
  results.bGeometricSq = simulation.b_geometric_sq.toFixed(4);

  setStatusAppearance(statusLabel);
  kEffValue.textContent = simulation.k_eff.toFixed(4);
  criticalRadiusValue.textContent = `${simulation.critical_radius_cm.toFixed(2)} cm`;
  criticalMassValue.textContent = `${simulation.critical_mass_kg.toFixed(1)} kg`;
  savingsValue.textContent = `${simulation.reflector_savings_cm.toFixed(2)} cm saved`;
  boundaryValue.textContent = `${simulation.extrapolated_boundary_cm.toFixed(2)} cm extrapolated boundary`; 

  if (sphere) {
    sphere.update(simulation, state);
    setSceneMessage('', 'info', true);
  } else {
    setSceneMessage(
      `${simulation.material_label} solved. ${formatStatus(simulation.status)} at k_eff ${simulation.k_eff.toFixed(4)}.`,
      'warning',
      false,
    );
  }

  if (profile) {
    profile.update(simulation);
    setChartMessage('', true);
  } else {
    setChartMessage(`Flux solved across ${simulation.r.length} radial points.`, false);
  }

  const noteGroup = materialsCatalog?.fissile?.[state.material];
  if (noteGroup) {
    const tamperLabel = simulation.reflector_label ? `${simulation.reflector_label} engaged.` : 'Bare sphere.';
    materialNote.textContent = `${noteGroup.label}: ${tamperLabel} ${noteGroup.source_note}`;
  }
}

async function fetchJSON(url, options) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return response.json();
}

async function refreshSimulation({ sweep = false } = {}) {
  pendingSimulation?.abort();
  const controller = new AbortController();
  pendingSimulation = controller;
  setStatusAppearance('solving…');
  setSceneMessage('Solving diffusion field…', 'info', false);
  setChartMessage('Tracing radial flux profile…', false);

  try {
    const simulation = await fetchJSON('/api/simulate', {
      method: 'POST',
      body: JSON.stringify(payloadFromState()),
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;
    updateResults(simulation);
    if (sweep) {
      refreshSweep();
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    setStatusAppearance('calculation fault');
    setSceneMessage('The solver failed to return a diffusion field.', 'error', false);
    setChartMessage('Flux profile unavailable.', false);
    console.error(error);
  }
}

async function refreshSweep() {
  pendingSweep?.abort();
  const controller = new AbortController();
  pendingSweep = controller;

  try {
    const sweep = await fetchJSON('/api/sweep', {
      method: 'POST',
      body: JSON.stringify({
        material: state.material,
        reflector: {
          enabled: state.tamperEnabled,
          material: state.tamperMaterial,
          thickness_cm: state.tamperThicknessCm,
        },
        radius_min_cm: 1,
        radius_max_cm: 20,
        steps: 80,
      }),
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;
    const nearestIndex = sweep.k_eff.findIndex((value) => value >= 1);
    if (nearestIndex >= 0) {
      sweepNote.textContent = `Radius sweep 1–20 cm crosses k_eff = 1 near ${sweep.radius_cm[nearestIndex].toFixed(2)} cm.`;
    } else {
      const peak = Math.max(...sweep.k_eff);
      sweepNote.textContent = `Radius sweep remains subcritical across 1–20 cm. Peak k_eff ≈ ${peak.toFixed(3)}.`;
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      sweepNote.textContent = 'Radius sweep unavailable.';
      console.error(error);
    }
  }
}

function onDisplayChange() {
  if (latestSimulation && sphere) {
    sphere.update(latestSimulation, state);
  }
}

function toggleAbout() {
  const open = aboutBody.hidden;
  aboutBody.hidden = !open;
  aboutToggle.setAttribute('aria-expanded', String(open));
}

function toggleDrawer() {
  const isOpen = sidebar.dataset.open === 'true';
  setDrawerState(!isOpen);
}

async function initializeVisualModules() {
  const imports = await Promise.allSettled([
    import('./FluxSphere.js'),
    import('./FluxProfile.js'),
    import('./controls.js'),
  ]);

  const [sphereImport, profileImport, controlsImport] = imports;

  if (sphereImport.status === 'fulfilled') {
    try {
      sphere = new sphereImport.value.default(sceneHost);
      setSceneMessage('3D cutaway engaged.', 'info', false);
    } catch (error) {
      setSceneMessage('3D scene unavailable in this browser. Calculations remain live.', 'warning', false);
      console.error(error);
    }
  } else {
    setSceneMessage('3D modules failed to load. Calculations remain live.', 'warning', false);
    console.error(sphereImport.reason);
  }

  if (profileImport.status === 'fulfilled') {
    try {
      profile = new profileImport.value.default(chartCanvas);
      setChartMessage('Awaiting initial flux trace…', false);
    } catch (error) {
      setChartMessage('Flux chart unavailable in this browser.', false);
      console.error(error);
    }
  } else {
    setChartMessage('Flux chart module failed to load.', false);
    console.error(profileImport.reason);
  }

  if (controlsImport.status === 'fulfilled') {
    try {
      controlsImport.value.createControlPanel({
        container: guiHost,
        state,
        results,
        handlers: {
          onSimulate: refreshSimulation,
          onDisplayChange,
        },
      });
      controlsReady = true;
      setControlsMessage('', true);
    } catch (error) {
      setControlsMessage('Control surface failed to initialize.', false);
      console.error(error);
    }
  } else {
    setControlsMessage('Control surface module failed to load.', false);
    console.error(controlsImport.reason);
  }
}

async function bootstrap() {
  setStatusAppearance('initializing');
  setSceneMessage('Loading visualization systems…', 'info', false);
  setChartMessage('Preparing charting engine…', false);
  setControlsMessage('Preparing calculation board controls…', false);

  if (window.innerWidth > 980) {
    setDrawerState(true);
  }

  await initializeVisualModules();
  materialsCatalog = await fetchJSON('/api/materials');

  if (!controlsReady) {
    setControlsMessage('Controls unavailable; calculations still update from the default assembly.', false);
  }

  await refreshSimulation({ sweep: true });
}

aboutToggle.addEventListener('click', toggleAbout);
drawerToggle.addEventListener('click', toggleDrawer);
window.addEventListener('resize', () => {
  if (window.innerWidth > 980) {
    setDrawerState(true);
  }
});

bootstrap().catch((error) => {
  setStatusAppearance('startup fault');
  setSceneMessage('Startup fault: the simulator shell loaded, but initialization did not complete.', 'error', false);
  setChartMessage('Startup fault.', false);
  setControlsMessage('Startup fault.', false);
  console.error(error);
});
