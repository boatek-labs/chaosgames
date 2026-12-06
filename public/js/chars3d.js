/*
 * 3D character viewer (three.js, loaded from a CDN only when the section scrolls into view).
 * Each runner is built from simple shapes and animated in code:
 *   Hoops  — dribbles a basketball with real gravity and floor bounces
 *   Rocky  — punches a hanging bag that swings like a pendulum
 *   Ace    — swings a golf club and sends the ball flying
 * If a character has a "model" (.glb URL) in the game data, that model is loaded instead and its first animation plays.
 * If WebGL or the CDN isn't available, the plain character cards stay visible.
 */
import * as THREE from 'three';

const SKIN = 0x8a5a3c;
const LOOKS = {
  hoops: { body: 0xff8a1f, accent: 0x1fe3ff, pose: 'dribble' },
  rocky: { body: 0xe0245e, accent: 0xffffff, pose: 'box' },
  ace: { body: 0x18c37e, accent: 0xffd23f, pose: 'golf' },
};
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...o });
const cast = (m) => { m.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } }); return m; };

/** A stylised runner: pivot groups for shoulders, elbows, hips and knees so poses are easy to animate. */
function runner(look) {
  const root = new THREE.Group(); const body = mat(look.body); const skin = mat(SKIN); const dark = mat(0x1b1b26); const acc = mat(look.accent);
  const hips = new THREE.Group(); hips.position.y = 0.95; root.add(hips);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.42, 6, 16), body); torso.position.y = 0.38; hips.add(torso);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.03, 8, 32), acc); stripe.rotation.x = Math.PI / 2; stripe.position.y = 0.3; hips.add(stripe);
  const neck = new THREE.Group(); neck.position.y = 0.78; hips.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 18), skin); head.position.y = 0.2; neck.add(head);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.035, 8, 32), acc); band.rotation.x = Math.PI / 2 - 0.15; band.position.y = 0.28; neck.add(band);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.06), dark); visor.position.set(0, 0.22, 0.19); neck.add(visor);
  const limb = (len, r, m) => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), m); s.position.y = -len / 2; g.add(s); return g; };
  const arm = (side) => {
    const sh = new THREE.Group(); sh.position.set(0.34 * side, 0.62, 0); hips.add(sh);
    const up = limb(0.28, 0.075, body); sh.add(up);
    const el = new THREE.Group(); el.position.y = -0.32; up.add(el);
    const lo = limb(0.26, 0.065, skin); el.add(lo);
    const hand = new THREE.Group(); hand.position.y = -0.33; lo.add(hand);
    hand.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), look.pose === 'box' ? mat(0xe0245e) : skin));
    return { sh, el, hand };
  };
  const leg = (side) => {
    const hp = new THREE.Group(); hp.position.set(0.14 * side, 0, 0); hips.add(hp);
    const th = limb(0.34, 0.09, dark); hp.add(th);
    const kn = new THREE.Group(); kn.position.y = -0.4; th.add(kn);
    const sh = limb(0.32, 0.08, dark); kn.add(sh);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.28), acc); shoe.position.set(0, -0.42, 0.06); sh.add(shoe);
    return { hp, kn };
  };
  const rig = { root, hips, neck, armL: arm(1), armR: arm(-1), legL: leg(1), legR: leg(-1) };
  if (look.pose === 'box') { // boxing glove scale
    rig.armL.hand.scale.setScalar(1.5); rig.armR.hand.scale.setScalar(1.5);
  }
  cast(root); return rig;
}

/* ---------- per-character scenes ---------- */
function hoopsScene(scene, rig) {
  const R = 0.13; const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), mat(0xff6a00, { roughness: 0.8 }));
  const seams = new THREE.Mesh(new THREE.TorusGeometry(R * 1.002, 0.006, 6, 40), mat(0x111111)); ball.add(seams);
  const seams2 = seams.clone(); seams2.rotation.y = Math.PI / 2; ball.add(seams2);
  cast(ball); scene.add(ball);
  const st = { y: 0.85, v: 0, x: -0.42, z: 0.32, spin: 0 }; const G = -9.8; const HAND_Y = 0.9; const PUSH = -3.4; const BOUNCE = 0.86;
  rig.root.rotation.y = 0.25;
  return (t, dt) => {
    st.v += G * dt; st.y += st.v * dt;
    if (st.y < R) { st.y = R; st.v = -st.v * BOUNCE; }                 // floor collision with energy loss
    if (st.v > 0 && st.y > HAND_Y - 0.05) { st.v = PUSH; }            // hand meets the ball and pushes it back down
    const squash = st.y < R + 0.02 ? 0.82 : 1; ball.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    st.spin += dt * 4; ball.rotation.x = st.spin; ball.position.set(st.x, st.y, st.z);
    const reach = THREE.MathUtils.clamp((HAND_Y + 0.15 - st.y) / 0.9, 0, 1); // arm follows the ball
    rig.armR.sh.rotation.set(-0.5 - reach * 0.3, 0, -0.25); rig.armR.el.rotation.x = -0.9 + reach * 0.5;
    rig.armL.sh.rotation.set(-0.2, 0, 0.35); rig.armL.el.rotation.x = -0.6;
    const bob = Math.abs(Math.sin(t * 5.2)) * 0.04; rig.hips.position.y = 0.92 - bob;
    rig.legL.hp.rotation.x = -0.35; rig.legL.kn.rotation.x = 0.55; rig.legR.hp.rotation.x = 0.05; rig.legR.kn.rotation.x = 0.35;
    rig.hips.rotation.x = 0.12; rig.neck.rotation.y = Math.sin(t * 0.8) * 0.25;
  };
}

