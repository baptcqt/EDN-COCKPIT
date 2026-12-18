// Champ « Ce que l'IA doit savoir sur toi » : niveau, objectifs, matériel,
// horaires… Ajouté aux demandes envoyées à l'IA pour des propositions sur mesure.
import { useAppStore } from '@/store/useAppStore';

export const AI_PROFILE_PLACEHOLDER =
  "Ex. : débutant en street workout, 1 traction max, 10 pompes. Barre de traction au parc. " +
  "Dispo en semaine après 18h et le week-end le matin. Objectif : 5 tractions en 2 mois. TDAH : séances courtes.";

export function AIProfileField({ autoFocus = false }: { autoFocus?: boolean }) {
  const aiProfile = useAppStore(state => state.settings.aiProfile);
  const updateSettings = useAppStore(state => state.updateSettings);

  return (
    <>
      <textarea
        value={aiProfile}
        onChange={e => void updateSettings({ aiProfile: e.target.value.slice(0, 1500) })}
        placeholder={AI_PROFILE_PLACEHOLDER}
        rows={5}
        autoFocus={autoFocus}
        className="w-full rounded-xl px-3 py-2.5 text-sm leading-relaxed outline-none resize-none"
        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
        aria-label="Ce que l'IA doit savoir sur toi"
      />
      <p className="text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
        Niveau, objectifs, matériel, horaires, contraintes : l'IA s'en sert pour personnaliser tes
        plannings et les étapes de tes tâches. Ce texte est envoyé au fournisseur d'IA avec tes demandes.
      </p>
    </>
  );
}
