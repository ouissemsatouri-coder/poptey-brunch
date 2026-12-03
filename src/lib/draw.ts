import { randomInt } from "node:crypto";

export type Outcome = {
  id: string;
  name: string;
  weight: number;
  isLosing: boolean;
  /** null = illimité (résultat perdant) */
  stockRemaining: number | null;
  active: boolean;
};

/** Un résultat peut être tiré s'il est actif, a un poids > 0 et du stock (ou est illimité). */
export function isDrawable(o: Outcome): boolean {
  return o.active && o.weight > 0 && (o.isLosing || (o.stockRemaining ?? 0) > 0);
}

/**
 * Probabilités effectives : les lots épuisés ou inactifs sont exclus et les probabilités
 * sont recalculées à partir des poids restants. S'il ne reste rien à tirer, le résultat
 * perdant reçoit 100 % (résultat de repli toujours valide).
 */
export function effectiveProbabilities(outcomes: Outcome[]): Map<string, number> {
  const drawable = outcomes.filter(isDrawable);
  const total = drawable.reduce((s, o) => s + o.weight, 0);
  const probs = new Map<string, number>();
  for (const o of outcomes) probs.set(o.id, 0);
  if (total === 0) {
    const losing = outcomes.find((o) => o.isLosing);
    if (losing) probs.set(losing.id, 1);
    return probs;
  }
  for (const o of drawable) probs.set(o.id, o.weight / total);
  return probs;
}

/** Tirage pondéré avec le générateur aléatoire cryptographique de Node (crypto.randomInt). */
export function pickOutcome(outcomes: Outcome[], rand: (max: number) => number = (max) => randomInt(max)): Outcome {
  const drawable = outcomes.filter(isDrawable);
  const total = drawable.reduce((s, o) => s + o.weight, 0);
  const losing = outcomes.find((o) => o.isLosing);
  if (total === 0) {
    if (!losing) throw new Error("Aucun résultat perdant configuré pour la campagne");
    return losing;
  }
  let r = rand(total);
  for (const o of drawable) {
    if (r < o.weight) return o;
    r -= o.weight;
  }
  return drawable[drawable.length - 1];
}
