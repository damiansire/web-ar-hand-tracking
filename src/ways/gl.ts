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

type Patience = { readonly COMPLETION_STATUS_KHR: number } | null;

function compileProgram(
  gl: WebGL2RenderingContext,
  vertSource: string,
  fragSource: string,
): { readonly program: WebGLProgram; readonly patience: Patience } {
  const patience = gl.getExtension('KHR_parallel_shader_compile') as Patience;
  const program = gl.createProgram();
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vertSource],
    [gl.FRAGMENT_SHADER, fragSource],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error('The graphics stopped');
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return { program, patience };
}

function isProgramReady(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  patience: Patience,
): boolean {
  if (gl.isContextLost()) throw new Error('The graphics stopped');
  if (patience) {
    const { COMPLETION_STATUS_KHR } = patience;
    if (!gl.getProgramParameter(program, COMPLETION_STATUS_KHR)) return false;
  }
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return true;
  const reasons = (gl.getAttachedShaders(program) ?? []).map((one) => gl.getShaderInfoLog(one));
  throw new Error(`A program does not work: ${reasons.join(' ')}`);
}

function applyUniforms(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  width: number,
  height: number,
  { whole = {}, few = {}, ones = {}, fours = {} }: Values,
): void {
  const place = (name: string) => gl.getUniformLocation(program, name);
  gl.useProgram(program);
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
}

/** A program that decides the colour of each pixel of the canvas. */
export class Paint {
  readonly #gl: WebGL2RenderingContext;
  readonly #program: WebGLProgram;
  /** With it, the browser can say that a program is not ready without stopping the page until it is. */
  readonly #patience: Patience;

  constructor(gl: WebGL2RenderingContext, source: string) {
    this.#gl = gl;
    const compiled = compileProgram(gl, EVERYWHERE, source);
    this.#program = compiled.program;
    this.#patience = compiled.patience;
  }

  /** Whether it can be used. Fails when it never will. */
  isReady(): boolean {
    return isProgramReady(this.#gl, this.#program, this.#patience);
  }

  /** Paints all of what is being painted on, which is this large. */
  paint(width: number, height: number, values: Values): void {
    const gl = this.#gl;
    applyUniforms(gl, this.#program, width, height, values);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** A WebGL2 point-sprite particle program with premultiplied alpha blending. */
export class Particles {
  readonly #gl: WebGL2RenderingContext;
  readonly #program: WebGLProgram;
  readonly #patience: Patience;
  #vao: WebGLVertexArrayObject | null = null;
  #vbo: WebGLBuffer | null = null;

  constructor(gl: WebGL2RenderingContext, vertSource: string, fragSource: string) {
    this.#gl = gl;
    const compiled = compileProgram(gl, vertSource, fragSource);
    this.#program = compiled.program;
    this.#patience = compiled.patience;
  }

  /** Whether it can be used. Fails when it never will. */
  isReady(): boolean {
    return isProgramReady(this.#gl, this.#program, this.#patience);
  }

  /** Uploads interleaved float attributes matching explicit `layout(location = i)` inputs in the vertex shader. */
  upload(data: Float32Array, attributes: readonly number[]): void {
    const gl = this.#gl;
    if (!this.#vao) this.#vao = gl.createVertexArray();
    if (!this.#vbo) this.#vbo = gl.createBuffer();
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const stride = attributes.reduce((sum, size) => sum + size, 0) * Float32Array.BYTES_PER_ELEMENT;
    let offset = 0;
    for (let i = 0; i < attributes.length; i++) {
      const size = attributes[i] ?? 0;
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
      offset += size * Float32Array.BYTES_PER_ELEMENT;
    }
    gl.bindVertexArray(null);
  }

  /** Draws `count` point sprites over the current framebuffer using premultiplied alpha blending. */
  paint(width: number, height: number, count: number, values: Values): void {
    if (count <= 0 || !this.#vao) return;
    const gl = this.#gl;
    applyUniforms(gl, this.#program, width, height, values);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.#vao);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }
}
