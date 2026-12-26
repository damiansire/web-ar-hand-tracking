/**
 * Renderer de las figuras 3D (modo "Figuras"): el pool de `InstancedMesh` de
 * figuras + sombras + el pool chico de bordes (`LineSegments`), su hot-loop de
 * colocación/oclusión y el oclusor de la mano. Vive separado de `ARScene` para que
 * ésta quede como orquestador delgado (governor, experiencias, bloom) y este
 * subsistema —el más pesado y el cuello de testeo— sea un colaborador con un
 * contrato claro: `frame(params)` por cuadro y los setters de material.
 *
 * Mantiene el invariante near-zero-alloc del repo: reusa `Matrix4`/`Quaternion`/
 * `Euler`/`Vector3` y structs `target`/`corner` preasignados; no aloca por frame
 * ni por figura.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  EdgesGeometry,
  Euler,
  InstancedMesh,
  LineBasicNodeMaterial,
  LineSegments,
  Matrix4,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three/webgpu";
import {
  cameraPosition,
  color,
  dot,
  normalWorld,
  oneMinus,
  positionWorld,
  pow,
  uniform,
} from "three/tsl";
import type { FigureKind } from "../domain/figures";
import { DEFAULT_CONTROLS, hexToNumber } from "../domain/controls";
import {
  anchorOf,
  backFacing,
  handPerspectiveScale,
  landmarkToScreenInto,
} from "../domain/hand-tracking";
import type { MutScreenPoint, NormalizedLandmark } from "../domain/hand-tracking";
import { HandSide, type Handedness } from "../domain/hand-side";
import {
  applyFacingHysteresis,
  cornerTarget,
  isHeld,
  resolvePlacement,
} from "../domain/placement";
import { convexHull, fanTriangulate, type Pt } from "../domain/occluder";
import { Vec3Smoother } from "../domain/smoothing";

const BASE = 120; // tamaño base de la figura en píxeles
const MAX_FIGURES = 16; // tope de figuras simultáneas (InstancedMesh: 1 draw call)
const PREVIEW_SCALE = 0.55; // tamaño de la figura cuando está en la esquina (preview)
const HAND_GRACE_MS = 500; // tolerancia ante pérdidas breves de la mano (sin parpadear)
const FACING_DEADZONE = 0.18; // zona muerta de la señal palma/dorso (anti-parpadeo)
const HARD_HAND_CAP = 2; // MediaPipe detecta hasta 2 manos; el resto del pool queda inactivo

function geometryFor(kind: FigureKind): BufferGeometry | null {
  switch (kind) {
    case "square":
      return new PlaneGeometry(BASE * 1.4, BASE * 1.4);
    case "cube":
      return new BoxGeometry(BASE, BASE, BASE);
    case "cylinder":
      return new CylinderGeometry(BASE / 2, BASE / 2, BASE, 48);
    case "cone":
      return new ConeGeometry(BASE / 2, BASE, 48);
    case "torus":
      return new TorusGeometry(BASE / 2, BASE / 6, 24, 48);
    case "sphere":
      return new SphereGeometry(BASE / 1.6, 48, 32);
    case "none":
      return null;
  }
}

/** Estado por figura del pool (suavizado, gracia, visibilidad). */
interface FigureSlot {
  smoother: Vec3Smoother; // suavizado predictivo (One-Euro) por figura
  x: number;
  y: number;
  s: number;
  primed: boolean; // ya tiene una posición real (para no interpolar desde 0,0)
  hx: number; // última posición/escala conocida de la mano (gracia)
  hy: number;
  hs: number;
  lastSeen: number;
  everSeen: boolean;
  visible: boolean;
}

/** Parámetros del cuadro (estado de la escena + controles relevantes a las figuras). */
export interface FigureFrameParams {
  hands: NormalizedLandmark[][];
  handedness: readonly Handedness[]; // one per hand, in the same order
  figure: FigureKind;
  mirrored: boolean;
  sizeScale: number;
  spin: number; // ángulo acumulado (rad)
  dt: number;
  time: number; // timestamp del rAF (ms), para gracia/lastSeen
  multiHand: boolean;
  edgesEnabled: boolean;
  shadowEnabled: boolean;
  occlusionEnabled: boolean;
}

