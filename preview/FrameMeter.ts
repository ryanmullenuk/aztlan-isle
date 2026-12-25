import type { WebGLRenderer } from 'three';

export interface FrameReport {
  scene: string; preset: string; viewport: string; samples: number; seconds: number;
  fps: number; medianMs: number; p95Ms: number; worstMs: number;
  drawCalls: number; triangles: number; geometries: number; textures: number;
  p99Ms: number; over50ms: number; gpuMs: number | null; gpuSamples: number;
  heapMB: number | null; userAgent: string;
}
export class FrameMeter {
  private samples: number[] = [];
  private frames = 0;
  private gpuTotal = 0;
  private gpuCount = 0;
  private start = 0;
  private last = 0;
  private calls = 0;
  private triangles = 0;
  private duration = 10;
  private warmup = 1;
  private label = '';
  private preset = '';
  report: FrameReport | null = null;
  running = false;
  startRun(scene: string, preset: string, seconds = 10): void {
    this.gpuTotal = this.gpuCount = 0;
    this.samples.length = 0; this.frames = this.calls = this.triangles = 0;
    this.start = this.last = 0; this.duration = seconds; this.label = scene; this.preset = preset;
    this.report = null; this.running = true;
  }
  tick(now: number, renderer: WebGLRenderer, gpuMs: number | null = null): void {
    if (!this.running) return;
    if (document.hidden) { this.running = false; return; }
    if (!this.start) this.start = this.last = now;
    const ms = now - this.last; this.last = now;
    if ((now - this.start) / 1000 < this.warmup || ms <= 0) return;
    if (gpuMs !== null && Number.isFinite(gpuMs)) { this.gpuTotal += gpuMs; this.gpuCount++; }
    this.samples.push(ms); this.frames++;
    this.calls += renderer.info.render.calls; this.triangles += renderer.info.render.triangles;
    if ((now - this.start) / 1000 < this.duration + this.warmup) return;
    const sorted = [...this.samples].sort((a,b) => a-b), total = this.samples.reduce((a,b) => a+b,0);
    const memory = (performance as Performance & { memory?: { usedJSHeapSize:number } }).memory;
    this.report = { scene:this.label,preset:this.preset,viewport:`${innerWidth} × ${innerHeight} at DPR ${renderer.getPixelRatio().toFixed(2)}`,
      p99Ms:sorted[Math.floor(sorted.length * .99)],over50ms:sorted.filter(ms=>ms>50).length,
      gpuMs:this.gpuCount ? this.gpuTotal / this.gpuCount : null,gpuSamples:this.gpuCount,
      samples:this.frames, seconds:total/1000,fps:1000*this.frames/total,
      medianMs:sorted[Math.floor(sorted.length*.5)],p95Ms:sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))],worstMs:sorted.at(-1)!,
      drawCalls:Math.round(this.calls/this.frames),triangles:Math.round(this.triangles/this.frames),
      geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
      heapMB:memory?memory.usedJSHeapSize/1048576:null,userAgent:navigator.userAgent };
    this.running = false;
  }
  text(): string {
    if (this.running) return 'Measuring for 10 seconds…';
    const r=this.report;
    return r?`${r.fps.toFixed(1)} fps · p95 ${r.p95Ms.toFixed(1)} ms · ${r.over50ms} frames over 50 ms · GPU ${r.gpuMs === null ? "unavailable" : r.gpuMs.toFixed(1)+" ms"} · ${r.drawCalls} draws · ${r.triangles.toLocaleString()} triangles`:'Ready to measure';
  }
  download(): void {
    if (!this.report) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(this.report,null,2)],{type:'application/json'}));
    const a=document.createElement('a'); a.href=url;a.download='aztlan-performance.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}
