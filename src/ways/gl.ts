/** One triangle that covers the whole canvas: everything is decided for each pixel. */
const EVERYWHERE = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4.0 - 1.0, 0, 1);
}`;

/** What a program needs to know, by its name there: whole numbers, one to four numbers, or a list. */
export interface Values {
  readonly whole?: Readonly<Record<string, number>>;
  readonly few?: Readonly<Record<string, number | readonly number[]>>;
  /** Lists of one number for each thing, and of four. */
  readonly ones?: Readonly<Record<string, readonly number[]>>;
  readonly fours?: Readonly<Record<string, readonly number[]>>;
}

/** A program that decides the colour of each pixel of the canvas. */
export class Paint {
  readonly #gl: WebGL2RenderingContext;
  readonly #program: WebGLProgram;
  /** With it, the browser can say that a program is not ready without stopping the page until it is. */
  readonly #patience: { readonly COMPLETION_STATUS_KHR: number } | null;

  constructor(gl: WebGL2RenderingContext, source: string) {
    this.#gl = gl;
    this.#patience = gl.getExtension('KHR_parallel_shader_compile');
    this.#program = gl.createProgram();
    for (const [kind, text] of [
      [gl.VERTEX_SHADER, EVERYWHERE],
      [gl.FRAGMENT_SHADER, source],
    ] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('The graphics stopped');
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(this.#program, shader);
    }
    gl.linkProgram(this.#program);
  }

  /** Whether it can be used. Fails when it never will. */
  isReady(): boolean {
    const gl = this.#gl;
    const program = this.#program;
    if (gl.isContextLost()) throw new Error('The graphics stopped');
    if (this.#patience) {
      const { COMPLETION_STATUS_KHR } = this.#patience;
      if (!gl.getProgramParameter(program, COMPLETION_STATUS_KHR)) return false;
    }
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return true;
    const reasons = (gl.getAttachedShaders(program) ?? []).map((one) => gl.getShaderInfoLog(one));
    throw new Error(`A program does not work: ${reasons.join(' ')}`);
  }

  /** Paints all of what is being painted on, which is this large. */
  paint(width: number, height: number, { whole = {}, few = {}, ones = {}, fours = {} }: Values) {
    const gl = this.#gl;
    const place = (name: string) => gl.getUniformLocation(this.#program, name);
    gl.useProgram(this.#program);
    gl.viewport(0, 0, width, height);
    gl.uniform2f(place('size'), width, height);
    for (const [name, value] of Object.entries(whole)) gl.uniform1i(place(name), value);
    for (const [name, value] of Object.entries(few)) {
      const [x = 0, y = 0, z = 0, w = 0] = typeof value === 'number' ? [value] : value;
      const count = typeof value === 'number' ? 1 : value.length;
      if (count === 1) gl.uniform1f(place(name), x);
      else if (count === 2) gl.uniform2f(place(name), x, y);
      else if (count === 3) gl.uniform3f(place(name), x, y, z);
      else gl.uniform4f(place(name), x, y, z, w);
    }
    for (const [name, value] of Object.entries(ones)) gl.uniform1fv(place(name), value);
    for (const [name, value] of Object.entries(fours)) gl.uniform4fv(place(name), value);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
