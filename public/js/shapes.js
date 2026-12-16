// Formes SVG des types de tâche (forme = type ; la couleur, celle de la source, vient de --c).
const P = {
  circle: '<circle class="sh" cx="16" cy="16" r="14"/>',
  square: '<rect class="sh" x="2.5" y="2.5" width="27" height="27" rx="6"/>',
  diamond: '<polygon class="sh" points="16,1 31,16 16,31 1,16"/>',
  hexagon: '<polygon class="sh" points="16,1.5 29,9 29,23 16,30.5 3,23 3,9"/>',
  triangle: '<polygon class="sh" points="16,2 30.5,28.5 1.5,28.5"/>',
  pill: '<rect class="sh" x="0.5" y="7" width="31" height="18" rx="9"/>',
  star: '<polygon class="sh" points="16,1.5 19.9,11 30,11.6 22.2,18.1 24.8,28 16,22.5 7.2,28 9.8,18.1 2,11.6 12.1,11"/>',
  pentagon: '<polygon class="sh" points="16,1.5 30.5,12 25,29.5 7,29.5 1.5,12"/>'
};
export const shapeSvg = (shape) => `<svg viewBox="0 0 32 32" aria-hidden="true">${P[shape] || P.circle}</svg>`;
