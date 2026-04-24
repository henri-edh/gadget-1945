import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const COLORMAPS = {
  plasma: ['#2b0a53', '#7f02a7', '#d14c73', '#f89f4b', '#fff0ad'],
  inferno: ['#1b0d3a', '#642282', '#a02c5c', '#e0592f', '#ffd34d'],
  viridis: ['#432067', '#2a6f97', '#32b67a', '#8bd646', '#ffe460'],
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sampleColor(mapName, value) {
  const stops = COLORMAPS[mapName] ?? COLORMAPS.plasma;
  const clamped = Math.min(1, Math.max(0, value));
  const scaled = clamped * (stops.length - 1);
  const lower = Math.floor(scaled);
  const upper = Math.min(stops.length - 1, lower + 1);
  const localT = scaled - lower;
  const c0 = new THREE.Color(stops[lower]);
  const c1 = new THREE.Color(stops[upper]);
  return new THREE.Color(
    lerp(c0.r, c1.r, localT),
    lerp(c0.g, c1.g, localT),
    lerp(c0.b, c1.b, localT),
  ).lerp(new THREE.Color('#ffb05b'), 0.12);
}

function sampleFlux(simulation, radiusCm) {
  const radius = Math.max(0, Math.min(radiusCm, simulation.extrapolated_boundary_cm));
  const step = simulation.extrapolated_boundary_cm / Math.max(simulation.r.length - 1, 1);
  const index = Math.min(simulation.phi.length - 1, Math.max(0, Math.round(radius / Math.max(step, 1e-6))));
  return simulation.phi[index] ?? 0;
}

function applyVertexColors(geometry, scaleRadiusCm, simulation, mapName) {
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const normalizedRadius = Math.sqrt(x * x + y * y + z * z);
    const actualRadius = normalizedRadius * scaleRadiusCm;
    const flux = sampleFlux(simulation, actualRadius);
    const color = sampleColor(mapName, flux);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.attributes.color.needsUpdate = true;
}

function buildUnitLoop(segments = 160) {
  return Array.from({ length: segments }, (_, index) => {
    const theta = (index / segments) * Math.PI * 2;
    return new THREE.Vector3(0.02, Math.cos(theta), Math.sin(theta));
  });
}

export default class FluxSphere {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0e0906');
    this.scene.fog = new THREE.Fog('#0e0906', 24, 72);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    this.camera.position.set(11, 7, 12.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.8;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 36;
    this.controls.target.set(0, 0, 0);

    this.clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);

    this.scene.add(new THREE.AmbientLight('#efb972', 0.95));

    const keyLight = new THREE.DirectionalLight('#ffd39b', 1.9);
    keyLight.position.set(7, 10, 10);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#ff8147', 1.25);
    fillLight.position.set(-6, -3, 5);
    this.scene.add(fillLight);

    const edgeLight = new THREE.DirectionalLight('#6dc7ff', 0.55);
    edgeLight.position.set(-12, 5, -5);
    this.scene.add(edgeLight);

    this.reactivityLight = new THREE.PointLight('#f5b25b', 6.8, 60, 2);
    this.reactivityLight.position.set(0, 0, 0);
    this.scene.add(this.reactivityLight);

    this.backdropGlow = new THREE.Mesh(
      new THREE.SphereGeometry(18, 64, 48),
      new THREE.MeshBasicMaterial({
        color: '#8f4d23',
        transparent: true,
        opacity: 0.06,
        side: THREE.BackSide,
      }),
    );
    this.scene.add(this.backdropGlow);

    this.coreGroup = new THREE.Group();
    this.scene.add(this.coreGroup);

    this.grid = new THREE.PolarGridHelper(18, 12, 14, 64, '#8f6734', '#302012');
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.y = -10.5;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.46;
    this.scene.add(this.grid);

    this.coreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 72),
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        emissive: new THREE.Color('#4b1206'),
        emissiveIntensity: 1.1,
        metalness: 0.02,
        roughness: 0.34,
        clearcoat: 0.2,
        transmission: 0.04,
        side: THREE.DoubleSide,
        clippingPlanes: [this.clipPlane],
      }),
    );
    this.coreGroup.add(this.coreMesh);

    this.coreHalo = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 72, 56),
      new THREE.MeshBasicMaterial({
        color: '#ffb962',
        transparent: true,
        opacity: 0.15,
        side: THREE.BackSide,
        clippingPlanes: [this.clipPlane],
      }),
    );
    this.coreGroup.add(this.coreHalo);

    this.coreSection = new THREE.Mesh(
      new THREE.CircleGeometry(1, 120),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
      }),
    );
    this.coreSection.rotation.y = Math.PI / 2;
    this.coreGroup.add(this.coreSection);

    this.coreOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.SphereGeometry(1, 36, 24)),
      new THREE.LineBasicMaterial({ color: '#ffd28a', transparent: true, opacity: 0.34 }),
    );
    this.coreGroup.add(this.coreOutline);

    this.shellMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 72),
      new THREE.MeshPhysicalMaterial({
        color: '#98c2d7',
        emissive: new THREE.Color('#1a4058'),
        emissiveIntensity: 0.2,
        metalness: 0.03,
        roughness: 0.24,
        transmission: 0.08,
        opacity: 0.22,
        transparent: true,
        side: THREE.DoubleSide,
        clippingPlanes: [this.clipPlane],
      }),
    );
    this.shellMesh.visible = false;
    this.coreGroup.add(this.shellMesh);

    this.shellSection = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1, 160),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      }),
    );
    this.shellSection.rotation.y = Math.PI / 2;
    this.shellSection.visible = false;
    this.coreGroup.add(this.shellSection);

    this.shellOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.SphereGeometry(1, 36, 24)),
      new THREE.LineBasicMaterial({ color: '#cfe6ef', transparent: true, opacity: 0.28 }),
    );
    this.shellOutline.visible = false;
    this.coreGroup.add(this.shellOutline);

    this.interfaceLoop = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(buildUnitLoop()),
      new THREE.LineBasicMaterial({ color: '#ffe0a6', transparent: true, opacity: 0.82 }),
    );
    this.interfaceLoop.visible = false;
    this.coreGroup.add(this.interfaceLoop);

    this.particleGeometry = new THREE.BufferGeometry();
    this.particleMaterial = new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
    });
    this.particles = new THREE.Points(this.particleGeometry, this.particleMaterial);
    this.scene.add(this.particles);

    this.clock = new THREE.Clock();
    this.simulation = null;
    this.display = null;
    this.outerRadiusCm = 10;
    this.particleDirections = [];
    this.particleOffsets = [];

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.animate();
  }

  resize() {
    const width = this.container.clientWidth || 640;
    const height = this.container.clientHeight || 480;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  update(simulation, display) {
    this.simulation = simulation;
    this.display = display;
    const mapName = display.colormap;
    this.outerRadiusCm = simulation.physical_outer_radius_cm;

    this.coreMesh.scale.setScalar(simulation.core_radius_cm);
    this.coreHalo.scale.setScalar(simulation.core_radius_cm * 1.06);
    this.coreSection.scale.setScalar(simulation.core_radius_cm);
    this.coreOutline.scale.setScalar(simulation.core_radius_cm * 1.002);

    applyVertexColors(this.coreMesh.geometry, simulation.core_radius_cm, simulation, mapName);
    applyVertexColors(this.coreSection.geometry, simulation.core_radius_cm, simulation, mapName);

    const centerColor = sampleColor(mapName, 1);
    this.coreMesh.material.emissive.copy(centerColor.clone().multiplyScalar(0.45));
    this.coreHalo.material.color.copy(centerColor);
    this.coreHalo.material.opacity = simulation.status === 'supercritical' ? 0.22 : 0.16;

    const criticalityColor =
      simulation.status === 'subcritical'
        ? '#5fd087'
        : simulation.status === 'near critical'
          ? '#e6a14e'
          : '#ef5f4d';
    this.reactivityLight.color.set(criticalityColor);
    this.reactivityLight.intensity = simulation.status === 'supercritical' ? 8.6 : simulation.status === 'near critical' ? 6.2 : 4.8;

    const shellEnabled = Boolean(simulation.reflector_label && simulation.physical_outer_radius_cm > simulation.core_radius_cm);
    this.shellMesh.visible = shellEnabled;
    this.shellSection.visible = shellEnabled;
    this.shellOutline.visible = shellEnabled;
    this.interfaceLoop.visible = shellEnabled;

    if (shellEnabled) {
      this.shellMesh.scale.setScalar(simulation.physical_outer_radius_cm);
      this.shellOutline.scale.setScalar(simulation.physical_outer_radius_cm * 1.001);
      const innerRatio = simulation.core_radius_cm / simulation.physical_outer_radius_cm;
      this.shellSection.geometry.dispose();
      this.shellSection.geometry = new THREE.RingGeometry(innerRatio, 1, 160);
      this.shellSection.scale.setScalar(simulation.physical_outer_radius_cm);
      applyVertexColors(this.shellSection.geometry, simulation.physical_outer_radius_cm, simulation, mapName);
      const shellTint = sampleColor(mapName, sampleFlux(simulation, simulation.physical_outer_radius_cm));
      this.shellMesh.material.color.copy(shellTint.clone().lerp(new THREE.Color('#cbd5da'), 0.42));
      this.interfaceLoop.scale.setScalar(simulation.core_radius_cm);
    }

    this.rebuildParticles(display.particleCount);
  }

  rebuildParticles(count) {
    if (!this.simulation) return;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    this.particleDirections = new Array(count);
    this.particleOffsets = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      const direction = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
      ).normalize();
      const radius = Math.pow(Math.random(), 0.58) * this.outerRadiusCm;
      const position = direction.clone().multiplyScalar(radius);
      positions[index * 3] = position.x;
      positions[index * 3 + 1] = position.y;
      positions[index * 3 + 2] = position.z;
      const color = sampleColor(this.display.colormap, Math.max(0.12, sampleFlux(this.simulation, radius)));
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
      this.particleDirections[index] = direction;
      this.particleOffsets[index] = Math.random() * Math.PI * 2;
    }

    this.particleGeometry.dispose();
    this.particleGeometry = new THREE.BufferGeometry();
    this.particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.particles.geometry = this.particleGeometry;
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const delta = Math.min(this.clock.getDelta(), 0.033);

    if (this.simulation && this.display) {
      this.controls.autoRotate = this.display.autoRotate;
      const positions = this.particleGeometry.attributes.position;
      const colors = this.particleGeometry.attributes.color;
      if (positions && colors) {
        const stateBoost =
          this.simulation.status === 'supercritical'
            ? 1.35
            : this.simulation.status === 'near critical'
              ? 1.0
              : 0.72;

        for (let index = 0; index < positions.count; index += 1) {
          const x = positions.getX(index);
          const y = positions.getY(index);
          const z = positions.getZ(index);
          const radius = Math.sqrt(x * x + y * y + z * z);
          const direction = this.particleDirections[index];
          const localFlux = sampleFlux(this.simulation, radius);
          const leakageBias = 1 - localFlux;
          const speed = (0.5 + leakageBias * 1.8) * stateBoost * delta;

          let nextRadius = radius + speed;
          if (nextRadius > this.outerRadiusCm * 1.08) {
            nextRadius = Math.random() * 0.5;
          }

          const wobble = 0.16 * Math.sin(performance.now() * 0.0015 + this.particleOffsets[index]);
          const moved = direction
            .clone()
            .multiplyScalar(nextRadius)
            .add(new THREE.Vector3(0, wobble, -wobble * 0.45));

          positions.setXYZ(index, moved.x, moved.y, moved.z);
          const color = sampleColor(this.display.colormap, Math.max(0.08, localFlux));
          colors.setXYZ(index, color.r, color.g, color.b);
        }

        positions.needsUpdate = true;
        colors.needsUpdate = true;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
