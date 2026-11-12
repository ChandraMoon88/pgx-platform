import React, { useMemo } from "react";

function fmt(n) {
  return n >= 10 ? Math.round(n) : Number(n).toFixed(1);
}

function niceTicks(max, count) {
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => max / s <= count) || 10 * mag;
  const out = [];
  for (let v = 0; v <= max + 1e-9; v += step) {
    out.push(+v.toFixed(3));
  }
  return out;
}

export default function PkCurveSvg({ profile = {} }) {
  const chartData = useMemo(() => {
    const tmax = Math.max(0.1, Number(profile.tmax_h) || 1.5);
    const thalf = Math.max(0.2, Number(profile.half_life_h) || 6);
    const tau = Math.max(1, Number(profile.dosing_interval_h) || 24);
    const ke = Math.LN2 / thalf;

    const tOf = (ka) => Math.log(ka / ke) / (ka - ke);
    let lo = ke * 1.0001;
    let hi = ke * 1000;
    if (tOf(lo) < tmax) {
      lo = ke * 1.0001;
    }
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (tOf(mid) > tmax) lo = mid;
      else hi = mid;
    }
    const ka = (lo + hi) / 2;
    const c1 = (t) => (t <= 0 ? 0 : Math.exp(-ke * t) - Math.exp(-ka * t));
    const peak = c1(Math.log(ka / ke) / (ka - ke)) || 1;

    const horizon = Math.min(Math.max(thalf * 5, tau * 5), 24 * 14);
    const nDoses = Math.ceil(horizon / tau) + 1;
    const multi = (t) => {
      let s = 0;
      for (let n = 0; n < nDoses; n++) {
        s += c1(t - n * tau);
      }
      return s;
    };

    const N = 240;
    const pts = Array.from({ length: N + 1 }, (_, i) => {
      const t = (horizon * i) / N;
      return { t, s: c1(t) / peak, m: multi(t) / peak };
    });
    const yMax = Math.max(1.05, ...pts.map((p) => p.m)) * 1.08;

    const W = 720;
    const H = 280;
    const L = 46;
    const R = 20;
    const T = 20;
    const B = 36;
    const x = (t) => L + ((W - L - R) * t) / horizon;
    const y = (v) => T + (H - T - B) * (1 - v / yMax);
    const path = (key) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p[key]).toFixed(1)}`).join("");

    const xticks = niceTicks(horizon, 6);
    const yticks = niceTicks(yMax, 4);
    const halfT = Math.min(tmax + thalf, horizon);

    return {
      W,
      H,
      L,
      R,
      T,
      B,
      x,
      y,
      tmax,
      thalf,
      tau,
      halfT,
      c1,
      peak,
      xticks,
      yticks,
      pathSingle: path("s"),
      pathMulti: path("m")
    };
  }, [profile]);

  const { W, H, L, R, T, B, x, y, tmax, thalf, tau, halfT, c1, peak, xticks, yticks, pathSingle, pathMulti } = chartData;

  return (
    <figure className="tr-pk-figure">
      <svg className="tr-pk-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Illustrative concentration-time profile">
        {yticks.map((v) => (
          <g key={`y-${v}`}>
            <line className="tr-pk-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={L - 8} y={y(v) + 3} textAnchor="end" fill="#64748b" fontSize="11" fontFamily="monospace">
              {v}
            </text>
          </g>
        ))}
        {xticks.map((t) => (
          <g key={`x-${t}`}>
            <line className="tr-pk-grid" y1={T} y2={H - B} x1={x(t)} x2={x(t)} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={x(t)} y={H - B + 18} textAnchor="middle" fill="#64748b" fontSize="11" fontFamily="monospace">
              {t}
            </text>
          </g>
        ))}
        <line className="tr-pk-axis" x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#94a3b8" strokeWidth="1.2" />
        <line className="tr-pk-axis" x1={L} x2={L} y1={T} y2={H - B} stroke="#94a3b8" strokeWidth="1.2" />
        <path className="tr-pk-curve-alt" d={pathMulti} fill="none" stroke="#059669" strokeWidth="2" strokeDasharray="5 3" opacity="0.8" />
        <path className="tr-pk-curve" d={pathSingle} fill="none" stroke="#0284c7" strokeWidth="2.5" />
        <line className="tr-pk-dash-guide" strokeDasharray="3 3" x1={x(tmax)} x2={x(tmax)} y1={y(1)} y2={H - B} stroke="#dc2626" strokeWidth="1.2" />
        <circle cx={x(tmax)} cy={y(1)} r="3.5" fill="#dc2626" />
        <text className="tr-pk-lbl" x={x(tmax) + 8} y={y(1) - 6} fill="#dc2626" fontSize="11" fontWeight="600" fontFamily="sans-serif">
          Tmax {fmt(tmax)} h
        </text>
        <circle cx={x(halfT)} cy={y(c1(halfT) / peak)} r="3" fill="#0284c7" />
        <text className="tr-pk-lbl" x={x(halfT) + 8} y={y(c1(halfT) / peak) - 6} fill="#0369a1" fontSize="11" fontWeight="600" fontFamily="sans-serif">
          t½ {fmt(thalf)} h
        </text>
        <text x={W - R} y={H - 4} textAnchor="end" fill="#475569" fontSize="11" fontWeight="500">
          time (h)
        </text>
        <text x={12} y={T + 4} transform={`rotate(-90 12 ${T + 4})`} textAnchor="end" fill="#475569" fontSize="11" fontWeight="500">
          C / Cmax
        </text>
      </svg>
      <figcaption className="tr-pk-caption">
        <strong>Fig. 4.1</strong> Illustrative one-compartment profile from estimated Tmax ({fmt(tmax)} h) and half-life ({fmt(thalf)} h).
        Solid blue line: single dose. Dashed green line: repeat dosing every {profile.dosing_interval_h || tau} h steady-state accumulation.
      </figcaption>
    </figure>
  );
}

