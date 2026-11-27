// Fast exact reimplementation of makefun-diff 1.0.0.
//
// The edit script is Myers's greedy search with makefun-diff's tie-break:
// on equal reach the deletion wins (jsdiff prefers the insertion). This
// module reproduces that search with typed arrays and integer line ids so
// the returned patch string is identical for every input, only faster.

// Split a text into lines on "\n". A line's identity is its content plus
// whether it ends with "\n" (only a text's last line can lack one), encoded
// as one integer: interned content id * 2 + (hasNewline ? 1 : 0). Contents
// are interned in a Map shared by both texts of a case, so line equality
// is an integer comparison. The split parts are kept for patch output.
function tokenize(oldText, newText) {
  const ids = new Map();
  let nextId = 0;
  const scan = (text) => {
    if (text === '') return { parts: [], count: 0, bare: false, lineIds: new Int32Array(0) };
    const parts = text.split('\n');
    let count = parts.length;
    let bare = false;
    if (parts[count - 1] === '') count--; // text ends with "\n": no extra line
    else bare = true; // last line has no "\n"
    const lineIds = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const part = parts[i];
      let pid = ids.get(part);
      if (pid === undefined) {
        pid = nextId++;
        ids.set(part, pid);
      }
      lineIds[i] = pid * 2 + (bare && i === count - 1 ? 0 : 1);
    }
    return { parts, count, bare, lineIds };
  };
  const a = scan(oldText);
  const b = scan(newText);
  return {
    aParts: a.parts, aCount: a.count, aBare: a.bare, aIds: a.lineIds,
    bParts: b.parts, bCount: b.count, bBare: b.bare, bIds: b.lineIds,
  };
}

// Myers forward search over the middle slices a (length n) and b (length m),
// storing each level's furthest-x table for the backtrack. Returns the op
// stream of the middle segment: 0 = keep, 1 = delete, 2 = insert.
function middleOps(a, b, n, m) {
  if (n === 0) return new Int8Array(m).fill(2);
  if (m === 0) return new Int8Array(n).fill(1);

  // Level 0: the initial snake from (0, 0).
  let x = 0;
  while (x < n && x < m && a[x] === b[x]) x++;
  if (x >= n && x >= m) return new Int8Array(x); // all keeps

  // Per-level furthest-x tables, kept for the backtrack. (A single flat
  // trace array was tried and measured slower: the small per-level arrays
  // stay cache-resident, the flat one's levels stride far apart.)
  const trace = [Int32Array.of(x)];
  const maxD = n + m;
  let foundD = -1;
  let prev = trace[0];
  for (let d = 1; d <= maxD; d++) {
    const cur = new Int32Array(2 * d + 1);
    // A predecessor is a candidate only when it exists (baseline: the
    // stored path is not undefined), has not consumed its whole text, and
    // is not a dead cell (-1). Dead cells must stay dead: treating a -1
    // as x=-1 with a deletion reaching x=0 would resurrect paths the
    // baseline does not have.
    for (let k = -d, i = 0; k <= d; k += 2, i += 2) {
      // Deletion predecessor: diagonal k-1 at level d-1, index i-2 in prev.
      const dp = i >= 2 ? prev[i - 2] : -1;
      const byDel = dp >= 0 && dp < n ? dp + 1 : -1;
      // Insertion predecessor: diagonal k+1 at level d-1, index i in prev.
      const ip = i <= 2 * d - 2 ? prev[i] : -1;
      const byIns = ip >= 0 && ip - (k + 1) < m ? ip : -1;
      if (byDel < 0 && byIns < 0) {
        cur[i] = -1;
        continue;
      }
      let cx = byDel >= byIns ? byDel : byIns;
      let cy = cx - k;
      while (cx < n && cy < m && a[cx] === b[cy]) {
        cx++;
        cy++;
      }
      cur[i] = cx;
      if (cx >= n && cy >= m) {
        foundD = d;
        break;
      }
    }
    trace.push(cur);
    if (foundD !== -1) break;
    prev = cur;
  }
  if (foundD === -1) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack from (n, m), re-applying the same choice rule level by level.
  // (px, py) is the point the already-reconstructed suffix starts from;
  // each step recovers one edit move and the snake that followed it.
  const ops = new Int8Array(n + m);
  let tail = n + m; // ops are filled backwards from here
  let px = n;
  let py = m;
  for (let d = foundD; d >= 1; d--) {
    const k = px - py;
    const i = k + d; // index of diagonal k in a level-d table
    const prv = trace[d - 1];
    // The same candidate rule as the forward pass (see there): a dead
    // cell (-1) or a missing diagonal is never a candidate.
    const dp = i >= 2 ? prv[i - 2] : -1;
    const byDel = dp >= 0 && dp < n ? dp + 1 : -1;
    const ip = i <= 2 * d - 2 ? prv[i] : -1;
    const byIns = ip >= 0 && ip - (k + 1) < m ? ip : -1;
    let xp; // predecessor point at level d-1 (after its snake)
    let yp;
    let midX; // point right after this level's edit move
    let midY;
    let op;
    if (byDel >= byIns) {
      xp = dp;
      yp = xp - (k - 1);
      midX = xp + 1;
      midY = yp;
      op = 1;
    } else {
      xp = ip;
      yp = xp - (k + 1);
      midX = xp;
      midY = yp + 1;
      op = 2;
    }
    const keeps = px - midX; // == py - midY, the snake after the move
    for (let t = 0; t < keeps; t++) ops[--tail] = 0;
    ops[--tail] = op;
    px = xp;
    py = yp;
  }
  // What remains is the level-0 snake from the origin.
  for (let t = 0; t < px; t++) ops[--tail] = 0;
  return ops.subarray(tail);
}

