// Lecture d'un fichier SHA256SUMS (fonction pure, testée dans tests/unit/sha256sums.test.mjs).
// Empreinte attendue pour le zip, lue dans un SHA256SUMS (« <sha256>  <nom> » ou « <sha256> *<nom> »).
// Si le navigateur a renommé le zip (« … (1).zip »), la seule entrée .zip du fichier est utilisée.
export function expectedHash(text, zipName) {
  const rows = String(text).split(/\r?\n/).map((l) => l.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/)).filter(Boolean).map((m) => ({ hash: m[1].toLowerCase(), name: m[2].trim() }));
  const zips = rows.filter((x) => /\.zip$/i.test(x.name));
  const hit = rows.find((x) => x.name === zipName) || (zips.length === 1 ? zips[0] : null);
  if (!hit) throw new Error('Le fichier SHA256SUMS ne contient pas d\'empreinte pour ' + zipName);
  return hit.hash;
}
