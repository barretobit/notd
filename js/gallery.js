// The "gallery" home view: notes rendered as cards on an open canvas,
// pulled together when they share tags (a tiny force-directed layout, no
// external graph library) and left to drift with a gentle continuous float.
// Secret notes sit apart from all that — a static, isolated stack in the
// top-left corner, excluded from tag-edges and from the floating physics
// entirely, so they read as deliberately set aside rather than part of the
// map.
import { snippetFor } from './notes.js';

const REPEL = 18000;
const SPRING = 0.025;
const CENTER = 0.006;
const DAMPING = 0.82;
const MARGIN = 110;
const SETTLE_ITERATIONS = 200;
// Cards settle left-of-center so they stay clear of the side panel, which
// opens over the right half of the screen.
const LEFT_BIAS = 0.28;
// Hard floor on center-to-center distance, enforced after the force
// simulation settles, so cards never overlap and hide each other's text —
// comfortably bigger than a card's ~190px width plus its hover scale-up.
const CARD_MIN_DIST = 240;
const COLLISION_PASSES = 40;
// Keeps a card's center at least this far from any connector line it isn't
// an endpoint of, so a line never appears to run under/through a card.
const LINE_MIN_DIST = 115;
const LINE_AVOID_STRENGTH = 0.4;
const LINE_AVOID_PASSES = 25;
// Soft-phase pull, applied to the cheapest endpoint of a crossing pair,
// dragging it toward the other side of the line it conflicts with — the
// directed version of "uncross this", used while physics is settling.
const CROSS_AVOID_STRENGTH = 0.18;
// Hard version, after settling: whenever two unrelated connector lines
// still cross, the cheapest endpoint walks to the other side of the line
// it conflicts with. CLEARANCE keeps the fix clear of the float
// animation, which wiggles lines by up to ~±9px around their rest spots.
// Steps are deliberately damped and repeated over many passes — one big
// jump uncrosses a pair but shoves the card onto other lines/into other
// cards faster than the interleaved fixups can react.
const CROSSING_CLEARANCE = 34;
const CROSSING_PASSES = 80;
const CROSSING_STEP = 0.4;

// Notes with no tag in common with anything else just join the general
// mass at the main anchor. A group of 2+ notes connected by shared tags
// (but disconnected from every other note) gets its own anchor instead,
// so it settles apart from the rest as its own little constellation —
// orbiting the main cluster rather than the dead center, so it stays
// mostly clear of the side panel, which opens over the right half.
const CLUSTER_ORBIT_CX = 0.34;
const CLUSTER_ORBIT_CY = 0.5;
const CLUSTER_ORBIT_RX = 0.14;
const CLUSTER_ORBIT_RY = 0.17;

// Secret-note stack: fixed position, top-left corner, no physics.
const SECRET_COL_X = 130;
const SECRET_COL_TOP = 70;
const SECRET_ITEM_GAP = 62;
const SECRET_ZONE_PADDING = 70;

const state = {
  svg: null,
  cardsWrap: null,
  emptyEl: null,
  nodes: [],
  secretNodes: [],
  edges: [],
  onOpen: null,
  rafId: null,
  lastNotes: [],
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function initGallery({ svg, cardsWrap, emptyEl }, onOpen) {
  state.svg = svg;
  state.cardsWrap = cardsWrap;
  state.emptyEl = emptyEl;
  state.onOpen = onOpen;

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderGallery(state.lastNotes), 150);
  });
}

export function renderGallery(notes) {
  state.lastNotes = notes;

  if (!notes || notes.length === 0) {
    state.emptyEl.classList.remove('hidden');
    state.cardsWrap.innerHTML = '';
    state.svg.innerHTML = '';
    stopLoop();
    return;
  }
  state.emptyEl.classList.add('hidden');

  buildNodesAndEdges(notes);
  settleLayout();
  finalizeLayout();
  renderDom();
  startLoop();
}

// Hard constraints, enforced after the soft physics settle: no two cards
// overlap, no card sits on a line it isn't part of, no two unrelated
// lines cross, and none of that spills into the reserved secret-note
// corner. Each fixup can reintroduce a violation another one just fixed,
// so run a few alternating rounds rather than trusting a single pass.
function finalizeLayout() {
  for (let round = 0; round < 4; round++) {
    resolveCollisions();
    resolveLineOverlaps();
    resolveCrossings();
  }
  avoidSecretZone();
  resolveCollisions();
  resolveLineOverlaps();
  resolveCrossings();
}

