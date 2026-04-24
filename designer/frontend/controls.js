import GUI from './vendor/lil-gui.esm.js';

function setControllerInteractivity(controller, enabled) {
  controller.domElement.style.pointerEvents = enabled ? 'auto' : 'none';
  controller.domElement.style.opacity = enabled ? '1' : '0.45';
}

function makeReadOnly(controller) {
  controller.domElement.style.pointerEvents = 'none';
  controller.domElement.style.opacity = '0.72';
}

export function createControlPanel({ container, state, results, handlers }) {
  const gui = new GUI({
    container,
    title: 'Calculation board',
    width: 320,
  });

  gui.domElement.classList.add('sim-gui');

  const coreFolder = gui.addFolder('Core');
  coreFolder
    .add(state, 'material', {
      'Uranium-235': 'U235',
      'Plutonium-239': 'Pu239',
    })
    .name('assembly')
    .onChange(() => handlers.onSimulate({ sweep: true }));

  coreFolder
    .add(state, 'coreRadiusCm', 1, 20, 0.05)
    .name('radius (cm)')
    .onFinishChange(() => handlers.onSimulate({ sweep: true }));

  const reflectorFolder = gui.addFolder('Reflector');
  const tamperToggle = reflectorFolder
    .add(state, 'tamperEnabled')
    .name('tamper engaged')
    .onChange(() => {
      syncReflectorState();
      handlers.onSimulate({ sweep: true });
    });

  const tamperMaterial = reflectorFolder
    .add(state, 'tamperMaterial', {
      'Natural uranium': 'NatU',
      Beryllium: 'Be',
    })
    .name('tamper metal')
    .onChange(() => handlers.onSimulate({ sweep: true }));

  const tamperThickness = reflectorFolder
    .add(state, 'tamperThicknessCm', 0, 20, 0.1)
    .name('thickness (cm)')
    .onFinishChange(() => handlers.onSimulate({ sweep: true }));

  const displayFolder = gui.addFolder('Display');
  displayFolder
    .add(state, 'colormap', {
      Plasma: 'plasma',
      Inferno: 'inferno',
      Viridis: 'viridis',
    })
    .name('flux palette')
    .onChange(() => handlers.onDisplayChange());

  displayFolder
    .add(state, 'particleCount', 1500, 5000, 250)
    .name('particles')
    .onFinishChange(() => handlers.onDisplayChange());

  displayFolder
    .add(state, 'autoRotate')
    .name('orbit drift')
    .onChange(() => handlers.onDisplayChange());

  const resultsFolder = gui.addFolder('Results');
  const resultControllers = [
    resultsFolder.add(results, 'kEff').name('k_eff').listen(),
    resultsFolder.add(results, 'status').name('state').listen(),
    resultsFolder.add(results, 'criticalRadiusCm').name('crit. radius').listen(),
    resultsFolder.add(results, 'criticalMassKg').name('crit. mass').listen(),
    resultsFolder.add(results, 'bMaterialSq').name('B_mat²').listen(),
    resultsFolder.add(results, 'bGeometricSq').name('B_geom²').listen(),
  ];
  resultControllers.forEach(makeReadOnly);

  function syncReflectorState() {
    const enabled = state.tamperEnabled;
    setControllerInteractivity(tamperMaterial, enabled);
    setControllerInteractivity(tamperThickness, enabled);
    tamperToggle.updateDisplay();
  }

  coreFolder.open();
  reflectorFolder.open();
  displayFolder.open();
  resultsFolder.open();
  syncReflectorState();

  return gui;
}
