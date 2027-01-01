/** Turns head pose into plain observations. It reports what moved, never what someone feels. */
export type Reading = { t: number; face: boolean; yaw: number; pitch: number; size: number; brow: number };
export type Observation = { t: number; text: string; yaw: number; pitch: number };

/** MediaPipe's 4x4 facial transform (column-major) to head angles in degrees. */
export function headAngles(m: ArrayLike<number>) {
  const deg = 180 / Math.PI;
  return { yaw: Math.atan2(m[8], m[10]) * deg, pitch: Math.asin(Math.max(-1, Math.min(1, -m[9]))) * deg };
}

export function createObserver(hold = 700) {
  let base: Reading | null = null;
  const warm: Reading[] = [];
  const since: Record<string, number | undefined> = {};
  const active: Record<string, boolean> = {};
  return (r: Reading): Observation[] => {
    const out: Observation[] = [];
    const watch = (key: string, on: boolean, start: string, end?: string) => {
      if (on) {
        since[key] ??= r.t;
        if (!active[key] && r.t - since[key]! >= hold) { active[key] = true; out.push({ t: since[key]!, text: start, yaw: Math.round(r.yaw), pitch: Math.round(r.pitch) }); }
      } else {
        if (active[key] && end) out.push({ t: r.t, text: end, yaw: Math.round(r.yaw), pitch: Math.round(r.pitch) });
        since[key] = undefined;
        active[key] = false;
      }
    };
    watch('gone', !r.face, 'Face left the camera view', 'Face returned to the camera view');
    if (!r.face) return out;
    if (!base) { // everyone sits differently, so compare with this person's own first second
      warm.push(r);
      if (warm.length < 5) return out;
      const mean = (k: 'yaw' | 'pitch' | 'size' | 'brow') => warm.reduce((s, x) => s + x[k], 0) / warm.length;
      base = { ...r, yaw: mean('yaw'), pitch: mean('pitch'), size: mean('size'), brow: mean('brow') };
    }
    const turned = Math.abs(r.yaw - base.yaw) > 25 || Math.abs(r.pitch - base.pitch) > 20;
    watch('away', turned, 'Head turned away from the screen', 'Head turned back to the screen');
    watch('close', r.size > base.size * 1.25, 'Moved closer to the screen');
    watch('brow', r.brow - base.brow > 0.35, 'Brow lowered');
    return out;
  };
}
