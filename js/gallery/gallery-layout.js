// Layout of the gallery: where each note card sits on the canvas.
//
// Cards whose notes share tags are linked by springs, every card repels
// every other one, and each group of linked notes is pulled toward its own
// anchor point: a tiny force-directed layout, no graph library. Once the
// forces settle, hard constraints keep cards from overlapping, off
// connector lines they are not part of, off crossings between unrelated
// lines and out of the top-left corner reserved for secret notes.
//
// Pure computation: this module never touches the DOM.

// ---------- Forces ----------
const REPULSION_STRENGTH = 18000;
const SPRING_STRENGTH = 0.025;
const ANCHOR_STRENGTH = 0.006;
const VELOCITY_DAMPING = 0.82;
const SETTLE_ITERATIONS = 200;
const CANVAS_MARGIN = 110;
const INITIAL_SCATTER = 160;

// A spring's rest length shrinks as its two notes share more tags.
const SPRING_BASE_LENGTH = 320;
const SPRING_LENGTH_PER_SHARED_TAG = 22;
const MAX_COUNTED_SHARED_TAGS = 4;

// ---------- Anchors ----------
// Unlinked notes gather left of center, clear of the editor panel that
// opens over the right half of the screen.
const MAIN_ANCHOR_X_RATIO = 0.28;
const MAIN_ANCHOR_Y_RATIO = 0.5;
// Each group of 2+ linked notes gets its own anchor on this ellipse around
// the main cluster, so it settles apart as its own constellation. Values
// are ratios of the canvas size.
const ORBIT_CENTER_X_RATIO = 0.34;
const ORBIT_CENTER_Y_RATIO = 0.5;
const ORBIT_RADIUS_X_RATIO = 0.14;
const ORBIT_RADIUS_Y_RATIO = 0.17;

// ---------- Hard constraints ----------
// Minimum center-to-center distance between cards: a card is 190px wide
// and grows slightly on hover.
const MIN_CARD_DISTANCE = 240;
const COLLISION_PASSES = 40;
// Minimum distance between a card's center and any connector line it is
// not an endpoint of, so a line never seems to run under a card.
const MIN_LINE_DISTANCE = 115;
const LINE_AVOIDANCE_STRENGTH = 0.4;
const LINE_AVOIDANCE_PASSES = 25;
// When two unrelated lines cross, the endpoint closest to the other line
// moves to that line's far side. The soft version pulls during settling;
// the hard version steps afterwards. Steps are small and repeated: one big
// jump uncrosses the pair but shoves the card onto other lines and cards.
// The clearance keeps the fix stable under the float animation, which
// moves lines by up to about 9px.
const CROSSING_AVOIDANCE_STRENGTH = 0.18;
const CROSSING_CLEARANCE = 34;
const CROSSING_PASSES = 80;
const CROSSING_STEP = 0.4;
// Each constraint can break another one, so they run in alternating rounds.
const CONSTRAINT_ROUNDS = 5;

// ---------- Secret-note stack ----------
// A fixed column in the top-left corner, outside the physics entirely.
const SECRET_STACK_X = 130;
const SECRET_STACK_TOP = 70;
const SECRET_STACK_GAP = 62;
// Card sizes from style.css, used to keep regular cards off the stack.
const CARD_HALF_WIDTH = 95;
const CARD_HALF_HEIGHT = 60;
const SECRET_CARD_HALF_HEIGHT = 22;
const SECRET_ZONE_GAP = 20;

// ---------- Float animation ----------
const FLOAT_SPEED_MINIMUM = 0.12;
const FLOAT_SPEED_RANGE = 0.13;
const FLOAT_AMPLITUDE_MINIMUM = 4;
const FLOAT_AMPLITUDE_RANGE = 5;

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function randomBetween(minimum, range) {
  return minimum + Math.random() * range;
}

// Deterministic text-to-angle hash, so a group of linked notes lands in
// about the same spot on every render, whatever the order of the notes.
function hashToAngle(text) {
  let hash = 0;
  for (let index = 0; index < text.length; index++) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  }
  return ((Math.abs(hash) % 10000) / 10000) * Math.PI * 2;
}

// ---------- Bounds ----------