const CONTEXT = 3;

// A line as the patch writes it: op + content + "\n", plus a "%" line when
// the line is its text's last one and has no newline of its own.
function written(op, part, bare) {
  return bare ? `${op}${part}\n%\n` : `${op}${part}\n`;
}

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const { aParts, aCount, aBare, aIds, bParts, bCount, bBare, bIds } = tokenize(input.old, input.new);
  const n = aIds.length;
  const m = bIds.length;
  void aCount;
  void bCount;

  // Common prefix, then common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;

  const aMid = aIds.subarray(prefix, n - suffix);
  const bMid = bIds.subarray(prefix, m - suffix);
  const ops = middleOps(aMid, bMid, aMid.length, bMid.length);

  // Change runs between kept lines: { o, p, dels, ins } in full-text coords.
  const changes = [];
  let o = prefix;
  let p = prefix;
  let deleted = 0;
  let inserted = 0;
  let cur = null;
  for (let t = 0; t < ops.length; t++) {
    const op = ops[t];
    if (op === 0) {
      o++;
      p++;
      cur = null;
    } else if (op === 1) {
      if (cur === null) {
        cur = { o, p, dels: 0, ins: 0 };
        changes.push(cur);
      }
      cur.dels++;
      o++;
      deleted++;
    } else {
      if (cur === null) {
        cur = { o, p, dels: 0, ins: 0 };
        changes.push(cur);
      }
      cur.ins++;
      p++;
      inserted++;
    }
  }

  // Hunks: change runs at most 2*CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prevC = h === undefined ? undefined : h[h.length - 1];
    if (prevC !== undefined && c.o - (prevC.o + prevC.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', aParts[at], aBare && at === n - 1));
      for (let i = 0; i < c.dels; i++) out.push(written('-', aParts[c.o + i], aBare && c.o + i === n - 1));
      for (let i = 0; i < c.ins; i++) out.push(written('+', bParts[c.p + i], bBare && c.p + i === m - 1));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aParts[at], aBare && at === n - 1));
  }
  return out.join('');
}
