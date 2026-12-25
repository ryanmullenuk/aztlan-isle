/** Optional preview-only GPU timings. Never wait for a query or use a disjoint sample. */
export class GpuTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: WebGLQuery | null = null;
  private active = false;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  begin(): number | null {
    const { gl, ext } = this;
    if (!ext || gl.isContextLost()) return null;
    let ms: number | null = null;
    if (this.pending) {
      if (!gl.getQueryParameter(this.pending, gl.QUERY_RESULT_AVAILABLE)) return null;
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) ms = gl.getQueryParameter(this.pending, gl.QUERY_RESULT) / 1e6;
      this.reset();
    }
    this.pending = gl.createQuery();
    if (this.pending) {
      gl.beginQuery(ext.TIME_ELAPSED_EXT, this.pending);
      this.active = true;
    }
    return ms;
  }

  end(): void {
    if (this.active && this.ext) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.active = false;
  }

  reset(): void {
    this.end();
    if (this.pending) this.gl.deleteQuery(this.pending);
    this.pending = null;
  }
}