function rockyScene(scene, rig) {
  const stand = new THREE.Group(); scene.add(stand); stand.position.set(0, 0, 0.95);
  const steel = mat(0x55556a, { metalness: 0.6, roughness: 0.35 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.35, 12), steel); post.position.set(0.75, 1.175, 0); stand.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.05), steel); arm.position.set(0.37, 2.33, 0); stand.add(arm);
  const pivot = new THREE.Group(); pivot.position.set(0, 2.3, 0); stand.add(pivot);
  const L = 0.85; const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.35, 6), steel); chain.position.y = -0.17; pivot.add(chain);
  const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.62, 6, 18), mat(0x7b5cff, { roughness: 0.7 })); bag.position.y = -L; pivot.add(bag);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.02, 6, 24), mat(0xffffff)); ring.rotation.x = Math.PI / 2; ring.position.y = -L + 0.2; pivot.add(ring);
  cast(stand);
  const st = { th: 0, w: 0, side: 1, last: 0 }; const g = 9.8; const damp = 1.1; const PERIOD = 0.9;
  rig.root.rotation.y = 0;
  return (t, dt) => {
    // pendulum: θ'' = −(g/L)·sin θ − c·θ'
    st.w += (-(g / L) * Math.sin(st.th) - damp * st.w) * dt; st.th += st.w * dt; pivot.rotation.x = st.th;
    const phase = (t % PERIOD) / PERIOD; const cycle = Math.floor(t / PERIOD);
    const punching = cycle % 2 === 0 ? rig.armL : rig.armR; const guard = punching === rig.armL ? rig.armR : rig.armL;
    const ext = phase < 0.25 ? Math.sin((phase / 0.25) * Math.PI / 2) : phase < 0.5 ? Math.cos(((phase - 0.25) / 0.25) * Math.PI / 2) : 0;
    punching.sh.rotation.set(-0.9 - ext * 0.75, 0, 0); punching.el.rotation.x = -1.7 + ext * 1.6;
    guard.sh.rotation.set(-1.1, 0, 0); guard.el.rotation.x = -2.0;
    if (cycle !== st.last && phase > 0.24) { st.last = cycle; st.w -= 1.6; } // glove hits the bag: kick it backwards
    rig.hips.rotation.y = (punching === rig.armL ? 1 : -1) * ext * 0.35; rig.hips.position.y = 0.93 + Math.sin(t * 7) * 0.01;
    rig.legL.hp.rotation.x = -0.3; rig.legL.kn.rotation.x = 0.35; rig.legR.hp.rotation.x = 0.3; rig.legR.kn.rotation.x = 0.25;
    bag.rotation.z = Math.sin(t * 3) * 0.03;
  };
}

function aceScene(scene, rig) {
  const club = new THREE.Group(); club.rotation.x = -0.6; rig.armR.hand.add(club);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.95, 8), mat(0xc0c0cc, { metalness: 0.8, roughness: 0.25 })); shaft.position.y = -0.47; club.add(shaft);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.16), mat(0x2a2a38, { metalness: 0.7, roughness: 0.3 })); head.position.set(0, -0.96, 0.05); club.add(head);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), mat(0x111111)); grip.position.y = -0.05; club.add(grip);
  cast(club);
  const ballR = 0.04; const ball = new THREE.Mesh(new THREE.SphereGeometry(ballR, 18, 12), mat(0xffffff, { roughness: 0.4 })); cast(ball); scene.add(ball);
  const tee = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.006, 0.05, 6), mat(0xffd23f)); tee.position.set(-0.55, 0.025, 0); scene.add(tee);
  const home = new THREE.Vector3(-0.55, 0.05 + ballR, 0); ball.position.copy(home);
  const fly = { on: false, v: new THREE.Vector3() }; const CYCLE = 3.2;
  rig.root.rotation.y = -Math.PI / 2; // faces the ball (-x); the ball flies along the target line (z)
  return (t, dt) => {
    const p = (t % CYCLE) / CYCLE; let a; // swing angle of the arms around the shoulders
    if (p < 0.12) a = 0;                                         // address
    else if (p < 0.42) a = -2.3 * THREE.MathUtils.smoothstep(p, 0.12, 0.42);   // backswing
    else if (p < 0.5) a = -2.3 + 4.4 * ((p - 0.42) / 0.08);     // fast downswing through the ball
    else if (p < 0.62) a = 2.1 + 0.4 * ((p - 0.5) / 0.12);      // follow-through
    else a = 2.5 - 2.5 * THREE.MathUtils.smoothstep(p, 0.75, 1); // reset
    for (const arm of [rig.armL, rig.armR]) { arm.sh.rotation.set(0, 0, 0); arm.sh.rotation.z = a * 0.5; arm.sh.rotation.x = -0.25; arm.el.rotation.x = -0.1; }
    rig.armL.sh.position.x = 0.2; rig.armR.sh.position.x = -0.2;
    rig.hips.rotation.y = a * 0.18; rig.hips.rotation.x = 0.35; rig.hips.position.y = 0.88; rig.neck.rotation.x = 0.35;
    rig.legL.hp.rotation.z = 0.12; rig.legR.hp.rotation.z = -0.12; rig.legL.kn.rotation.x = 0.2; rig.legR.kn.rotation.x = 0.2;
    if (!fly.on && p > 0.455 && p < 0.5) { fly.on = true; fly.v.set(-0.3, 4.2, -5.5); }   // contact: launch the ball
    if (fly.on) {
      fly.v.y -= 9.8 * dt; ball.position.addScaledVector(fly.v, dt);
      if (ball.position.y < ballR) { ball.position.y = ballR; fly.v.y *= -0.45; fly.v.z *= 0.7; fly.v.x *= 0.7; }
      if (p > 0.9) { fly.on = false; ball.position.copy(home); }
    }
  };
}

