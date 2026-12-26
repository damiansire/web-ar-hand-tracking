/**
 * Vistas simples (permiso / cargando / error) como funciones que construyen
 * DOM. No usan innerHTML con datos dinámicos y devuelven los nodos relevantes
 * para que `main.ts` enganche los listeners.
 */
import { describeProgress, type LoadProgress } from "../domain/load-progress";

export interface PermissionScreen {
  root: HTMLElement;
  button: HTMLButtonElement;
}

export function permissionScreen(): PermissionScreen {
  const root = card(
    "Permisos de cámara",
    "Necesitamos acceso a tu cámara para detectar tu mano y dibujar figuras 3D sobre ella. El video nunca sale de tu dispositivo.",
  );
  const button = primaryButton("Activar cámara");
  root.appendChild(button);
  return { root, button };
}

export interface LoadingScreen {
  root: HTMLElement;
  setProgress(progress: LoadProgress): void;
}

export function loadingScreen(): LoadingScreen {
  const root = card(
    "Cargando el modelo de IA…",
    "El detector de manos se descarga la primera vez. Puede tardar, según tu conexión.",
  );
  // Región live "polite": un lector de pantalla anuncia el cambio de estado sin
  // interrumpir, ya que el DOM se reemplaza en silencio (replaceChildren).
  root.setAttribute("aria-live", "polite");
  root.setAttribute("aria-busy", "true");

  const bar = document.createElement("div");
  bar.className = "progress";
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", "Descarga del detector de manos");
  const fill = document.createElement("div");
  bar.appendChild(fill);
  const status = document.createElement("p");
  status.className = "progress-text";
  // The bar already tells a screen reader how far it is; reading every new percentage
  // out loud would not let it say anything else.
  status.setAttribute("aria-live", "off");
  root.append(spinner(), bar, status);

  const setProgress = (progress: LoadProgress): void => {
    const { text, fraction } = describeProgress(progress);
    status.textContent = text;
    // Hidden and not removed: the card keeps its size when the total is not known.
    bar.style.visibility = fraction === null ? "hidden" : "visible";
    if (fraction === null) return;
    fill.style.width = `${fraction * 100}%`;
    bar.setAttribute("aria-valuenow", String(Math.floor(fraction * 100)));
  };
  setProgress({ phase: "connecting" });
  return { root, setProgress };
}

export interface ErrorScreen {
  root: HTMLElement;
  button: HTMLButtonElement;
}

export function errorScreen(message: string, retryLabel = "Reintentar"): ErrorScreen {
  const root = card("Algo salió mal", message);
  // role=alert + aria-live assertive: un lector de pantalla anuncia el error de
  // inmediato (cámara denegada, WebGL fallido, modelo no cargado), que de otro
  // modo cambiaría el DOM en silencio vía replaceChildren.
  root.setAttribute("role", "alert");
  root.setAttribute("aria-live", "assertive");
  const button = primaryButton(retryLabel);
  root.appendChild(button);
  return { root, button };
}

// --- helpers de construcción ---

function card(title: string, description: string): HTMLElement {
  const root = document.createElement("section");
  root.className = "screen";
  const h = document.createElement("h1");
  h.textContent = title;
  const p = document.createElement("p");
  p.textContent = description;
  root.append(h, p);
  return root;
}

function primaryButton(label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.className = "primary";
  button.textContent = label;
  return button;
}

function spinner(): HTMLElement {
  const s = document.createElement("div");
  s.className = "spinner";
  s.setAttribute("role", "status");
  s.setAttribute("aria-label", "Cargando");
  return s;
}
