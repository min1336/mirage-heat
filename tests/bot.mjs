/**
 * A road-following autopilot used by the tests (and the balance report) to
 * prove that the city is actually navigable: it plans on the intersection
 * grid, drives lane offsets, and hands the same DriveInput a human would.
 */

export function planRoute(city, from, to) {
  const gi = city.grid;
  const si = (p) => Math.max(0, Math.min(gi, Math.round(p.x / city.spacing)));
  const sj = (p) => Math.max(0, Math.min(gi, Math.round(p.y / city.spacing)));
  const start = { i: si(from), j: sj(from) };
  const goal = { i: si(to), j: sj(to) };
  const key = (i, j) => i * 100 + j;
  const prev = new Map();
  const q = [start];
  prev.set(key(start.i, start.j), null);
  let found = false;
  while (q.length) {
    const cur = q.shift();
    if (cur.i === goal.i && cur.j === goal.j) {
      found = true;
      break;
    }
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const ni = cur.i + di;
      const nj = cur.j + dj;
      if (ni < 0 || nj < 0 || ni > gi || nj > gi) continue;
      const k = key(ni, nj);
      if (prev.has(k)) continue;
      prev.set(k, cur);
      q.push({ i: ni, j: nj });
    }
  }
  if (!found) return [to];
  const nodes = [];
  let cur = { i: goal.i, j: goal.j };
  while (cur) {
    nodes.push(cur);
    cur = prev.get(key(cur.i, cur.j));
  }
  nodes.reverse();

  // lane-offset waypoints, right-hand traffic
  const pts = [];
  for (let n = 1; n < nodes.length; n++) {
    const a = nodes[n - 1];
    const b = nodes[n];
    const ax = a.i * city.spacing;
    const ay = a.j * city.spacing;
    const bx = b.i * city.spacing;
    const by = b.j * city.spacing;
    const dx = Math.sign(bx - ax);
    const dy = Math.sign(by - ay);
    const offX = -dy * 22;
    const offY = dx * 22;
    pts.push({ x: ax + offX + dx * 40, y: ay + offY + dy * 40 });
    pts.push({ x: bx + offX - dx * 40, y: by + offY - dy * 40 });
  }
  pts.push({ x: to.x, y: to.y });
  return pts;
}

export function makeBot(world) {
  let route = null;
  let routeKey = '';
  let idx = 0;
  let stuck = 0;
  let reversing = 0;
  let reverseSteer = 0;
  let unwedge = 0;

  const nearest = (pos) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < route.length; i++) {
      const d = Math.hypot(route[i].x - pos.x, route[i].y - pos.y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };

  return function drive(dt) {
    const p = world.player;
    const m = world.activeMission;
    const target = m?.target ?? null;
    const goalKey = target ? `${Math.round(target.x)},${Math.round(target.y)}` : 'none';
    if (goalKey !== routeKey) {
      routeKey = goalKey;
      route = target ? planRoute(world.city, p.pos, target) : null;
      idx = 0;
      if (route && route.length) idx = Math.max(0, nearest(p.pos) - 1);
    }
    if (!route || route.length === 0) {
      return { throttle: 0, steer: 0, handbrake: false, boost: false };
    }

    // advance waypoints
    while (idx < route.length - 1 && Math.hypot(route[idx].x - p.pos.x, route[idx].y - p.pos.y) < 70) {
      idx++;
    }
    const wp = route[idx];
    const dx = wp.x - p.pos.x;
    const dy = wp.y - p.pos.y;
    const want = Math.atan2(dy, dx);
    let diff = want - p.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    // look at the next turn too, so we brake before it
    const next = route[Math.min(idx + 1, route.length - 1)];
    const want2 = Math.atan2(next.y - p.pos.y, next.x - p.pos.x);
    let diff2 = want2 - p.heading;
    while (diff2 > Math.PI) diff2 -= Math.PI * 2;
    while (diff2 < -Math.PI) diff2 += Math.PI * 2;
    const turn = Math.max(Math.abs(diff), Math.abs(diff2) * 0.7);

    let throttle = 1;
    if (turn > 0.55 && p.speed > 300) throttle = 0.2;
    if (turn > 0.9 && p.speed > 200) throttle = -0.4;
    if (p.speed > 430) throttle = Math.min(throttle, 0.4);

    let steer = Math.max(-1, Math.min(1, diff * 2.2));

    // look through the city: if a wall is ahead, steer around it and slow down
    if (world.index) {
      const probe = 120;
      const ahead = world.index.raycast(p.pos, { x: Math.cos(p.heading), y: Math.sin(p.heading) }, probe);
      if (ahead < probe) {
        const lh = p.heading - 0.7;
        const rh = p.heading + 0.7;
        const dl = world.index.raycast(p.pos, { x: Math.cos(lh), y: Math.sin(lh) }, probe * 1.4);
        const dr = world.index.raycast(p.pos, { x: Math.cos(rh), y: Math.sin(rh) }, probe * 1.4);
        steer = dl > dr ? -1 : 1;
        if (ahead < 55) throttle = -0.6;
      }
    }

    if (p.speed < 22) stuck += dt;
    else stuck = 0;
    if (stuck > 1.0) {
      reversing = 1.2;
      reverseSteer = Math.abs(diff) > 0.6 ? Math.sign(diff) : -steer;
      stuck = 0;
      unwedge++;
    } else if (p.speed > 80) {
      unwedge = 0;
    }
    if (reversing > 0) {
      reversing -= dt;
      if (unwedge > 2) {
        // fully wedged: reset the route from where we actually are
        routeKey = '';
      }
      return { throttle: -1, steer: reverseSteer, handbrake: false, boost: false };
    }

    const boost = Math.abs(diff) < 0.12 && p.speed > 220 && p.nitro > 0.35;
    return { throttle, steer, handbrake: Math.abs(diff) < 0.18, boost };
  };
}
