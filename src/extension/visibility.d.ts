// What Chrome has and the types of the browser do not: whether something is really seen, and not only in its place.

interface IntersectionObserverInit {
  trackVisibility?: boolean;
  delay?: number;
}

interface IntersectionObserverEntry {
  readonly isVisible: boolean;
}