// Deterministic string -> angle, so a given group of connected notes lands
// in roughly the same spot every render regardless of list ordering (which
// changes constantly as notes get edited and re-sorted).
function hashToAngle(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 10000) / 10000 * Math.PI * 2;
}

// Union-find over node indices, grouped by the edges between them —
// connected components are the tag-linked "constellations."
function findComponents(n, edges) {
  const parent = Array.from({ length: n }, (_, i) => i);
  function find(x) {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  for (const e of edges) {
    const ra = find(e.a);
    const rb = find(e.b);
    if (ra !== rb) parent[ra] = rb;
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(i);
  }
  return Array.from(groups.values());
}

function buildNodesAndEdges(notes) {
  const prevById = new Map(state.nodes.map((n) => [n.note.id, n]));
  const w = state.cardsWrap.clientWidth || 900;
  const h = state.cardsWrap.clientHeight || 600;

  const visible = notes.filter((n) => !n.secret);
  const secret = notes.filter((n) => n.secret);

  state.nodes = visible.map((note) => ({
    note,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    bx: 0,
    by: 0,
    anchorX: w * LEFT_BIAS,
    anchorY: h / 2,
  }));

  state.secretNodes = secret.map((note, i) => ({
    note,
    x: SECRET_COL_X,
    y: SECRET_COL_TOP + i * SECRET_ITEM_GAP,
  }));

  state.edges = [];
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      const shared = visible[i].tags.filter((t) => visible[j].tags.includes(t)).length;
      if (shared > 0) state.edges.push({ a: i, b: j, weight: shared });
    }
  }

  // Give every group of 2+ tag-connected notes its own orbit position
  // around the main cluster. Lone, unconnected notes just join the main
  // anchor set above — scattering every untagged note individually would
  // look chaotic rather than like deliberate little constellations.
  const components = findComponents(state.nodes.length, state.edges).filter((c) => c.length >= 2);
  for (const comp of components) {
    const key = comp.map((i) => state.nodes[i].note.id).sort().join('|');
    const angle = hashToAngle(key);
    const anchorX = w * CLUSTER_ORBIT_CX + Math.cos(angle) * w * CLUSTER_ORBIT_RX;
    const anchorY = h * CLUSTER_ORBIT_CY + Math.sin(angle) * h * CLUSTER_ORBIT_RY;
    for (const i of comp) {
      state.nodes[i].anchorX = anchorX;
      state.nodes[i].anchorY = anchorY;
    }
  }

  // Now that anchors are settled, seed each node's starting position —
  // reusing its previous spot if it had one, otherwise starting near its
  // anchor so it doesn't have to migrate across the whole canvas.
  for (const node of state.nodes) {
    const prev = prevById.get(node.note.id);
    node.x = prev ? prev.x : node.anchorX + (Math.random() - 0.5) * 160;
    node.y = prev ? prev.y : node.anchorY + (Math.random() - 0.5) * 160;
    node.floatPhase = prev ? prev.floatPhase : Math.random() * Math.PI * 2;
    node.floatSpeed = prev ? prev.floatSpeed : 0.12 + Math.random() * 0.13;
    node.floatAmpX = prev ? prev.floatAmpX : 4 + Math.random() * 5;
    node.floatAmpY = prev ? prev.floatAmpY : 4 + Math.random() * 5;
  }
}

// Keeps the regular, physics-driven cards from drifting into the reserved
// top-left corner where the secret-note stack lives.
function avoidSecretZone() {
  if (!state.secretNodes.length) return;
  const w = state.cardsWrap.clientWidth || 900;
  const h = state.cardsWrap.clientHeight || 600;
  const zoneW = SECRET_COL_X + 90 + SECRET_ZONE_PADDING;
  const zoneH = SECRET_COL_TOP + (state.secretNodes.length - 1) * SECRET_ITEM_GAP + SECRET_ZONE_PADDING;

  for (const node of state.nodes) {
    if (node.x < zoneW && node.y < zoneH) {
      if (zoneW - node.x < zoneH - node.y) {
        node.x = Math.min(zoneW, w - MARGIN);
      } else {
        node.y = Math.min(zoneH, h - MARGIN);
      }
    }
  }
}