function createBounds(width, height, secretNoteCount) {
  const lastSecretCardY = SECRET_STACK_TOP + (secretNoteCount - 1) * SECRET_STACK_GAP;
  const secretZone = secretNoteCount === 0
    ? null
    : {
        right: SECRET_STACK_X + 2 * CARD_HALF_WIDTH + SECRET_ZONE_GAP,
        bottom: lastSecretCardY + SECRET_CARD_HALF_HEIGHT + CARD_HALF_HEIGHT + SECRET_ZONE_GAP,
      };
  return { width, height, secretZone };
}

// Keeps a card inside the canvas margins and out of the secret-note
// corner, leaving the corner along whichever edge is closer.
function keepInBounds(node, bounds) {
  const maximumX = bounds.width - CANVAS_MARGIN;
  const maximumY = bounds.height - CANVAS_MARGIN;
  node.x = clamp(node.x, CANVAS_MARGIN, maximumX);
  node.y = clamp(node.y, CANVAS_MARGIN, maximumY);

  const zone = bounds.secretZone;
  if (!zone || node.x >= zone.right || node.y >= zone.bottom) return;
  if (zone.right - node.x < zone.bottom - node.y) {
    node.x = Math.min(zone.right, maximumX);
  } else {
    node.y = Math.min(zone.bottom, maximumY);
  }
}

// ---------- Graph ----------

function createNodes(notes, width, height) {
  return notes.map((note) => ({
    note,
    x: 0,
    y: 0,
    velocityX: 0,
    velocityY: 0,
    forceX: 0,
    forceY: 0,
    anchorX: width * MAIN_ANCHOR_X_RATIO,
    anchorY: height * MAIN_ANCHOR_Y_RATIO,
    floatPhase: 0,
    floatSpeed: 0,
    floatAmplitudeX: 0,
    floatAmplitudeY: 0,
  }));
}

// One edge per pair of notes sharing at least one tag.
function createEdges(notes) {
  const edges = [];
  for (let startIndex = 0; startIndex < notes.length; startIndex++) {
    for (let endIndex = startIndex + 1; endIndex < notes.length; endIndex++) {
      const sharedTagCount = notes[startIndex].tags.filter((tag) => notes[endIndex].tags.includes(tag)).length;
      if (sharedTagCount > 0) edges.push({ startIndex, endIndex, sharedTagCount });
    }
  }
  return edges;
}

function edgesShareNode(firstEdge, secondEdge) {
  return (
    firstEdge.startIndex === secondEdge.startIndex ||
    firstEdge.startIndex === secondEdge.endIndex ||
    firstEdge.endIndex === secondEdge.startIndex ||
    firstEdge.endIndex === secondEdge.endIndex
  );
}