export class FigureRenderer {
  // Uniform de color compartido por el node-material (color base de la figura).
  // Los valores iniciales salen de `DEFAULT_CONTROLS` (dominio), no de números
  // repetidos acá: el panel de la UI arranca de la misma fuente, así que lo que se
  // ve y lo que se toca no pueden divergir.
  private colorUniform = uniform(new Color(hexToNumber(DEFAULT_CONTROLS.color)));
  private material: MeshStandardNodeMaterial;
  private edgeMaterial = new LineBasicNodeMaterial({
    color: hexToNumber(DEFAULT_CONTROLS.edgeColor),
  });
  private shadowMaterial = new MeshBasicNodeMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });

  private geo: BufferGeometry; // geometría actual, compartida por todas las instancias
  private edgeGeo: EdgesGeometry;
  private shadowGeo = new CircleGeometry(BASE * 0.55, 40);

  // InstancedMesh: una figura y una sombra por instancia, en un solo draw call.
  private figures: InstancedMesh;
  private shadows: InstancedMesh;
  // Bordes: pool chico de LineSegments (líneas no se instancian trivialmente).
  private edges: LineSegments[] = [];
  private slots: FigureSlot[] = [];

  // Oclusor: silueta de la mano que sólo escribe profundidad (sin color), para
  // esconder la figura "por detrás" cuando el dorso de la mano da a la cámara.
  private occluderMesh: InstancedMesh; // 1 instancia; usado como malla dinámica simple
  private occluderPos = new Float32Array(21 * 3);
  private occluderIdx = new Uint16Array((21 - 2) * 3);
  private occluderGeo = new BufferGeometry();

  private figure: FigureKind = "cube";
  private facingBack = false; // estado con histéresis (palma/dorso) de la mano 0
  private side = new HandSide(); // left or right, also of hand 0

  // Scratch reusable del hot loop (alloc-free).
  private mat = new Matrix4();
  private quat = new Quaternion();
  private euler = new Euler();
  private posVec = new Vector3();
  private sclVec = new Vector3();
  private hidden = new Matrix4().makeScale(0, 0, 0); // instancia "apagada"
  private target = { show: false, x: 0, y: 0, s: 0 }; // struct objetivo reusado
  private corner = { x: 0, y: 0, s: 0 }; // struct esquina reusado
  private occluderScratch: Pt[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
  private screenScratch: MutScreenPoint = { x: 0, y: 0, z: 0 }; // reuso alloc-free

  /** `spin` del frame en curso (lo usa `composeMatrix`, evita pasarlo en cadena). */
  private spin = 0;

  constructor(scene: Scene) {
    this.material = this.buildFigureMaterial();

    this.geo = geometryFor("cube") ?? new BoxGeometry(BASE, BASE, BASE);
    this.edgeGeo = new EdgesGeometry(this.geo);

    // InstancedMesh de figuras y sombras (un draw call cada uno para N figuras).
    this.figures = new InstancedMesh(this.geo, this.material, MAX_FIGURES);
    this.figures.instanceMatrix.setUsage(DynamicDrawUsage);
    this.figures.frustumCulled = false;
    this.shadows = new InstancedMesh(this.shadowGeo, this.shadowMaterial, MAX_FIGURES);
    this.shadows.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = -1; // sombras detrás de las figuras
    scene.add(this.shadows, this.figures);

    for (let i = 0; i < MAX_FIGURES; i++) {
      const edges = new LineSegments(this.edgeGeo, this.edgeMaterial);
      edges.visible = false;
      edges.frustumCulled = false;
      scene.add(edges);
      this.edges.push(edges);
      this.slots.push({
        // Tracking tenso: menos lag en reposo (minCutoff/beta más altos) y más
        // predicción hacia adelante para cancelar la latencia de inferencia (~1
        // intervalo a 30 fps), así la figura "engancha" la mano sin arrastre visible.
        smoother: new Vec3Smoother({ minCutoff: 1.6, beta: 0.05, predictSeconds: 0.075 }),
        x: 0,
        y: 0,
        s: 1,
        primed: false,
        hx: 0,
        hy: 0,
        hs: 1,
        lastSeen: -Infinity,
        everSeen: false,
        visible: false,
      });
      // Arrancan apagadas (escala 0) hasta que el frame las posicione.
      this.figures.setMatrixAt(i, this.hidden);
      this.shadows.setMatrixAt(i, this.hidden);
    }
    this.figures.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;

    // Oclusor: malla dinámica (solo profundidad). Se dibuja primero y "tapa" la
    // figura que quede detrás, dejando ver el video (la mano) por encima.
    const posAttr = new BufferAttribute(this.occluderPos, 3);
    posAttr.setUsage(DynamicDrawUsage);
    this.occluderGeo.setAttribute("position", posAttr);
    this.occluderGeo.setIndex(new BufferAttribute(this.occluderIdx, 1));
    // DoubleSide: la silueta puede quedar con winding invertido (pantalla Y
    // hacia abajo); sin esto se descartaría por backface culling y no ocluiría.
    const occluderMat = new MeshBasicNodeMaterial({
      colorWrite: false,
      side: DoubleSide,
    });
    this.occluderMesh = new InstancedMesh(this.occluderGeo, occluderMat, 1);
    this.occluderMesh.setMatrixAt(0, new Matrix4());
    this.occluderMesh.instanceMatrix.needsUpdate = true;
    this.occluderMesh.frustumCulled = false;
    this.occluderMesh.renderOrder = -2; // antes que sombras y figuras
    this.occluderMesh.visible = false;
    scene.add(this.occluderMesh);
  }

  /**
   * Material de nodos (TSL) de la figura: color base por uniform + un rim-light
   * de fresnel sutil en el emissive (más brillo en los bordes mirando a cámara).
   * Funciona idéntico en backend WebGPU y WebGL2.
   */
  private buildFigureMaterial(): MeshStandardNodeMaterial {
    const mat = new MeshStandardNodeMaterial({
      metalness: DEFAULT_CONTROLS.metalness,
      roughness: DEFAULT_CONTROLS.roughness,
    });
    mat.colorNode = this.colorUniform;
    // Fresnel: 1 en silueta, 0 de frente. Realza el contorno sin texturas.
    const viewDir = cameraPosition.sub(positionWorld).normalize();
    const fresnel = pow(oneMinus(dot(normalWorld, viewDir).clamp(0, 1)), 3.0);
    mat.emissiveNode = color(this.colorUniform).mul(fresnel).mul(0.6);
    return mat;
  }

  setFigure(kind: FigureKind): void {
    if (kind === this.figure) return;
    this.figure = kind;
    const geo = geometryFor(kind);
    // Para "none" no tocamos la geometría (las figuras se ocultan en el frame).
    if (!geo) return;
    const oldGeo = this.geo;
    const oldEdgeGeo = this.edgeGeo;
    this.geo = geo;
    this.edgeGeo = new EdgesGeometry(geo);
    this.figures.geometry = this.geo;
    for (const e of this.edges) e.geometry = this.edgeGeo;
    oldGeo.dispose();
    oldEdgeGeo.dispose();
  }

  /** Color de la figura (acepta cualquier color CSS, ej. "#f45e61"). */
  setColor(value: string): void {
    this.material.color.set(value);
    this.colorUniform.value.set(value);
  }

  /**
   * Muestra/oculta el relleno de las caras. Al ocultar sólo el material (no el
   * mesh), las aristas —que tienen su propio material— siguen visibles, así se
   * puede tener una figura "hueca" con sólo el contorno.
   */
  setFaces(enabled: boolean): void {
    this.material.visible = enabled;
  }

  /** Opacidad de la figura (0 = transparente, 1 = sólida). */
  setOpacity(opacity: number): void {
    this.material.transparent = opacity < 1;
    this.material.opacity = opacity;
  }

  /** Modo malla: dibuja sólo las aristas de los triángulos, sin caras. */
  setWireframe(enabled: boolean): void {
    this.material.wireframe = enabled;
  }

  /** Metalización del material (0 = mate, 1 = metálico). */
  setMetalness(value: number): void {
    this.material.metalness = value;
  }

  /** Rugosidad del material (0 = espejado, 1 = difuso). */
  setRoughness(value: number): void {
    this.material.roughness = value;
  }

  /** Muestra/oculta las aristas (bordes) de la figura. */
  setEdges(enabled: boolean): void {
    // La visibilidad real por instancia se resuelve en el frame (según slot).
    if (!enabled) for (const e of this.edges) e.visible = false;
  }

  /** Color de las aristas. */
  setEdgeColor(value: string): void {
    this.edgeMaterial.color.set(value);
  }

  /** Oculta todo el pipeline de figuras (al entrar en modo experiencia creativa). */
  hide(): void {
    if (this.figures.visible) {
      this.figures.visible = false;
      for (const e of this.edges) e.visible = false;
    }
    this.shadows.visible = false;
    this.occluderMesh.visible = false;
    // Nobody follows the hand meanwhile: on the way back it can be the other one.
    this.side.forget();
  }

  /** Compone la matriz de instancia (translate * rotate(spin) * scale) en `this.mat`. */
  private composeMatrix(x: number, y: number, s: number, rotate: boolean): Matrix4 {
    this.posVec.set(x, y, 0);
    if (rotate) {
      this.euler.set(this.spin * 0.9, this.spin * 1.1, this.spin * 0.5);
      this.quat.setFromEuler(this.euler);
    } else {
      this.quat.identity();
    }
    this.sclVec.set(s, s, s);
    return this.mat.compose(this.posVec, this.quat, this.sclVec);
  }

  /**
   * Actualiza el oclusor con la silueta (envolvente convexa) de la mano, en una
   * profundidad por delante de la figura, para que ésta quede tapada.
   */
  private updateOccluder(
    hand: NormalizedLandmark[],
    w: number,
    h: number,
    mirrored: boolean,
  ): void {
    const sp = this.occluderScratch;
    let m = 0;
    for (const lm of hand) {
      if (m >= sp.length) break;
      const p = landmarkToScreenInto(this.screenScratch, lm, w, h, mirrored);
      sp[m].x = p.x;
      sp[m].y = p.y;
      m++;
    }
    // convexHull aloca su resultado (≤21 puntos, 1 vez por frame sólo cuando hay
    // oclusión activa); es un costo aceptado fuera del hot path de las figuras.
    const hull = convexHull(sp.slice(0, m));
    const n = hull.length;
    if (n < 3) {
      this.occluderMesh.visible = false;
      return;
    }
    for (let i = 0; i < n; i++) {
      this.occluderPos[i * 3] = hull[i].x;
      this.occluderPos[i * 3 + 1] = hull[i].y;
      this.occluderPos[i * 3 + 2] = 10; // por delante de la figura (z=0)
    }
    const t = fanTriangulate(n, this.occluderIdx);
    (this.occluderGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;
    const idx = this.occluderGeo.getIndex();
    if (idx) idx.needsUpdate = true;
    this.occluderGeo.setDrawRange(0, t);
    this.occluderMesh.visible = true;
  }

  /** Avanza un cuadro del modo "Figuras": colocación, suavizado, sombra, oclusión. */
  frame(p: FigureFrameParams, w: number, h: number): void {
    this.spin = p.spin;
    if (!this.figures.visible) this.figures.visible = true;

    const maxFigures = p.multiHand ? HARD_HAND_CAP : 1;
    let figuresDirty = false;
    let shadowsDirty = false;

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const allow = p.figure !== "none" && i < maxFigures;
      const hand = allow ? p.hands[i] : undefined;
      const anchor = anchorOf(hand);

      // Sin figura elegida o instancia no usada: apagar (escala 0).
      if (!allow) {
        if (slot.visible) {
          this.figures.setMatrixAt(i, this.hidden);
          this.shadows.setMatrixAt(i, this.hidden);
          figuresDirty = true;
          shadowsDirty = true;
          slot.visible = false;
          slot.primed = false;
          slot.smoother.reset();
        }
        if (this.edges[i].visible) this.edges[i].visible = false;
        continue;
      }

      // Si hay mano, actualizamos su última posición/escala conocidas.
      if (anchor) {
        const sp = landmarkToScreenInto(this.screenScratch, anchor, w, h, p.mirrored);
        slot.hx = sp.x;
        slot.hy = sp.y;
        // Perspectiva: tamaño según la mano (cerca = grande, lejos = chica),
        // por el tamaño elegido en el slider.
        slot.hs = handPerspectiveScale(hand, w, h) * p.sizeScale;
        slot.lastSeen = p.time;
        slot.everSeen = true;
      }

      // Objetivo de la figura (lógica pura): sobre la mano, sostenida por la
      // gracia, o preview en la esquina; nunca desaparece de golpe.
      const cornerScale = PREVIEW_SCALE * p.sizeScale;
      const c = cornerTarget(w, BASE, cornerScale);
      this.corner.x = c.x;
      this.corner.y = c.y;
      this.corner.s = cornerScale;
      const t = resolvePlacement({
        onHand:
          anchor !== null || isHeld(slot.everSeen, slot.lastSeen, p.time, HAND_GRACE_MS),
        hand: { x: slot.hx, y: slot.hy, s: slot.hs },
        isPrimary: i === 0,
        corner: this.corner,
      });
      this.target.show = t.show;
      this.target.x = t.x;
      this.target.y = t.y;
      this.target.s = t.s;

      if (!this.target.show) {
        if (slot.visible) {
          this.figures.setMatrixAt(i, this.hidden);
          this.shadows.setMatrixAt(i, this.hidden);
          figuresDirty = true;
          shadowsDirty = true;
          slot.visible = false;
          slot.primed = false;
          slot.smoother.reset();
        }
        if (this.edges[i].visible) this.edges[i].visible = false;
        continue;
      }

      slot.visible = true;

      // Suavizado predictivo (One-Euro): el target se filtra/extrapola in-place.
      // Snap sólo en el primer frame (para no deslizar desde 0,0).
      if (!slot.primed) {
        slot.x = this.target.x;
        slot.y = this.target.y;
        slot.s = this.target.s;
        slot.smoother.reset();
        slot.primed = true;
      } else {
        // Adoptamos el target crudo y dejamos que el filtro One-Euro lo suavice
        // y extrapole in-place sobre el propio slot (alloc-free).
        slot.x = this.target.x;
        slot.y = this.target.y;
        slot.s = this.target.s;
        slot.smoother.filterInto(slot, p.dt);
      }

      // Figura: translate * rotate(spin) * scale.
      this.figures.setMatrixAt(i, this.composeMatrix(slot.x, slot.y, slot.s, true));
      figuresDirty = true;

      // Sombra: elipse plana debajo de la figura, sin rotar (escala Y achatada).
      this.posVec.set(slot.x, slot.y + BASE * 0.55 * slot.s, -2);
      this.quat.identity();
      this.sclVec.set(slot.s, slot.s * 0.4, slot.s);
      this.shadows.setMatrixAt(i, this.mat.compose(this.posVec, this.quat, this.sclVec));
      shadowsDirty = true;

      // Bordes (pool por instancia): sólo cuando están activados.
      const edge = this.edges[i];
      if (p.edgesEnabled) {
        edge.visible = true;
        edge.position.set(slot.x, slot.y, 0);
        edge.scale.setScalar(slot.s);
        this.euler.set(this.spin * 0.9, this.spin * 1.1, this.spin * 0.5);
        edge.quaternion.setFromEuler(this.euler);
      } else if (edge.visible) {
        edge.visible = false;
      }
    }

    // Visibilidad de los InstancedMesh: las sombras se apagan globalmente si el
    // usuario no las quiere (las instancias quedan en escala 0 igualmente).
    this.shadows.visible = p.shadowEnabled;
    if (figuresDirty) this.figures.instanceMatrix.needsUpdate = true;
    if (shadowsDirty) this.shadows.instanceMatrix.needsUpdate = true;

    // Oclusión: si la mano principal está con el dorso hacia la cámara, tapamos
    // la figura con su silueta → queda "por atrás".
    const hand0 = p.figure !== "none" ? p.hands[0] : undefined;
    const hasHand0 = anchorOf(hand0) !== null;
    if (hand0 && hasHand0) {
      // The label of a single result is not enough to know the side: it flips now and
      // then with the hand still, and the figure would jump behind it (see `HandSide`).
      this.side.observe(hand0, p.handedness[0]);
      // Histéresis con zona muerta para no parpadear cuando la mano está casi de
      // canto (señal ~0).
      this.facingBack = applyFacingHysteresis(
        this.facingBack,
        backFacing(hand0, this.side.isLeft),
        FACING_DEADZONE,
      );
    } else {
      this.side.forget();
    }

    if (hand0 && hasHand0 && p.occlusionEnabled && this.facingBack) {
      this.updateOccluder(hand0, w, h, p.mirrored);
    } else {
      this.occluderMesh.visible = false;
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.edgeGeo.dispose();
    this.shadowGeo.dispose();
    this.occluderGeo.dispose();
    this.figures.dispose();
    this.shadows.dispose();
    this.occluderMesh.dispose();
    (this.occluderMesh.material as MeshBasicNodeMaterial).dispose();
    this.material.dispose();
    this.edgeMaterial.dispose();
    this.shadowMaterial.dispose();
  }
}