/* ---------- viewer ---------- */
async function gltfScene(scene, url) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene; cast(model);
  const box = new THREE.Box3().setFromObject(model); const size = box.getSize(new THREE.Vector3()).y || 1;
  model.scale.setScalar(1.8 / size); box.setFromObject(model); model.position.y -= box.min.y; scene.add(model);
  const mixer = new THREE.AnimationMixer(model); if (gltf.animations[0]) mixer.clipAction(gltf.animations[0]).play();
  return (t, dt) => mixer.update(dt);
}

export function mount(el, characters) {
  const canvas = el.querySelector('canvas'); let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { throw new Error('webgl'); }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50); camera.position.set(0, 1.45, 5.2); camera.lookAt(0, 0.95, 0);
  let scene, turntable, tick, idx = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, visible = true;
  const clock = new THREE.Clock(); let t = 0;

  async function build(i) {
    idx = i; const c = characters[i]; scene = new THREE.Scene(); turntable = new THREE.Group(); scene.add(turntable);
    scene.add(new THREE.HemisphereLight(0xcfd6ff, 0x1b1b26, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2.5, 4.5, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); scene.add(key);
    const rim = new THREE.DirectionalLight(0xff2fd0, 1.4); rim.position.set(-3, 2, -2.5); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0x1fe3ff, 1.1); rim2.position.set(3, 1.5, -3); scene.add(rim2);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.4, 64), new THREE.MeshStandardMaterial({ color: 0x15151f, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; turntable.add(floor);
    const glow = new THREE.Mesh(new THREE.RingGeometry(2.25, 2.4, 96), new THREE.MeshBasicMaterial({ color: 0x7b5cff, transparent: true, opacity: 0.55 })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; turntable.add(glow);
    const key2 = String(c.name || '').toLowerCase(); const look = LOOKS[key2] || LOOKS[Object.keys(LOOKS)[i % 3]];
    tick = null;
    if (c.model) { try { const sub = new THREE.Group(); turntable.add(sub); tick = await gltfScene(sub, c.model); } catch (e) { console.warn('GLB failed, using the built-in figure', e); } }
    if (!tick) {
      const rig = runner(look); turntable.add(rig.root);
      const sub = new THREE.Group(); turntable.add(sub);
      tick = look.pose === 'dribble' ? hoopsScene(sub, rig) : look.pose === 'box' ? rockyScene(sub, rig) : aceScene(sub, rig);
    }
    t = 0; tick(0, 0.016); render();
  }
  function size() { const w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.position.z = w / h < 0.9 ? 6.4 : 5.2; camera.updateProjectionMatrix(); } }
  function render() { size(); renderer.render(scene, camera); }

  // drag to turn, then ease back into a slow spin
  let drag = null, yaw = 0.5, vel = 0.15;
  canvas.addEventListener('pointerdown', (e) => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag == null) return; const dx = e.clientX - drag; drag = e.clientX; yaw += dx * 0.01; vel = dx * 0.01 * 30; if (!playing) render(); });
  const up = () => { drag = null; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 1 / 30);
    if (!visible || !scene) return;
    if (drag == null) { vel += (0.15 - vel) * dt * 1.5; if (playing) yaw += vel * dt; }
    turntable.rotation.y = yaw;
    if (playing) { t += dt; const steps = Math.ceil(dt / 0.008); for (let k = 0; k < steps; k++) tick(t - dt + (dt * (k + 1)) / steps, dt / steps); }
    render();
  }
  new IntersectionObserver((es) => (visible = es[0].isIntersecting)).observe(canvas);
  build(0).then(loop);
  return {
    show: (i) => build(i),
    toggle: () => { playing = !playing; return playing; },
    get playing() { return playing; },
  };
}
