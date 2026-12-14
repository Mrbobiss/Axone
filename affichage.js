"use strict";
const Graphiques = (() => {
  const mono = '10px Consolas, monospace';
  const margins = { left: 36, right: 12 };

  function surface(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { ctx, w, h };
  }

  function logo(canvas) {
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#165c42";
    ctx.fillRect(0, 0, 70, 70);
    ctx.beginPath();
    [[8,40],[19,40],[25,32],[30,46],[38,16],[42,52],[48,36],[62,36]]
      .forEach(([x,y], k) => k ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.lineWidth = 3.6;
    ctx.strokeStyle = "#c5eaca"; ctx.stroke();
  }

  function anatomy(canvas, degrees = 0) {
    const { ctx, w, h } = surface(canvas);
    const theta = degrees * Math.PI / 180;
    const points = new Map();
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const [id,x,y,z,r,parent] of Cellule.nodes) {
      const u = x * Math.cos(theta) + z * Math.sin(theta);
      points.set(id, { u, y, r, parent });
      xmin = Math.min(xmin,u); xmax = Math.max(xmax,u);
      ymin = Math.min(ymin,y); ymax = Math.max(ymax,y);
    }
    const scale = Math.min((w-18)/(xmax-xmin), (h-16)/(ymax-ymin));
    const tx = u => w/2 + (u - (xmin+xmax)/2) * scale;
    const ty = y => h/2 + (y - (ymin+ymax)/2) * scale;
    ctx.strokeStyle = "#23533d"; ctx.lineWidth = w > 300 ? 1.15 : 0.9;
    ctx.beginPath();
    for (const node of points.values()) {
      const parent = points.get(node.parent);
      if (!parent) continue;
      ctx.moveTo(tx(parent.u),ty(parent.y)); ctx.lineTo(tx(node.u),ty(node.y));
    }
    ctx.stroke();
    const soma = points.get(1);
    ctx.beginPath(); ctx.arc(tx(soma.u),ty(soma.y),Math.max(2.5,soma.r*scale),0,2*Math.PI);
    ctx.fillStyle = "#bb652d"; ctx.fill();
    if (w > 300) {
      ctx.fillStyle = "#35503e"; ctx.fillRect(12,h-12,50*scale,2);
      ctx.font = mono; ctx.fillText("50 µm",12,h-17);
    }
  }

  function axes(canvas, span, ymin, ymax, yticks, xticks, xlabels) {
    const {ctx,w,h} = surface(canvas);
    const left = margins.left, right = w - margins.right;
    const top = 7, bottom = h - (xlabels ? 17 : 6);
    const x = t => left + (t - span[0]) / (span[1] - span[0]) * (right-left);
    const y = v => bottom - (v-ymin) / (ymax-ymin) * (bottom-top);
    ctx.font = mono; ctx.lineWidth = .7; ctx.fillStyle = "#abc6b7";
    for (const tick of xticks) {
      ctx.strokeStyle = tick === 0 ? "#57796a" : "#345247";
      ctx.beginPath(); ctx.moveTo(x(tick),top); ctx.lineTo(x(tick),bottom); ctx.stroke();
      if (xlabels) {
        ctx.textAlign = "center"; ctx.fillText(tick, Math.min(w-14,Math.max(14,x(tick))), h-3);
      }
    }
    for (const tick of yticks) {
      ctx.strokeStyle = "#345247";
      ctx.beginPath(); ctx.moveTo(left,y(tick)); ctx.lineTo(right,y(tick)); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillText(tick,left-5,y(tick)+3);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(left,top,right-left,bottom-top); ctx.clip();
    return {ctx,x,y,left,right,top,bottom};
  }

  // Conserver les minima et maxima de chaque colonne pour rendre les pics étroits.
  function line(a, values, start, stop, sweep, color, dashed = false) {
    const width = Math.max(1, Math.ceil(a.right-a.left));
    const bucket = Math.max(1, Math.ceil((stop-start)/width));
    const add = k => a.ctx.lineTo(a.x((k-sweep.on)*1000/sweep.rate),a.y(values[k]));
    a.ctx.beginPath();
    for (let k = start; k < stop; k += bucket) {
      let lo = k, hi = k;
      const end = Math.min(k+bucket,stop);
      for (let n = k+1; n < end; n++) {
        if (values[n] < values[lo]) lo = n;
        if (values[n] > values[hi]) hi = n;
      }
      add(k); add(Math.min(lo,hi)); add(Math.max(lo,hi)); add(end-1);
    }
    a.ctx.setLineDash(dashed ? [3,3] : []); a.ctx.lineWidth = dashed ? 1 : 1.3;
    a.ctx.strokeStyle = color; a.ctx.stroke(); a.ctx.setLineDash([]);
  }

  function draw(sweep, result, baseline, zoom, cursor, progress = 1) {
    const span = zoom ? [-10,100] : [-100,1100];
    const ticks = zoom ? [0,20,40,60,80,100] : [0,200,400,600,800,1000];
    const sample = t => Math.round(t*sweep.rate/1000+sweep.on);
    const start = Math.max(0,sample(span[0]));
    const end = Math.min(sweep.voltage.length,sample(span[1])+1);
    let lowest = -100, highest = 50;
    for (const series of [sweep.voltage, result.trace, baseline?.trace].filter(Boolean)) {
      for (let k = start; k < end; k++) {
        lowest = Math.min(lowest,series[k]);
        highest = Math.max(highest,series[k]);
      }
    }
    const yStep = highest-lowest > 200 ? 50 : 25;
    const bottom = Math.floor(lowest/yStep)*yStep, top = Math.ceil(highest/yStep)*yStep;
    const labels = [];
    for (let tick = bottom; tick <= top; tick += yStep) labels.push(tick);
    const a = axes(document.querySelector("#voltage"),span,bottom-5,top+5,labels,ticks,false);
    if (baseline) line(a,baseline.trace,start,end,sweep,"#c9b9ff",true);
    const revealed = start + Math.ceil(progress * (end - start));
    line(a,result.trace,start,revealed,sweep,"#ffb070");
    line(a,sweep.voltage,start,end,sweep,"#9df2c9");
    if (cursor !== null) {
      a.ctx.beginPath(); a.ctx.moveTo(a.x(cursor),a.top); a.ctx.lineTo(a.x(cursor),a.bottom);
      a.ctx.strokeStyle = "#dce9df"; a.ctx.lineWidth = .8; a.ctx.stroke();
    }
    a.ctx.restore();
    const lo = Math.min(0,sweep.amplitude), hi = Math.max(0,sweep.amplitude);
    const pad = (hi-lo)*.2;
    const b = axes(document.querySelector("#stimulus"),span,lo-pad,hi+pad,[lo,hi],ticks,true);
    b.ctx.beginPath();
    let last = sweep.current[0][1];
    b.ctx.moveTo(b.x(-100),b.y(last));
    for (const [k,v] of sweep.current.slice(1)) {
      const t = (k-sweep.on)*1000/sweep.rate;
      b.ctx.lineTo(b.x(t),b.y(last)); b.ctx.lineTo(b.x(t),b.y(v)); last=v;
    }
    b.ctx.lineTo(b.x(1100),b.y(last)); b.ctx.strokeStyle="#c1d9a6"; b.ctx.lineWidth=1.6;
    b.ctx.stroke(); b.ctx.restore();
  }
  function timeAtPointer(event, zoom) {
    const canvas = event.currentTarget, bounds = canvas.getBoundingClientRect();
    const u = (event.clientX - bounds.left - margins.left)/(bounds.width-margins.left-margins.right);
    if (u < 0 || u > 1) return null;
    return zoom ? -10+110*u : -100+1200*u;
  }
  return { logo, anatomy, draw, timeAtPointer };
})();
