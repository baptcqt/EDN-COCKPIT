// Composant partagé d'affichage d'une icône de tâche à partir de son nom
import { TASK_ICONS } from '@/lib/icons';

interface DynamicIconProps {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  className?: string;
}

export function DynamicIcon({
  name,
  size = 20,
  color = 'currentColor',
  strokeWidth = 2,
  className,
}: DynamicIconProps) {
  // Tolère « book-open » ou « mail » (noms en minuscules) en plus de « BookOpen ».
  // Repli : une étoile, un cercle vide se confondait avec la case à cocher.
  const pascal = name.replace(/(^|[-_ ])(\w)/g, (_, __, c: string) => c.toUpperCase());
  const IconComponent = TASK_ICONS[name] ?? TASK_ICONS[pascal] ?? TASK_ICONS.Star ?? TASK_ICONS.Circle;
  return <IconComponent size={size} color={color} strokeWidth={strokeWidth} className={className} />;
}
