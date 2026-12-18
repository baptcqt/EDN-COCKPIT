// Pastille d'un exercice : image fournie par Hevy si elle existe, sinon l'initiale sur la couleur d'accent.
import { useState, type ReactNode } from 'react';

export function ExerciseThumb({ title, thumb, accent, size = 40, fallback }: {
  title: string; thumb?: string | null; accent: string; size?: number; fallback?: ReactNode;
}) {
  const [broken, setBroken] = useState(false);
  if (thumb && !broken) {
    return (
      <div className="flex flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-white" style={{ width: size, height: size }}>
        <img src={thumb} alt="" loading="lazy" className="h-full w-full object-contain" onError={() => setBroken(true)} />
      </div>
    );
  }
  return (
    <div className="flex flex-shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
      style={{ width: size, height: size, backgroundColor: accent }}>
      {fallback ?? title.charAt(0).toUpperCase()}
    </div>
  );
}