// Hard version of the line-avoidance force: guarantees the minimum
// distance regardless of how well the soft physics converged.
function resolveLineOverlaps() {
  if (!state.edges.length) return;
  const w = state.cardsWrap.clientWidth || 900;
  const h = state.cardsWrap.clientHeight || 600;

  for (let pass = 0; pass < LINE_AVOID_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < state.nodes.length; i++) {
      const node = state.nodes[i];
      for (const e of state.edges) {
        if (e.a === i || e.b === i) continue;
        const A = state.nodes[e.a];
        const B = state.nodes[e.b];
        const info = pointToSegmentInfo(node.x, node.y, A.x, A.y, B.x, B.y);
        if (info.dist < LINE_MIN_DIST) {
          moved = true;
          const push = LINE_MIN_DIST - info.dist;
          node.x += (info.dx / info.dist) * push;
          node.y += (info.dy / info.dist) * push;
        }
      }
      node.x = Math.max(MARGIN, Math.min(w - MARGIN, node.x));
      node.y = Math.max(MARGIN, Math.min(h - MARGIN, node.y));
    }
    if (!moved) break;
  }
}

// Closest point on segment AB to point P, plus the (unnormalized) vector
// from that point back to P and the distance — used to push cards away
// from lines they don't belong to.
function pointToSegmentInfo(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby || 1;
  let t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  let dx = px - cx;
  let dy = py - cy;
  if (dx === 0 && dy === 0) {
    // Sitting exactly on the line — nudge perpendicular to it.
    const segLen = Math.sqrt(abx * abx + aby * aby) || 1;
    dx = -aby / segLen;
    dy = abx / segLen;
  }
  return { dist: Math.sqrt(dx * dx + dy * dy) || 0.01, dx, dy };
}

// Where segment AB crosses segment CD, or null if they don't (or only
// touch right at an endpoint, which shared-endpoint edges are filtered
// out before this is ever called for anyway).
function segmentIntersection(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1x = bx - ax;
  const d1y = by - ay;
  const d2x = dx - cx;
  const d2y = dy - cy;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-6) return null; // parallel (or near enough)
  const t = ((cx - ax) * d2y - (cy - ay) * d2x) / denom;
  const u = ((cx - ax) * d1y - (cy - ay) * d1x) / denom;
  if (t <= 0.02 || t >= 0.98 || u <= 0.02 || u >= 0.98) return null;
  return { x: ax + t * d1x, y: ay + t * d1y };
}

// Two segments can only cross when their endpoints straddle each other's
// lines — so the cheapest way to uncross a pair is to take whichever of
// the four endpoints is already nearest its conflicting line and move it
// to the other side, next to its partner. Returns { node, dx, dy } for
// that minimal move.
function cheapestUncrossMove(A, B, C, D, clearance) {
  let best = null;
  const consider = (P, Q, L1, L2) => {
    const ex = L2.x - L1.x;
    const ey = L2.y - L1.y;
    const len = Math.sqrt(ex * ex + ey * ey) || 1;
    const nx = -ey / len;
    const ny = ex / len;
    const sdP = (P.x - L1.x) * nx + (P.y - L1.y) * ny;
    const sdQ = (Q.x - L1.x) * nx + (Q.y - L1.y) * ny;
    const delta = (sdQ >= 0 ? 1 : -1) * clearance - sdP;
    const cost = Math.abs(delta);
    if (!best || cost < best.cost) best = { node: P, dx: nx * delta, dy: ny * delta, cost };
  };
  consider(A, B, C, D);
  consider(B, A, C, D);
  consider(C, D, A, B);
  consider(D, C, A, B);
  return best;
}

// Hard version of crossing removal: wherever two unrelated connector
// lines still cross, relocate the cheapest endpoint to the other side of
// the line it conflicts with, repeating until none remain (or the pass
// budget runs out — fixing one crossing can open another).
function resolveCrossings() {
  if (state.edges.length < 2) return;
  const w = state.cardsWrap.clientWidth || 900;
  const h = state.cardsWrap.clientHeight || 600;

  for (let pass = 0; pass < CROSSING_PASSES; pass++) {
    let fixed = 0;
    for (let i = 0; i < state.edges.length; i++) {
      const e1 = state.edges[i];
      for (let j = i + 1; j < state.edges.length; j++) {
        const e2 = state.edges[j];
        if (e1.a === e2.a || e1.a === e2.b || e1.b === e2.a || e1.b === e2.b) continue;
        const A = state.nodes[e1.a];
        const B = state.nodes[e1.b];
        const C = state.nodes[e2.a];
        const D = state.nodes[e2.b];
        if (!segmentIntersection(A.x, A.y, B.x, B.y, C.x, C.y, D.x, D.y)) continue;
        const move = cheapestUncrossMove(A, B, C, D, CROSSING_CLEARANCE);
        if (!move || move.cost === 0) continue;
        move.node.x += move.dx * CROSSING_STEP;
        move.node.y += move.dy * CROSSING_STEP;
        move.node.x = Math.max(MARGIN, Math.min(w - MARGIN, move.node.x));
        move.node.y = Math.max(MARGIN, Math.min(h - MARGIN, move.node.y));
        fixed++;
      }
    }
    if (!fixed) break;
  }
}

