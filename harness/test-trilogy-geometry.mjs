/* Offline geometry regressions for the seven Moon-trilogy review findings.
 * Uses the actual vendored Three.js, engine Moon, scene decorators and camera.
 * The DOM fixture only supplies caption/canvas storage; it neither draws nor
 * substitutes geometry, shaders, transforms, or the camera interpolation.
 * These checks are NOT WebGL screenshots or physical-device acceptance.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import * as THREE from '../vendor/three/three.module.js';
import { Rng, TIER_TABLE } from '../engine/seed.js';
import { createCamera } from '../engine/camera.js';
import * as helpers from '../scenes/scene-helpers.js';
import * as F from '../scenes/formation/formation.js';
import * as E from '../scenes/eclipses/eclipses.js';
import * as P from '../scenes/phases/phases.js';
import { tidalState } from '../scenes/tidallock/tidal.js';
import { FORMATION_SCENE } from '../scenes/formation/formation-config.js';
import { ECLIPSE_SCENE } from '../scenes/eclipses/eclipses-config.js';
import { PHASES_SCENE } from '../scenes/phases/phases-config.js';
import { TIDAL_SCENE } from '../scenes/tidallock/tidallock-config.js';

register('./vendor-three-loader.mjs', import.meta.url);
const { buildMoon, EARTHSHINE } = await import('../engine/moon.js');

globalThis.window = {};
globalThis.document = {
  body: { appendChild() {} },
  createElement(tag) {
    if (tag === 'canvas') {
      const context = {
        createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
        putImageData() {},
        createRadialGradient: () => ({ addColorStop() {} }),
        fillRect() {},
      };
      return { getContext: () => context };
    }
    return { style: {}, querySelector: () => ({ textContent: '' }) };
  },
};

const near = (actual, expected, epsilon = 1e-9, label = '') =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${label}: ${actual} != ${expected}`);
const vec = (p) => new THREE.Vector3(p.x, p.y, p.z);
const fixtures = new Map();

function fixture(config) {
  if (fixtures.has(config.id)) return fixtures.get(config.id);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 390 / 844, 0.1, 10000);
  const moon = buildMoon(new Rng(7), { resolution: 16, radius: 151 });
  const env = { group: new THREE.Group() };
  scene.add(moon.group, env.group);
  const ctl = createCamera({ chapters: config.chapters });
  config.decorate({ moon, env, camera, scene, THREE, seed: 7, config });
  const value = {
    moon, scene, camera,
    at(t, tier = 'cinematic') {
      // Same order as the real host: tier, camera, Moon staging, world matrices.
      moon.setMeshMode(TIER_TABLE[tier].moonMesh === 'sphere' ? 'sphere' : 'disc');
      const chapterT = t * (config.chapterCount - 1);
      const state = ctl.evaluateAt(chapterT);
      camera.position.copy(vec(state.position));
      camera.lookAt(vec(state.lookTarget));
      camera.fov = state.fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      moon.setChapter(chapterT);
      scene.updateMatrixWorld(true);
      return state;
    },
  };
  fixtures.set(config.id, value);
  return value;
}

test('disc tiers remain camera-facing through spin, scrubbing and sphere/disc transitions', () => {
  for (const config of [ECLIPSE_SCENE, PHASES_SCENE, TIDAL_SCENE]) {
    const f = fixture(config);
    for (const t of [0.25, 0.63, 0, 1, 0.31, 0.25]) {
      f.at(t, 'cinematic');
      const spin = config === ECLIPSE_SCENE ? E.moonAngleAt(t)
        : config === PHASES_SCENE ? P.moonAngleAt(t)
          : tidalState(t).spinAngle + tidalState(t).libration;
      near(f.moon.group.rotation.y, -spin, 1e-9, `${config.id} sphere spin`);
      for (const tier of ['efficient', 'still']) {
        f.at(t, tier);
        assert.equal(f.moon.disc.visible, true);
        const normal = new THREE.Vector3(0, 0, 1).transformDirection(f.moon.disc.matrixWorld);
        const toCamera = f.camera.getWorldPosition(new THREE.Vector3())
          .sub(f.moon.disc.getWorldPosition(new THREE.Vector3())).normalize();
        near(normal.dot(toCamera), 1, 1e-9, `${config.id}/${tier} t=${t} facing`);
        const first = f.moon.disc.matrixWorld.toArray();
        f.at(0.81, 'balanced');
        f.at(t, tier);
        f.moon.disc.matrixWorld.toArray().forEach((v, i) => near(v, first[i], 1e-9, 'replay pose'));
      }
    }
  }
});

test('totality actually covers the Sun from the chapter camera and shares its peak clock', () => {
  const f = fixture(ECLIPSE_SCENE);
  for (const t of [E.ECLIPSE.T_SOLAR, 1 / 6]) {
    f.at(t);
    const eye = f.camera.getWorldPosition(new THREE.Vector3());
    const moon = f.moon.sphere.getWorldPosition(new THREE.Vector3()).sub(eye);
    const sun = new THREE.Vector3(E.ECLIPSE.SUN_DIST, 0, 0).sub(eye);
    const separation = moon.angleTo(sun);
    const moonRadius = Math.asin(E.ECLIPSE.MOON_R / moon.length());
    const sunRadius = Math.asin(E.ECLIPSE.SUN_R / sun.length());
    assert.ok(separation + sunRadius <= moonRadius,
      `t=${t}: separation ${separation}, Sun radius ${sunRadius}, Moon radius ${moonRadius}`);
    assert.ok(moon.length() < sun.length());
    assert.ok(eye.length() > E.ECLIPSE.EARTH_R);
    const sunNdc = new THREE.Vector3(E.ECLIPSE.SUN_DIST, 0, 0).project(f.camera);
    near(sunNdc.x, 0, 1e-9, 'totality Sun horizontal center');
    near(sunNdc.y, 0, 1e-9, 'totality Sun vertical center');
  }
  near(E.ECLIPSE.T_SOLAR, 1 / 6);
  near(E.ECLIPSE.T_LUNAR, 2 / 3);
});

test('phase earthshine reaches both actual shader uniforms and survives replay/color updates', () => {
  const f = fixture(PHASES_SCENE);
  for (const t of [0.5, 0.125, 0, 0.875, 1, 0.5]) {
    f.at(t, 'efficient');
    const expected = EARTHSHINE.map((v) => v * P.earthshineAt(t) * 1.6);
    for (const mesh of [f.moon.sphere, f.moon.disc]) {
      mesh.material.uniforms.uEarthshine.value.toArray()
        .forEach((v, i) => near(v, expected[i], 1e-12, `earthshine at ${t}`));
    }
    f.moon.setColorTemp(0.4);
    f.moon.sphere.material.uniforms.uEarthshine.value.toArray()
      .forEach((v, i) => near(v, expected[i], 1e-12, 'color preserves phase gain'));
  }
  const canonical = buildMoon(new Rng(7), { resolution: 16 });
  canonical.setChapter(12).setColorTemp(0);
  assert.deepEqual(canonical.sphere.material.uniforms.uEarthshine.value.toArray(), EARTHSHINE);
  canonical.dispose();
});

test('chapter look azimuths cross atan2 seams by the short arc without changing directions', () => {
  for (const config of [FORMATION_SCENE, ECLIPSE_SCENE, PHASES_SCENE]) {
    for (let i = 1; i < config.chapters.length; i++) {
      const delta = config.chapters[i].camera.lookAz - config.chapters[i - 1].camera.lookAz;
      assert.ok(Math.abs(delta) <= Math.PI + 1e-12, `${config.id} chapter ${i + 1} turns ${delta}`);
    }
  }
  const input = [3.12, -3.10, -2.7, 3.1, 9.2].map((lookAz, i) =>
    helpers.makeChapter(i + 1, 'test', '', { lookAz, lookEl: 0.1, az: 0, el: 0, dist: 1, fov: 55 }, 1));
  const before = JSON.stringify(input);
  const output = helpers.unwrapChapterLooks(input);
  assert.equal(JSON.stringify(input), before);
  assert.ok(Object.isFrozen(output));
  for (let i = 0; i < output.length; i++) {
    assert.ok(Object.isFrozen(output[i]) && Object.isFrozen(output[i].camera));
    near(Math.sin(output[i].camera.lookAz), Math.sin(input[i].camera.lookAz));
    near(Math.cos(output[i].camera.lookAz), Math.cos(input[i].camera.lookAz));
    if (i) assert.ok(Math.abs(output[i].camera.lookAz - output[i - 1].camera.lookAz) <= Math.PI);
  }
  // Real camera projection, including the engine's absolute lookTarget.
  const f = fixture(PHASES_SCENE);
  for (let i = 0; i <= 256; i++) {
    const t = i / 256;
    f.at(t, 'still');
    const mp = f.moon.sphere.getWorldPosition(new THREE.Vector3()).project(f.camera);
    assert.ok(Math.abs(mp.x) < 0.9 && Math.abs(mp.y) < 0.9 && mp.z < 1,
      `phase Moon leaves the portrait frame at ${t}: ${mp.toArray()}`);
  }
});

test('Moon umbra extends away from the Sun throughout the inclined orbit', () => {
  const f = fixture(ECLIPSE_SCENE);
  const umbra = f.scene.children.find((o) => o.geometry?.type === 'ConeGeometry'
    && o.geometry.parameters.radius === 10);
  assert.ok(umbra, 'actual scene umbra');
  // Average the actual base ring, excluding its duplicated UV seam. This
  // checks the translated/rotated geometry as well as the object quaternion.
  const positions = umbra.geometry.attributes.position;
  const segments = umbra.geometry.parameters.radialSegments;
  const localBase = new THREE.Vector3();
  for (let i = segments + 1; i <= segments * 2; i++) {
    localBase.add(new THREE.Vector3().fromBufferAttribute(positions, i));
  }
  localBase.divideScalar(segments);
  const localApex = new THREE.Vector3().fromBufferAttribute(positions, 0);
  for (const t of [0, E.ECLIPSE.T_SOLAR, 0.4, E.ECLIPSE.T_LUNAR, 0.9, 1, 0.4]) {
    f.at(t);
    const apex = umbra.localToWorld(localApex.clone());
    const base = umbra.localToWorld(localBase.clone());
    const expected = vec(E.moonPosAt(t)).sub(new THREE.Vector3(E.ECLIPSE.SUN_DIST, 0, 0)).normalize();
    near(base.sub(apex).normalize().dot(expected), 1, 1e-9, `shadow direction at ${t}`);
    near(apex.distanceTo(f.moon.sphere.getWorldPosition(new THREE.Vector3())), 0);
  }
});

test('Theia first touches Earth at impact; flash is the shared surface contact facing the camera', () => {
  const { EARTH_R, THEIA_R, T_IMPACT } = F.FORMATION;
  const contactRadius = EARTH_R + THEIA_R;
  for (let i = 0; i < 10000; i++) {
    const t = T_IMPACT * i / 10000;
    assert.ok(vec(F.theiaAt(t)).length() >= contactRadius,
      `Theia penetrates Earth before impact at ${t}`);
  }
  const center = vec(F.theiaAt(T_IMPACT - 1e-10));
  near(center.length(), contactRadius, 1e-5, 'first-contact limit');
  assert.equal(F.theiaAt(T_IMPACT), null);
  assert.equal(F.theiaAt(1), null);
  const f = fixture(FORMATION_SCENE);
  f.at(T_IMPACT);
  const flash = f.scene.children.find((o) => o.isSprite);
  assert.ok(flash, 'actual impact sprite');
  near(flash.position.length(), EARTH_R, 1e-9, 'flash on Earth surface');
  near(flash.position.distanceTo(center), THEIA_R, 1e-5, 'same point on Theia surface');
  const towardEye = f.camera.position.clone().sub(flash.position);
  assert.ok(towardEye.dot(flash.position) > 0, 'impact point faces chapter camera');
  const ndc = flash.position.clone().project(f.camera);
  assert.ok(Math.abs(ndc.x) < 0.9 && Math.abs(ndc.y) < 0.9 && ndc.z < 1);
  const theia = f.scene.children.find((o) => o.geometry?.type === 'SphereGeometry'
    && o.geometry.parameters.radius === THEIA_R);
  for (const t of [0.29, 0, 0.2, T_IMPACT, 0.29]) {
    f.at(t);
    const expected = F.theiaAt(t);
    assert.equal(theia.visible, !!expected);
    if (expected) near(theia.position.distanceTo(vec(expected)), 0);
  }
});

test('hidden engine Moon disables the formation grain mask through all tier and seek paths', () => {
  const f = fixture(FORMATION_SCENE);
  for (const tier of Object.keys(TIER_TABLE)) {
    for (const t of [0, 0.33, 0.8, 1, 0.1]) {
      f.at(t, tier);
      assert.equal(f.moon.group.visible, false);
      const projected = f.moon.projectedDisc(f.camera, 390, 844);
      assert.equal(projected.rPx, 0, `hidden mask ${tier} at ${t}`);
      assert.ok(Object.values(projected).every(Number.isFinite));
    }
  }
  const canonical = buildMoon(new Rng(7), { resolution: 16 });
  f.camera.position.set(0, 0, 800);
  f.camera.lookAt(0, 0, 0);
  f.camera.updateMatrixWorld();
  assert.ok(canonical.projectedDisc(f.camera, 390, 844).rPx > 0);
  const parent = new THREE.Group();
  parent.add(canonical.group);
  parent.visible = false;
  assert.equal(canonical.projectedDisc(f.camera, 390, 844).rPx, 0);
  parent.visible = true;
  assert.ok(canonical.projectedDisc(f.camera, 390, 844).rPx > 0);
  canonical.dispose();
});
