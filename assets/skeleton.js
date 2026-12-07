// 3D-скелет на сторінці «Хвороби». Модель — assets/skeleton.bin (готує tools/skeleton.py з артефакту «Скелет 3D Меднеан»).
// Поки модель вантажиться, а також без WebGL — лишається звичайний SVG-силует.
// Клік по кістці = клік по кнопці зони (.body-chip[data-zone]) — далі працює звичайний фільтр статей.
(function () {
  var box = document.getElementById('skeleton');
  if (!box) return;
  var MODEL = new URL('skeleton.bin' + new URL(document.currentScript.src).search, document.currentScript.src).href;  // поруч зі скриптом (працює і з префіксом /medsite)
  var ZONES = ['golova', 'shyia', 'pleche', 'hrudna', 'lopatky', 'poperek', 'likot', 'kyst', 'kulsh', 'stehno', 'kolino', 'homilka', 'stopa'];
  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
  var canvasOk = (function () {
    try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
  })();
  if (!canvasOk || !window.fetch || !('IntersectionObserver' in window)) return;
  var status = box.querySelector('.skel-load');
  var started = false;
  var io = new IntersectionObserver(function (es) {
    if (started || !es.some(function (e) { return e.isIntersecting; })) return;
    started = true; io.disconnect(); start();
  }, { rootMargin: '400px' });
  io.observe(box.parentElement);

  function progress(t) { if (status) status.textContent = t; }

  async function getModel(url) {
    var r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    var total = +r.headers.get('content-length') || 0, got = 0, parts = [], rd = r.body.getReader();
    for (;;) {
      var x = await rd.read(); if (x.done) break;
      parts.push(x.value); got += x.value.length;
      if (total) progress('Завантажуємо 3D-скелет… ' + Math.min(99, Math.round(got / total * 100)) + '%');
    }
    var buf = new Uint8Array(got), o = 0;
    parts.forEach(function (p) { buf.set(p, o); o += p.length; });
    return buf.buffer;
  }

  async function start() {
    box.parentElement.classList.add('skel-loading');
    progress('Завантажуємо 3D-скелет…');
    try {
      var res = await Promise.all([import(THREE_URL), getModel(MODEL)]);
      show(res[0], res[1]);
    } catch (e) {
      box.parentElement.classList.remove('skel-loading');  // лишається SVG-силует
    }
  }

  function parse(THREE, buf) {
    var dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x314C4B53) throw new Error('формат');
    var n = dv.getUint32(4, true), lo = [], span = [], k;
    for (k = 0; k < 3; k++) lo.push(dv.getFloat32(8 + 4 * k, true));
    for (k = 0; k < 3; k++) span.push(dv.getFloat32(20 + 4 * k, true) - lo[k]);
    var nl = dv.getUint32(32, true);
    var names = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 36, nl)));
    var off = 36 + nl + ((4 - nl % 4) % 4), meshes = [];
    for (var m = 0; m < n; m++) {
      var mat = dv.getUint8(off), v = dv.getUint16(off + 2, true), ni = dv.getUint32(off + 4, true), num = dv.getUint16(off + 8, true);
      off += 10;
      var q = new Uint16Array(buf, off, v * 3), pos = new Float32Array(v * 3);
      for (var i = 0; i < v * 3; i++) pos[i] = lo[i % 3] + q[i] / 65535 * span[i % 3];
      off += v * 6;
      var zone = new Uint8Array(buf.slice(off, off + v)); off += v + (v % 2);
      var idx = new Uint16Array(buf.slice(off, off + ni * 2)); off += ni * 2; off += (4 - off % 4) % 4;
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(v * 3), 3));
      meshes.push({ geo: geo, zone: zone, cart: mat === 1, name: names[num] || '' });
    }
    return meshes;
  }

  function show(THREE, buf) {
    var parts = parse(THREE, buf);
    var cv = box.querySelector('canvas'), tip = box.querySelector('.skel-tip');
    var R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    var scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.05, 20);
    scene.add(new THREE.HemisphereLight(0xfff3dd, 0x1a2040, 1.1));
    [[0xfff1d6, 2.2, 1.2, 2.4, 2.6], [0x9fb0ff, 0.8, -2, 1.5, -2.5], [0xfff1d6, 1.6, 1, 2.2, -2.6], [0xffffff, 0.6, -1.5, 0.5, 1.5]].forEach(function (l) {
      var d = new THREE.DirectionalLight(l[0], l[1]); d.position.set(l[2], l[3], l[4]); scene.add(d);
    });
    var mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0, side: THREE.DoubleSide });
    mat.onBeforeCompile = function (sh) {  // золото трохи світиться
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += max(vColor.rgb - vec3(0.82,0.78,0.70), 0.0) * vec3(2.4,1.5,0.3);');
    };
    var objs = parts.map(function (p) { var o = new THREE.Mesh(p.geo, mat); o.userData.p = p; scene.add(o); return o; });
    var IV = new THREE.Color(0.80, 0.755, 0.67), CA = new THREE.Color(0.70, 0.72, 0.70),
        GD = new THREE.Color(1.0, 0.62, 0.08), HV = new THREE.Color(1.0, 0.88, 0.55);
    var selected = 0, hover = 0;
    function paint() {
      parts.forEach(function (p) {
        var col = p.geo.attributes.color.array, base = p.cart ? CA : IV;
        for (var i = 0; i < p.zone.length; i++) {
          var z = p.zone[i], c = z && z === selected ? GD : z && z === hover ? HV : base;
          col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        }
        p.geo.attributes.color.needsUpdate = true;
      });
    }
    // камера обертається навколо скелета: az — кут навколо вертикалі, el — нахил
    var az = 0, el = 0.05, azTo = 0, elTo = 0.05, TY = 0.86;
    function fit() {
      var w = cv.clientWidth, h = cv.clientHeight;
      if (!w || !h) return;
      R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    }
    function place() {
      var f = Math.tan(cam.fov * Math.PI / 360), d = Math.max(0.95 / f, 0.48 / (f * cam.aspect)) * 1.04;
      cam.position.set(Math.sin(az) * Math.cos(el) * d, TY + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
      cam.lookAt(0, TY, 0);
    }
    new ResizeObserver(fit).observe(cv);
    var VIEWS = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
    box.querySelectorAll('[data-view]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = VIEWS[b.getAttribute('data-view')];
        azTo = az + Math.atan2(Math.sin(t - az), Math.cos(t - az)); elTo = 0.05;  // коротшим шляхом
        box.querySelectorAll('[data-view]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      });
    });
    // обертання пальцем або мишкою; вертикальний свайп на телефоні гортає сторінку (touch-action: pan-y)
    var ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), down = null, last = null;
    function pick(e) {
      var r = cv.getBoundingClientRect();
      ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(ptr, cam);
      var hit = ray.intersectObjects(objs, false)[0];
      if (!hit) return null;
      var p = hit.object.userData.p;
      return { zone: p.zone[hit.face.a], name: p.name };
    }
    function label(z) {
      var b = z && document.querySelector('.body-chip[data-zone="' + ZONES[z - 1] + '"]');
      return b ? b.getAttribute('data-label') : '';
    }
    cv.addEventListener('pointerdown', function (e) { down = last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) {
      if (down) {
        azTo -= (e.clientX - last[0]) * 0.008;
        if (e.pointerType === 'mouse') elTo = Math.max(-0.5, Math.min(0.6, elTo + (e.clientY - last[1]) * 0.006));
        last = [e.clientX, e.clientY]; tip.hidden = true; return;
      }
      if (e.pointerType !== 'mouse') return;
      var h = pick(e), z = h ? h.zone : 0;
      if (h && z) {
        tip.innerHTML = '<b></b><br><span></span>';
        tip.firstChild.textContent = label(z); tip.lastChild.textContent = h.name;
        tip.style.left = e.offsetX + 'px'; tip.style.top = e.offsetY + 'px'; tip.hidden = false; cv.style.cursor = 'pointer';
      } else { tip.hidden = true; cv.style.cursor = ''; }
      if (z !== hover) { hover = z; paint(); }
    });
    cv.addEventListener('pointerup', function (e) {
      var moved = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6;
      down = null;
      if (moved) return;
      var h = pick(e);
      if (h && h.zone) {
        var b = document.querySelector('.body-chip[data-zone="' + ZONES[h.zone - 1] + '"]');
        if (b) b.click();
      }
    });
    cv.addEventListener('pointercancel', function () { down = null; });
    cv.addEventListener('pointerleave', function () { tip.hidden = true; if (hover) { hover = 0; paint(); } });
    // вибір зони кнопкою чи на силуеті — підсвічуємо ту саму зону на скелеті
    window.skeletonMark = function (zone) { selected = zone ? ZONES.indexOf(zone) + 1 : 0; paint(); };
    var act = document.querySelector('.body-chip.active');
    selected = act ? ZONES.indexOf(act.getAttribute('data-zone')) + 1 : 0;
    paint();
    box.hidden = false;
    box.parentElement.classList.remove('skel-loading');
    box.parentElement.classList.add('skel-ready');
    progress('');
    fit();
    R.setAnimationLoop(function () {
      az += (azTo - az) * 0.12; el += (elTo - el) * 0.12;
      place(); R.render(scene, cam);
    });
  }
})();