function settleLayout() {
  const w = state.cardsWrap.clientWidth || 900;
  const h = state.cardsWrap.clientHeight || 600;
  const n = state.nodes.length;

  for (let iter = 0; iter < SETTLE_ITERATIONS; iter++) {
    for (let i = 0; i < n; i++) {
      const A = state.nodes[i];
      let fx = 0;
      let fy = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const B = state.nodes[j];
        const dx = A.x - B.x;
        const dy = A.y - B.y;
        const distSq = dx * dx + dy * dy || 1;
        const dist = Math.sqrt(distSq);
        const force = REPEL / distSq;
        fx += (dx / dist) * force;
        fy += (dy / dist) * force;
      }
      // Each node is pulled toward its own group's anchor, not one shared
      // center — that's what lets separate tag-clusters drift apart into
      // their own little constellations instead of all piling together.
      fx += (A.anchorX - A.x) * CENTER;
      fy += (A.anchorY - A.y) * CENTER;
      A.fx = fx;
      A.fy = fy;
    }

    for (const e of state.edges) {
      const A = state.nodes[e.a];
      const B = state.nodes[e.b];
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetDist = Math.max(CARD_MIN_DIST, 320 - Math.min(e.weight, 4) * 22);
      const diff = (dist - targetDist) * SPRING;
      const ux = dx / dist;
      const uy = dy / dist;
      A.fx += ux * diff;
      A.fy += uy * diff;
      B.fx -= ux * diff;
      B.fy -= uy * diff;
    }

    // Nudge every node away from lines it isn't an endpoint of, so cards
    // don't end up sitting on top of some other pair's connection.
    for (let i = 0; i < n; i++) {
      const node = state.nodes[i];
      for (const e of state.edges) {
        if (e.a === i || e.b === i) continue;
        const A = state.nodes[e.a];
        const B = state.nodes[e.b];
        const info = pointToSegmentInfo(node.x, node.y, A.x, A.y, B.x, B.y);
        if (info.dist < LINE_MIN_DIST) {
          const force = (LINE_MIN_DIST - info.dist) * LINE_AVOID_STRENGTH;
          node.fx += (info.dx / info.dist) * force;
          node.fy += (info.dy / info.dist) * force;
        }
      }
    }

    // Where two unrelated lines cross, drag the cheapest endpoint across
    // the line it conflicts with — a directed pull toward actually
    // uncrossing that pair instead of just spreading everyone apart.
    // Still a heuristic: some tag graphs genuinely can't be drawn with
    // zero crossings no matter how the cards are arranged.
    for (let i = 0; i < state.edges.length; i++) {
      const e1 = state.edges[i];
      for (let j = i + 1; j < state.edges.length; j++) {
        const e2 = state.edges[j];
        if (e1.a === e2.a || e1.a === e2.b || e1.b === e2.a || e1.b === e2.b) continue;
        const A = state.nodes[e1.a];
        const B = state.nodes[e1.b];
        const C = state.nodes[e2.a];
        const D = state.nodes[e2.b];
        const hit = segmentIntersection(A.x, A.y, B.x, B.y, C.x, C.y, D.x, D.y);
        if (!hit) continue;
        const move = cheapestUncrossMove(A, B, C, D, CROSSING_CLEARANCE);
        if (!move) continue;
        move.node.fx += move.dx * CROSS_AVOID_STRENGTH;
        move.node.fy += move.dy * CROSS_AVOID_STRENGTH;
      }
    }

    for (const node of state.nodes) {
      node.vx = (node.vx + node.fx) * DAMPING;
      node.vy = (node.vy + node.fy) * DAMPING;
      node.x = Math.max(MARGIN, Math.min(w - MARGIN, node.x + node.vx));
      node.y = Math.max(MARGIN, Math.min(h - MARGIN, node.y + node.vy));
    }
  }
}