// Union-find over node indices: groups of notes connected through shared
// tags, the "constellations".
function findConnectedGroups(nodeCount, edges) {
  const parentOf = Array.from({ length: nodeCount }, (_, index) => index);
  const findRoot = (index) => {
    let current = index;
    while (parentOf[current] !== current) {
      parentOf[current] = parentOf[parentOf[current]];
      current = parentOf[current];
    }
    return current;
  };

  for (const edge of edges) {
    const startRoot = findRoot(edge.startIndex);
    const endRoot = findRoot(edge.endIndex);
    if (startRoot !== endRoot) parentOf[startRoot] = endRoot;
  }

  const groups = new Map();
  for (let index = 0; index < nodeCount; index++) {
    const root = findRoot(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(index);
  }
  return Array.from(groups.values());
}

// Lone notes keep the main anchor: scattering each one on its own would
// look chaotic rather than like deliberate constellations.
function assignGroupAnchors(nodes, edges, width, height) {
  const linkedGroups = findConnectedGroups(nodes.length, edges).filter((group) => group.length >= 2);
  for (const group of linkedGroups) {
    const groupKey = group.map((index) => nodes[index].note.id).sort().join('|');
    const angle = hashToAngle(groupKey);
    const anchorX = width * ORBIT_CENTER_X_RATIO + Math.cos(angle) * width * ORBIT_RADIUS_X_RATIO;
    const anchorY = height * ORBIT_CENTER_Y_RATIO + Math.sin(angle) * height * ORBIT_RADIUS_Y_RATIO;
    for (const index of group) {
      nodes[index].anchorX = anchorX;
      nodes[index].anchorY = anchorY;
    }
  }
}

// A card shown before starts from its previous spot and keeps its float
// motion; a new card starts near its anchor.
function seedPositions(nodes, previousNodes) {
  const previousById = new Map(previousNodes.map((node) => [node.note.id, node]));
  for (const node of nodes) {
    const previous = previousById.get(node.note.id);
    if (previous) {
      node.x = previous.x;
      node.y = previous.y;
      node.floatPhase = previous.floatPhase;
      node.floatSpeed = previous.floatSpeed;
      node.floatAmplitudeX = previous.floatAmplitudeX;
      node.floatAmplitudeY = previous.floatAmplitudeY;
    } else {
      node.x = node.anchorX + randomBetween(-INITIAL_SCATTER / 2, INITIAL_SCATTER);
      node.y = node.anchorY + randomBetween(-INITIAL_SCATTER / 2, INITIAL_SCATTER);
      node.floatPhase = randomBetween(0, Math.PI * 2);
      node.floatSpeed = randomBetween(FLOAT_SPEED_MINIMUM, FLOAT_SPEED_RANGE);
      node.floatAmplitudeX = randomBetween(FLOAT_AMPLITUDE_MINIMUM, FLOAT_AMPLITUDE_RANGE);
      node.floatAmplitudeY = randomBetween(FLOAT_AMPLITUDE_MINIMUM, FLOAT_AMPLITUDE_RANGE);
    }
  }
}

// ---------- Geometry ----------

// Vector from the closest point of the segment start-end to `point`, and
// its length.
function offsetFromSegment(point, start, end) {
  const segmentX = end.x - start.x;
  const segmentY = end.y - start.y;
  const lengthSquared = segmentX * segmentX + segmentY * segmentY || 1;
  const position = clamp(((point.x - start.x) * segmentX + (point.y - start.y) * segmentY) / lengthSquared, 0, 1);
  let offsetX = point.x - (start.x + segmentX * position);
  let offsetY = point.y - (start.y + segmentY * position);
  if (offsetX === 0 && offsetY === 0) {
    // Exactly on the line: push perpendicular to it.
    const length = Math.sqrt(lengthSquared);
    offsetX = -segmentY / length;
    offsetY = segmentX / length;
  }
  return { offsetX, offsetY, distance: Math.sqrt(offsetX * offsetX + offsetY * offsetY) || 0.01 };
}

// True when segment A crosses segment B away from their endpoints.
function segmentsCross(startA, endA, startB, endB) {
  const directionAX = endA.x - startA.x;
  const directionAY = endA.y - startA.y;
  const directionBX = endB.x - startB.x;
  const directionBY = endB.y - startB.y;
  const denominator = directionAX * directionBY - directionAY * directionBX;
  if (Math.abs(denominator) < 1e-6) return false; // Parallel, or near enough.
  const positionOnA = ((startB.x - startA.x) * directionBY - (startB.y - startA.y) * directionBX) / denominator;
  const positionOnB = ((startB.x - startA.x) * directionAY - (startB.y - startA.y) * directionAX) / denominator;
  return positionOnA > 0.02 && positionOnA < 0.98 && positionOnB > 0.02 && positionOnB < 0.98;
}

// Two segments cross only when each one's endpoints sit on opposite sides
// of the other. The cheapest fix moves whichever of the four endpoints is
// nearest the other line over to its partner's side. Returns that move as
// { node, deltaX, deltaY, cost }.
function findCheapestUncrossingMove(startA, endA, startB, endB) {
  let cheapestMove = null;
  const consider = (point, partner, lineStart, lineEnd) => {
    const lineX = lineEnd.x - lineStart.x;
    const lineY = lineEnd.y - lineStart.y;
    const length = Math.sqrt(lineX * lineX + lineY * lineY) || 1;
    const normalX = -lineY / length;
    const normalY = lineX / length;
    const pointSide = (point.x - lineStart.x) * normalX + (point.y - lineStart.y) * normalY;
    const partnerSide = (partner.x - lineStart.x) * normalX + (partner.y - lineStart.y) * normalY;
    const shift = (partnerSide >= 0 ? 1 : -1) * CROSSING_CLEARANCE - pointSide;
    const cost = Math.abs(shift);
    if (!cheapestMove || cost < cheapestMove.cost) {
      cheapestMove = { node: point, deltaX: normalX * shift, deltaY: normalY * shift, cost };
    }
  };
  consider(startA, endA, startB, endB);
  consider(endA, startA, startB, endB);
  consider(startB, endB, startA, endA);
  consider(endB, startB, startA, endA);
  return cheapestMove;
}

// Calls visit(offset) for every connector line closer than
// MIN_LINE_DISTANCE to the card at nodeIndex, skipping its own lines.
function forEachNearbyForeignLine(nodes, edges, nodeIndex, visit) {
  const node = nodes[nodeIndex];
  for (const edge of edges) {
    if (edge.startIndex === nodeIndex || edge.endIndex === nodeIndex) continue;
    const offset = offsetFromSegment(node, nodes[edge.startIndex], nodes[edge.endIndex]);
    if (offset.distance < MIN_LINE_DISTANCE) visit(offset);
  }
}

// Calls visit(startA, endA, startB, endB) for every pair of unrelated
// connector lines that currently cross.
function forEachCrossing(nodes, edges, visit) {
  for (let firstIndex = 0; firstIndex < edges.length; firstIndex++) {
    const firstEdge = edges[firstIndex];
    for (let secondIndex = firstIndex + 1; secondIndex < edges.length; secondIndex++) {
      const secondEdge = edges[secondIndex];
      if (edgesShareNode(firstEdge, secondEdge)) continue;
      const startA = nodes[firstEdge.startIndex];
      const endA = nodes[firstEdge.endIndex];
      const startB = nodes[secondEdge.startIndex];
      const endB = nodes[secondEdge.endIndex];
      if (segmentsCross(startA, endA, startB, endB)) visit(startA, endA, startB, endB);
    }
  }
}

// ---------- Soft forces ----------

function applyRepulsionAndAnchors(nodes) {
  for (const node of nodes) {
    let forceX = 0;
    let forceY = 0;
    for (const other of nodes) {
      if (other === node) continue;
      const deltaX = node.x - other.x;
      const deltaY = node.y - other.y;
      const distanceSquared = deltaX * deltaX + deltaY * deltaY || 1;
      const distance = Math.sqrt(distanceSquared);
      const force = REPULSION_STRENGTH / distanceSquared;
      forceX += (deltaX / distance) * force;
      forceY += (deltaY / distance) * force;
    }
    // Each card is pulled toward its own group's anchor rather than one
    // shared center: that is what lets separate groups drift apart.
    node.forceX = forceX + (node.anchorX - node.x) * ANCHOR_STRENGTH;
    node.forceY = forceY + (node.anchorY - node.y) * ANCHOR_STRENGTH;
  }
}

function applySprings(nodes, edges) {
  for (const edge of edges) {
    const start = nodes[edge.startIndex];
    const end = nodes[edge.endIndex];
    const deltaX = end.x - start.x;
    const deltaY = end.y - start.y;
    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY) || 1;
    const countedTags = Math.min(edge.sharedTagCount, MAX_COUNTED_SHARED_TAGS);
    const restLength = Math.max(MIN_CARD_DISTANCE, SPRING_BASE_LENGTH - countedTags * SPRING_LENGTH_PER_SHARED_TAG);
    const force = (distance - restLength) * SPRING_STRENGTH;
    const unitX = deltaX / distance;
    const unitY = deltaY / distance;
    start.forceX += unitX * force;
    start.forceY += unitY * force;
    end.forceX -= unitX * force;
    end.forceY -= unitY * force;
  }
}

