// Pictos de sport dans le style des icônes de l'app (trait 2 px, bouts arrondis, 24×24)
import type { CSSProperties, ReactNode } from 'react';
import { Bike, Dumbbell, MountainSnow, Volleyball, Activity, BicepsFlexed } from 'lucide-react';

interface IconProps { size?: number; color?: string; style?: CSSProperties; strokeWidth?: number }

function Svg({ size = 24, color = 'currentColor', style, strokeWidth = 2, children }: IconProps & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden="true">
      {children}
    </svg>
  );
}

/** Homme qui fait une traction */
export const PullUpIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 3h18" />
    <circle cx="12" cy="7" r="2" />
    <path d="M7 3l2.5 7h5L17 3" />
    <path d="M12 10v5" />
    <path d="M12 15l-2 6" />
    <path d="M12 15l2 6" />
  </Svg>
);

/** Coureur */
export const RunnerIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="15" cy="4" r="2" />
    <path d="M13.5 7.5L11 13" />
    <path d="M13 8.5l3.5 2.5 2.5-1" />
    <path d="M13 8.5L9 9l-2 2.5" />
    <path d="M11 13l3.5 3-1 5" />
    <path d="M11 13l-2.5 4H5" />
  </Svg>
);

/** Nageur */
export const SwimIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="17" cy="7" r="2" />
    <path d="M3 12l5-3 3 2 3-2" />
    <path d="M2 17c1.5 0 2.5-1.5 4-1.5S8.5 17 10 17s2.5-1.5 4-1.5 2.5 1.5 4 1.5 2.5-1.5 4-1.5" />
    <path d="M2 21c1.5 0 2.5-1.5 4-1.5S8.5 21 10 21s2.5-1.5 4-1.5 2.5 1.5 4 1.5 2.5-1.5 4-1.5" />
  </Svg>
);

/** Posture de yoga (arbre) */
export const YogaIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="4" r="2" />
    <path d="M12 7v7" />
    <path d="M6 7.5l6 2.5 6-2.5" />
    <path d="M12 14l-2 7" />
    <path d="M12 14l4 1.5-3.5 2" />
  </Svg>
);

/** Escalade */
export const ClimbIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 2v20" />
    <circle cx="11" cy="6" r="2" />
    <path d="M12.5 9L14 15" />
    <path d="M12.5 9.5L17 5" />
    <path d="M12.5 9.5L8 11" />
    <path d="M14 15l3 2" />
    <path d="M14 15l-3 5" />
  </Svg>
);

export type SportType = 'street' | 'gym' | 'run' | 'bike' | 'swim' | 'yoga' | 'hike' | 'climb' | 'team' | 'other';

export const SPORT_TYPES: { id: SportType; label: string; title: string; Icon: (p: IconProps) => ReactNode }[] = [
  { id: 'street', label: 'Street workout', title: 'Street workout', Icon: PullUpIcon },
  { id: 'gym', label: 'Salle', title: 'Séance à la salle', Icon: (p) => <Dumbbell size={p.size} color={p.color} style={p.style} /> },
  { id: 'run', label: 'Course', title: 'Course à pied', Icon: RunnerIcon },
  { id: 'bike', label: 'Vélo', title: 'Vélo', Icon: (p) => <Bike size={p.size} color={p.color} style={p.style} /> },
  { id: 'swim', label: 'Natation', title: 'Natation', Icon: SwimIcon },
  { id: 'yoga', label: 'Yoga', title: 'Yoga', Icon: YogaIcon },
  { id: 'hike', label: 'Rando', title: 'Randonnée', Icon: (p) => <MountainSnow size={p.size} color={p.color} style={p.style} /> },
  { id: 'climb', label: 'Escalade', title: 'Escalade', Icon: ClimbIcon },
  { id: 'team', label: "Sport co", title: "Sport collectif", Icon: (p) => <Volleyball size={p.size} color={p.color} style={p.style} /> },
  { id: 'other', label: 'Autre', title: 'Séance de sport', Icon: (p) => <Activity size={p.size} color={p.color} style={p.style} /> },
];

export const sportMeta = (t: SportType | undefined) => SPORT_TYPES.find(s => s.id === t) ?? SPORT_TYPES[0];

export const MuscleIcon = BicepsFlexed;