// Force-settling balances repulsion against tag-springs but doesn't
// guarantee cards stay far enough apart to avoid visually overlapping —
// this pass fixes any remaining overlap directly, so cards never hide
// each other's text.
function resolveCollisions() {
  const w = state.cardsWrap.clientWidth || 900;
  const h = state.cardsWrap.clientHeight || 600;
  const n = state.nodes.length;

  for (let pass = 0; pass < COLLISION_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const A = state.nodes[i];
        const B = state.nodes[j];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        if (dist < CARD_MIN_DIST) {
          moved = true;
          const push = (CARD_MIN_DIST - dist) / 2;
          const ux = dx / dist;
          const uy = dy / dist;
          A.x -= ux * push;
          A.y -= uy * push;
          B.x += ux * push;
          B.y += uy * push;
        }
      }
    }
    if (!moved) break;
  }

  for (const node of state.nodes) {
    node.x = Math.max(MARGIN, Math.min(w - MARGIN, node.x));
    node.y = Math.max(MARGIN, Math.min(h - MARGIN, node.y));
  }
}

function renderDom() {
  state.cardsWrap.innerHTML = '';
  state.svg.innerHTML = '';
  const w = state.cardsWrap.clientWidth || 900;
  const h = state.cardsWrap.clientHeight || 600;
  state.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  for (const e of state.edges) {
    const A = state.nodes[e.a];
    const B = state.nodes[e.b];
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', A.x);
    line.setAttribute('y1', A.y);
    line.setAttribute('x2', B.x);
    line.setAttribute('y2', B.y);
    line.setAttribute('opacity', Math.min(0.3 + e.weight * 0.12, 0.75).toFixed(2));
    state.svg.appendChild(line);
    e.lineEl = line;
  }

  for (const node of state.nodes) {
    const floatEl = document.createElement('div');
    floatEl.className = 'gallery-card-float';
    floatEl.style.left = `${node.x}px`;
    floatEl.style.top = `${node.y}px`;

    const card = document.createElement('div');
    const note = node.note;
    card.className = 'gallery-card';
    const title = note.title || 'Untitled';
    const titleClass = note.title ? 'card-title' : 'card-title untitled';
    const tagsHtml = note.tags.length
      ? `<div class="card-tags">${note.tags.slice(0, 3).map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>`
      : '';
    card.innerHTML = `
      <div class="${titleClass}">${escapeHtml(title)}</div>
      <div class="card-snippet">${escapeHtml(snippetFor(note))}</div>
      ${tagsHtml}
    `;

    if (note.pinned) {
      const badge = document.createElement('div');
      badge.className = 'card-pin-badge';
      badge.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
      card.appendChild(badge);
    }

    card.addEventListener('click', () => state.onOpen(note.id));
    floatEl.appendChild(card);
    state.cardsWrap.appendChild(floatEl);
    node.el = floatEl;
  }

  // Secret notes: a static, isolated stack — no float animation, no
  // connector lines, positioned once and left alone.
  for (const node of state.secretNodes) {
    const wrap = document.createElement('div');
    wrap.className = 'gallery-card-float';
    wrap.style.left = `${node.x}px`;
    wrap.style.top = `${node.y}px`;

    const card = document.createElement('div');
    card.className = 'gallery-card secret';
    card.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>${escapeHtml(node.note.title || 'Untitled')}</span>`;
    card.addEventListener('click', () => state.onOpen(node.note.id));

    wrap.appendChild(card);
    state.cardsWrap.appendChild(wrap);
  }
}

function startLoop() {
  cancelAnimationFrame(state.rafId);
  const tick = (t) => {
    const time = t / 1000;
    for (const node of state.nodes) {
      node.bx = Math.sin(time * node.floatSpeed + node.floatPhase) * node.floatAmpX;
      node.by = Math.cos(time * node.floatSpeed * 0.8 + node.floatPhase) * node.floatAmpY;
      if (node.el) {
        // Whole-pixel offsets only — sub-pixel transforms make Chromium
        // re-rasterize the card's text every frame, which reads as blur.
        node.el.style.transform = `translate(${Math.round(node.bx)}px, ${Math.round(node.by)}px)`;
      }
    }
    for (const e of state.edges) {
      if (!e.lineEl) continue;
      const A = state.nodes[e.a];
      const B = state.nodes[e.b];
      e.lineEl.setAttribute('x1', A.x + A.bx);
      e.lineEl.setAttribute('y1', A.y + A.by);
      e.lineEl.setAttribute('x2', B.x + B.bx);
      e.lineEl.setAttribute('y2', B.y + B.by);
    }
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  cancelAnimationFrame(state.rafId);
  state.rafId = null;
}