function applyLineAvoidance(nodes, edges) {
  nodes.forEach((node, nodeIndex) => {
    forEachNearbyForeignLine(nodes, edges, nodeIndex, (offset) => {
      const force = (MIN_LINE_DISTANCE - offset.distance) * LINE_AVOIDANCE_STRENGTH;
      node.forceX += (offset.offsetX / offset.distance) * force;
      node.forceY += (offset.offsetY / offset.distance) * force;
    });
  });
}

// A directed pull toward uncrossing each crossing pair, rather than just
// spreading everything apart. Still a heuristic: some tag graphs cannot be
// drawn without crossings at all.
function applyCrossingAvoidance(nodes, edges) {
  forEachCrossing(nodes, edges, (startA, endA, startB, endB) => {
    const move = findCheapestUncrossingMove(startA, endA, startB, endB);
    move.node.forceX += move.deltaX * CROSSING_AVOIDANCE_STRENGTH;
    move.node.forceY += move.deltaY * CROSSING_AVOIDANCE_STRENGTH;
  });
}

function moveNodes(nodes, bounds) {
  for (const node of nodes) {
    node.velocityX = (node.velocityX + node.forceX) * VELOCITY_DAMPING;
    node.velocityY = (node.velocityY + node.forceY) * VELOCITY_DAMPING;
    node.x += node.velocityX;
    node.y += node.velocityY;
    keepInBounds(node, bounds);
  }
}

