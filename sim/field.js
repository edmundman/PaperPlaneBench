import { displacement } from "./paper.js";
import { dz } from "./compliance.js";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sample } from "./panelFlight.js";
import { rng } from "./sheet.js";
const V = (...p) => new T.Vector3(...p);
function texture(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function mesh(root, geometry, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  root.add(m);
  return m;
}
function batch(root, geometries) {
  const grouped = new Map();
  for (const [g, color] of geometries) {
    if (!grouped.has(color)) grouped.set(color, []);
    grouped.get(color).push(g);
  }
  for (const [color, geoms] of grouped) {
    mesh(
      root,
      mergeGeometries(geoms),
      new T.MeshLambertMaterial({ color, flatShading: true }),
    );
    for (const g of geoms) g.dispose();
  }
}
function world(scene) {
  const random = rng(891),
    deco = [];
  scene.background = new T.Color(0xd4eafb);
  scene.fog = new T.FogExp2(0xddebf8, 0.0075);
  const sky = new T.SphereGeometry(480, 48, 24);
  const colors = [];
  for (let i = 0; i < sky.attributes.position.count; i++) {
    const t = sky.attributes.position.getY(i) / 480;
    colors.push(
      ...new T.Color(0xfff9e7)
        .lerp(new T.Color(0x65b9f9), Math.min(1, Math.max(0, t * 2.95)))
        .toArray(),
    );
  }
  sky.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  mesh(
    scene,
    sky,
    new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.BackSide,
      fog: false,
    }),
  );
  const sun = new T.DirectionalLight(0xfff3dd, 2.0);
  sun.position.set(-5, 10, 5);
  scene.add(sun, new T.HemisphereLight(0xf3f8ff, 0xc2d9c7, 1.8));
  const base = mesh(
    scene,
    new T.PlaneGeometry(900, 900),
    new T.MeshLambertMaterial({ color: 0x7eaf78 }),
    55,
    -0.04,
    0,
  );
  base.rotation.x = -Math.PI / 2;
  // 130m x 24m World-Record Runway (-10m to +120m, centered at x = 55m)
  const mat = new T.MeshBasicMaterial({
    map: texture(4096, 768, (c, w, h) => {
      const sx = w / 130,
        sy = h / 24;
      c.scale(sx, sy);
      c.fillStyle = "#6bad89";
      c.fillRect(0, 0, 130, 24);
      for (let i = 0; i < 65; i++) {
        c.fillStyle = i % 2 ? "#72b08e" : "#77b693";
        c.fillRect(i * 2, 0, 2, 24);
      }
      for (let i = 0; i < 55000; i++) {
        c.fillStyle = i % 2 ? "#fff1" : "#0521";
        c.fillRect(random() * 130, random() * 24, 0.025, 0.04);
      }
      c.translate(10, 12);
      c.fillStyle = "#ffffff73";
      for (let i = -5; i <= 5; i++)
        for (let x = -10; x < 120; x += 1.4) c.fillRect(x, i * 1.5, 0.65, 0.028);
      for (let x = 0; x <= 115; x += 1) {
        c.fillStyle = x % 10 === 0 ? "#f4fff8c0" : x % 5 === 0 ? "#f4fff880" : "#ffffff33";
        c.fillRect(x, -7.5, x % 10 === 0 ? 0.08 : x % 5 === 0 ? 0.045 : 0.02, 15);
        if (x % 10 === 0) {
          for (const side of [-1, 1]) {
            c.fillStyle = "#f4fff8";
            c.font = "bold 1.05px Arial";
            c.textAlign = "center";
            c.fillText(x + "m", x, side * 8.35 + 0.35);
          }
        }
      }
      // Gold Guinness World Record reference line at 98.43m!
      c.fillStyle = "#facc15";
      c.fillRect(98.43, -7.5, 0.14, 15);
      for (const side of [-1, 1]) {
        c.fillStyle = "#fef08a";
        c.font = "bold .85px Arial";
        c.textAlign = "center";
        c.fillText("98.4m WR", 98.43, side * 9.5 + 0.3);
      }
      c.fillStyle = "#f8ffff";
      c.fillRect(0, -7.5, 0.14, 15);
      c.fillRect(-10, -7.5, 130, 0.06);
      c.fillRect(-10, 7.5, 130, 0.06);
    }),
  });
  const runway = mesh(scene, new T.PlaneGeometry(130, 24), mat, 55, 0, 0);
  runway.rotation.x = -Math.PI / 2;
  for (let x = 0; x <= 110; x += 10)
    for (const side of [-1, 1]) {
      const z = side * 9.6;
      deco.push([
        new T.CylinderGeometry(0.032, 0.038, 1.5, 6).translate(x, 0.75, z),
        0x334761,
      ]);
      deco.push([
        new T.BoxGeometry(0.68, 0.4, 0.04).translate(x + 0.34, 1.28, z),
        x === 0 ? 0xf75820 : x === 100 ? 0xfacc15 : 0xf7f2de,
      ]);
    }
  for (let i = 0; i < 140; i++) {
    const a = i * 2.4,
      dist = 145 + random() * 95,
      h = 10 + random() * 26;
    const x = 55 + dist * Math.cos(a),
      z = dist * Math.sin(a);
    deco.push([
      new T.ConeGeometry(14 + random() * 18, h, 6)
        .rotateY(a)
        .translate(x, h / 2 - 0.5, z),
      [0x607f99, 0x7999a3, 0x427983][i % 3],
    ]);
  }
  for (let i = 0; i < 420; i++) {
    const x = i < 110 ? 123 + random() * 14 : -35 + random() * 175,
      z =
        i < 110
          ? random() * 44 - 22
          : -(14.5 + random() * 38);
    const h = 0.8 + random() ** 2 * 5.2;
    deco.push([
      new T.CylinderGeometry(0.075, 0.09, h * 0.46, 6).translate(
        x,
        h * 0.22,
        z,
      ),
      0x66524b,
    ]);
    for (let j = 0; j < 2; j++)
      deco.push([
        new T.ConeGeometry(h * (0.21 - 0.045 * j), h * 0.6, 7).translate(
          x,
          h * (0.51 + 0.22 * j),
          z,
        ),
        [0x246658, 0x417e5e, 0x315d55, 0x60946a][i % 4],
      ]);
  }
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4,
      x = 55 + Math.cos(a) * 135,
      z = Math.sin(a) * 135,
      y = 18 + random() * 24;
    for (let j = 0; j < 4; j++)
      deco.push([
        new T.SphereGeometry(1, 8, 6)
          .scale(7, 1.8 + random() * 2.4, 5)
          .translate(x + j * 3.5, y + random(), z),
        0xfffdf9,
      ]);
  }
  batch(scene, deco);
}
function airplane(b, color, sheet) {
  const root = new T.Group(),
    pos = [],
    uv = [],
    lines = [];
  const minX = Math.min(...b.points.map((p) => p[0])),
    minY = Math.min(...b.points.map((p) => p[1]));
  // Extrude each local laminate to its actual effective caliper. The aero
  // solver still sees one two-sided patch, never the hidden material faces.
  const surface = sheet
    ? sheet.patch.flatMap((p) =>
        p.polys.flatMap((poly) => {
          const offset = (sign) =>
            poly.map((r) =>
              r.map((x, k) => x + sign * p.n[k] * p.thickness * 0.5),
            );
          const a = offset(-1),
            b = offset(1);
          return [
            { poly: a },
            { poly: b },
            ...poly.map((_, i) => {
              const j = (i + 1) % 3;
              return { poly: [a[i], a[j], b[j], b[i]] };
            }),
          ];
        }),
      )
    : b.faces;
  for (const { poly } of surface) {
    for (let i = 2; i < poly.length; i++)
      for (const p of [poly[0], poly[i - 1], poly[i]]) {
        pos.push(...p);
        uv.push((p[0] - minX) / b.spans[0], (p[1] - minY) / b.spans[1]);
      }
  }
  for (const { poly } of b.faces) {
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length],
        steps = sheet
          ? Math.ceil(Math.hypot(...p.map((x, k) => x - q[k])) / 0.012)
          : 1;
      for (let j = 0; j < steps; j++)
        for (const t of [j / steps, (j + 1) / steps])
          lines.push(...p.map((x, k) => x + t * (q[k] - x)));
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const map = texture(512, 512, (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.moveTo(112, 0);
    c.lineTo(235, 256);
    c.lineTo(112, 512);
    c.lineTo(400, 512);
    c.lineTo(620, 256);
    c.lineTo(400, 0);
    c.fill();
    c.fillStyle = color;
    for (const x of [135, 151]) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + 123, 256);
      c.lineTo(x, 512);
      c.strokeStyle = color;
      c.lineWidth = 7;
      c.stroke();
    }
    c.fillStyle = "#192d44";
    c.font = "bold 30px Arial";
    c.fillText("OR", 255, 122);
    c.fillText("OR", 255, 403);
  });
  mesh(
    root,
    g,
    new T.MeshLambertMaterial({
      map,
      side: T.DoubleSide,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  const edges = new T.BufferGeometry();
  edges.setAttribute("position", new T.Float32BufferAttribute(lines, 3));
  root.add(
    new T.LineSegments(
      edges,
      new T.LineBasicMaterial({
        color: 0x203447,
        transparent: true,
        opacity: 0.62,
      }),
    ),
  );
  return root;
}
function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
}
export function field(host) {
  const canvas = document.createElement("canvas");
  canvas.className = "airspace";
  host.append(canvas);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.025, 1200);
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(1.6, devicePixelRatio));
  world(scene);
  const aircraft = new T.Group();
  scene.add(aircraft);
  const ceilingGroup = new T.Group();
  ceilingGroup.visible = false;
  {
    const canopy = new T.Mesh(
      new T.PlaneGeometry(130, 20),
      new T.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.13,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    canopy.rotation.x = Math.PI / 2;
    canopy.position.set(55, 0, 0);
    ceilingGroup.add(canopy);
    const beamMat = new T.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.45,
    });
    for (let x = 0; x <= 60; x += 5) {
      const beam = new T.Mesh(new T.BoxGeometry(0.08, 0.06, 20), beamMat);
      beam.position.set(x, 0, 0);
      ceilingGroup.add(beam);
    }
    for (const side of [-1, 1]) {
      const rail = new T.Mesh(new T.BoxGeometry(130, 0.07, 0.08), beamMat);
      rail.position.set(55, 0, side * 10);
      ceilingGroup.add(rail);
    }
  }
  scene.add(ceilingGroup);
  const labels = document.createElement("div");
  labels.className = "airlabels";
  host.append(labels);
  let objects = [],
    mode = "Pack",
    focus = 0,
    az = 0,
    tilt = 0,
    zoom = 1,
    drag,
    last = 0,
    gain = 1,
    scale = 4.2,
    shot = null;
  const align = new T.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2);
  function load(runs) {
    dispose(aircraft);
    aircraft.clear();
    labels.innerHTML = "";
    objects = runs.map((r, i) => {
      const plane = airplane(r.b, r.color, r.sheet);
      aircraft.add(plane);
      const lane =
        r.lane ?? (i - (runs.length - 1) / 2) *
        Math.min(1.5, 17 / Math.max(1, runs.length - 1));
      const world = (p) => V(p.pos[0], -p.pos[2], p.pos[1] + lane);
      const shadow = mesh(
        aircraft,
        new T.CircleGeometry(1, 26),
        new T.MeshBasicMaterial({
          color: 0x112f38,
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        }),
      );
      shadow.rotation.x = -Math.PI / 2;
      const pts = r.path
        .filter((_, j) => j % 4 === 0 || j === r.path.length - 1)
        .map(world);
      const steps = pts.length * 2;
      const lengths = [0];
      for (let k = 1; k < r.path.length; k++)
        lengths.push(
          lengths[k - 1] + world(r.path[k]).distanceTo(world(r.path[k - 1])),
        );
      const g = new T.TubeGeometry(
        new T.CatmullRomCurve3(pts),
        steps,
        0.042,
        5,
        false,
      );
      const trail = mesh(
        aircraft,
        g,
        new T.MeshBasicMaterial({
          color: r.color,
          transparent: true,
          opacity: 0.92,
        }),
      );
      const label = document.createElement("div");
      label.textContent = i + 1 + "  " + r.name;
      label.style.setProperty("--ink", r.color);
      labels.append(label);
      return { r, plane, shadow, trail, label, world, steps, lengths };
    });
    render(0);
  }
  function render(t) {
    if (!objects.length) return;
    last = t;
    const W = canvas.clientWidth,
      H = canvas.clientHeight;
    if (!W || !H) return;
    if (
      canvas.width !== Math.floor(W * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(H * renderer.getPixelRatio())
    )
      renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const targets = [];
    for (const { r, plane, shadow, trail, world, steps, lengths } of objects) {
      const p = sample(r.path, t),
        end = r.path.at(-1);
      if (p.flex || p.tip || plane.userData.flexed) {
        for (const part of plane.children) {
          const attr = part.geometry.attributes.position;
          const rest = (part.userData.rest ??= attr.array.slice());
          const basis = p.flex
            ? (part.userData.basis ??= Array.from(
                { length: attr.count },
                (_, i) => r.sheet.shape(rest.subarray(i * 3, i * 3 + 3)),
              ))
            : null;
          for (let i = 0; i < attr.count; i++)
            attr.setZ(
              i,
              rest[3 * i + 2] +
                gain *
                  (p.flex
                    ? displacement(basis[i], p.flex)
                    : dz(r.b.mode, rest[3 * i + 1], p.tip)),
            );
          attr.needsUpdate = true;
          if (part.isMesh) part.geometry.computeVertexNormals();
        }
        plane.userData.flexed = !!p.tip;
      }
      plane.position.copy(world(p));
      targets.push(plane.position.clone());
      plane.quaternion
        .copy(align)
        .multiply(new T.Quaternion(p.q[1], p.q[2], p.q[3], p.q[0]));
      const m = scale;
      plane.position.y += (m - 1) * Math.max(0, -p.pos[2] - p.clearance);
      plane.scale.setScalar(m);
      shadow.position.set(plane.position.x, 0.012, plane.position.z);
      shadow.scale.set(0.16 * m, 0.085 * m, 1);
      shadow.material.opacity = 0.37 / (1 + plane.position.y * 0.8);
      trail.geometry.setDrawRange(
        0,
        Math.round(
          (steps *
            lengths[
              Math.min(lengths.length - 1, Math.round(t / r.path[1].t))
            ]) /
            lengths.at(-1),
        ) * 30,
      );
    }
    const center = targets
      .reduce((s, p) => s.add(p), V())
      .divideScalar(objects.length);
    let target = center.clone(),
      angle = -0.87,
      elev = 0.4;
    let radius = Math.max(5.45, ...targets.map((p) => p.distanceTo(center)));
    let distance = radius * 2.18;
    if (mode === "Chase") {
      target = targets[focus].clone();
      angle = -1.96;
      elev = 0.28;
      distance = scale > 2 ? 2.55 : 0.75;
      target.x += 0.08 * scale;
    } else if (mode === "Aerial") {
      elev = 1.48;
      angle = 0;
      distance = radius * 2.8;
    } else if (mode === "Trackside") {
      angle = -0.04;
      elev = 0.16;
      target.y = Math.max(1.8, target.y * 0.85);
      distance = Math.max(9.5, radius * 1.48);
    }
    if (mode === "Pack") {
      target.y += 0.24;
      distance = Math.max(
        distance,
        Math.max(...targets.map((p) => p.distanceTo(target))) * 1.8,
      );
    }
    const yaw = angle + az,
      up = Math.min(1.55, Math.max(0.09, elev + tilt));
    distance *= zoom * Math.max(1, 1.48 / camera.aspect);
    camera.position
      .copy(target)
      .add(
        V(
          Math.sin(yaw) * Math.cos(up),
          Math.sin(up),
          Math.cos(yaw) * Math.cos(up),
        ).multiplyScalar(distance),
      );
    camera.lookAt(target);
    shot?.(camera, targets, t);
    renderer.render(scene, camera);
    const used = [];
    for (const i of [
      focus,
      ...objects.map((_, i) => i).filter((i) => i !== focus),
    ]) {
      const { label } = objects[i];
      const p = targets[i].clone().project(camera);
      const x = ((p.x + 1) * W) / 2,
        y = ((1 - p.y) * H) / 2;
      let top = y - 34;
      const small = W < 650;
      label.classList.toggle(
        "mini",
        small || (i !== focus && mode === "Chase"),
      );
      const width = small ? 30 : 108;
      while (
        used.some(
          ([xx, yy]) => Math.abs(xx - x) < width && Math.abs(yy - top) < 26,
        )
      )
        top -= 27;
      const visible =
        Math.abs(p.z) <= 1 && x >= 8 && x <= W - 8 && top >= 24 && y < H + 8;
      label.hidden = !visible;
      if (visible) {
        label.style.left =
          Math.max(width / 2, Math.min(W - width / 2, x)) + "px";
        label.style.top = top + "px";
        label.style.setProperty("--stem", Math.max(4, y - top - 8) + "px");
        used.push([x, top]);
      }
    }
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, az, tilt];
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    az = drag[2] - (e.clientX - drag[0]) * 0.007;
    tilt = drag[3] + (e.clientY - drag[1]) * 0.005;
    render(last);
  };
  canvas.onlostpointercapture = () => (drag = null);
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.min(2.5, Math.max(0.45, zoom * Math.exp(e.deltaY * 0.001)));
    render(last);
  };
  const resize = new ResizeObserver(() => render(last));
  resize.observe(canvas);
  return {
    load,
    render,
    scene,
    // Replace the built-in cameras with fn(camera, planePositions, time), for recorded clips.
    film(fn) {
      shot = fn;
    },
    view(m, i = focus) {
      mode = m;
      focus = i;
      az = tilt = 0;
      zoom = 1;
      render(last);
    },
    amplify(v) {
      gain = v;
      render(last);
    },
    scale(v) {
      scale = v;
      render(last);
    },
    setCeiling(h) {
      ceilingGroup.visible = h > 0;
      if (h > 0) ceilingGroup.position.y = h;
      render(last);
    },
    close() {
      resize.disconnect();
      dispose(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      labels.remove();
      canvas.remove();
    },
  };
}
