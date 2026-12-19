import {
  Briefcase, Cigarette, CircleDollarSign, Gift, HandCoins, HeartPulse, House, Layers, Martini, PawPrint, Plane, Receipt, Repeat,
  RotateCcw, ShoppingBag, ShoppingCart, Tag, Ticket, TrainFront, Users, UtensilsCrossed, Wallet, type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Briefcase, Cigarette, CircleDollarSign, Gift, HandCoins, HeartPulse, House, Layers, Martini, PawPrint, Plane, Receipt, Repeat,
  RotateCcw, ShoppingBag, ShoppingCart, Tag, Ticket, TrainFront, Users, UtensilsCrossed, Wallet,
};
export const iconFor = (name?: string) => (name && CATEGORY_ICONS[name]) || Wallet;

/** Couleurs proposées pour une catégorie */
export const CATEGORY_COLORS = ['#BF5AF2', '#FF375F', '#FF453A', '#FF9F0A', '#FFD60A', '#30D158', '#66D4CF', '#64D2FF', '#0A84FF', '#5E5CE6', '#FF6482', '#AC8E68', '#8E8E93'];