function settleForces(nodes, edges, bounds) {
  for (let iteration = 0; iteration < SETTLE_ITERATIONS; iteration++) {
    applyRepulsionAndAnchors(nodes);
    applySprings(nodes, edges);
    applyLineAvoidance(nodes, edges);
    applyCrossingAvoidance(nodes, edges);
    moveNodes(nodes, bounds);
  }
}

// ---------- Hard constraints ----------

// The forces balance out but do not guarantee spacing, so any remaining
// overlap is pushed apart directly: cards never hide each other's text.
function resolveCollisions(nodes, bounds) {
  for (let pass = 0; pass < COLLISION_PASSES; pass++) {
    let hasMoved = false;
    for (let firstIndex = 0; firstIndex < nodes.length; firstIndex++) {
      for (let secondIndex = firstIndex + 1; secondIndex < nodes.length; secondIndex++) {
        const first = nodes[firstIndex];
        const second = nodes[secondIndex];
        const deltaX = second.x - first.x;
        const deltaY = second.y - first.y;
        const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY) || 0.01;
        if (distance >= MIN_CARD_DISTANCE) continue;
        hasMoved = true;
        const push = (MIN_CARD_DISTANCE - distance) / 2;
        const unitX = deltaX / distance;
        const unitY = deltaY / distance;
        first.x -= unitX * push;
        first.y -= unitY * push;
        second.x += unitX * push;
        second.y += unitY * push;
      }
    }
    if (!hasMoved) break;
  }
  for (const node of nodes) keepInBounds(node, bounds);
}

function resolveLineOverlaps(nodes, edges, bounds) {
  if (!edges.length) return;
  for (let pass = 0; pass < LINE_AVOIDANCE_PASSES; pass++) {
    let hasMoved = false;
    nodes.forEach((node, nodeIndex) => {
      forEachNearbyForeignLine(nodes, edges, nodeIndex, (offset) => {
        hasMoved = true;
        const push = MIN_LINE_DISTANCE - offset.distance;
        node.x += (offset.offsetX / offset.distance) * push;
        node.y += (offset.offsetY / offset.distance) * push;
      });
      keepInBounds(node, bounds);
    });
    if (!hasMoved) break;
  }
}

function resolveCrossings(nodes, edges, bounds) {
  if (edges.length < 2) return;
  for (let pass = 0; pass < CROSSING_PASSES; pass++) {
    let fixedCount = 0;
    forEachCrossing(nodes, edges, (startA, endA, startB, endB) => {
      const move = findCheapestUncrossingMove(startA, endA, startB, endB);
      if (move.cost === 0) return;
      move.node.x += move.deltaX * CROSSING_STEP;
      move.node.y += move.deltaY * CROSSING_STEP;
      keepInBounds(move.node, bounds);
      fixedCount++;
    });
    if (fixedCount === 0) break;
  }
}

function enforceHardConstraints(nodes, edges, bounds) {
  for (let round = 0; round < CONSTRAINT_ROUNDS; round++) {
    resolveCollisions(nodes, bounds);
    resolveLineOverlaps(nodes, edges, bounds);
    resolveCrossings(nodes, edges, bounds);
  }
}

// ---------- Entry point ----------

// Returns { nodes, edges, secretNodes }. Each node is { note, x, y, ... }
// with the float animation parameters; each edge links two node indices.
// `previousNodes` (from the last layout) keeps cards where they were.
export function computeGalleryLayout(notes, { width, height, previousNodes = [] }) {
  const regularNotes = notes.filter((note) => !note.secret);
  const secretNotes = notes.filter((note) => note.secret);

  const secretNodes = secretNotes.map((note, index) => ({
    note,
    x: SECRET_STACK_X,
    y: SECRET_STACK_TOP + index * SECRET_STACK_GAP,
  }));

  const bounds = createBounds(width, height, secretNodes.length);
  const nodes = createNodes(regularNotes, width, height);
  const edges = createEdges(regularNotes);
  assignGroupAnchors(nodes, edges, width, height);
  seedPositions(nodes, previousNodes);
  settleForces(nodes, edges, bounds);
  enforceHardConstraints(nodes, edges, bounds);

  return { nodes, edges, secretNodes };
}
