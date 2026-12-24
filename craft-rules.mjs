import { available } from './craft-item.mjs';
import { describeProbability } from './craft-probability.mjs';
import { validateCraft, validateCraftSelection } from './craft-validation.mjs';
import { executeCraft } from './craft-execution.mjs';

export const RULE_VERSION = 4;
export const CRAFT_OPERATIONS = ['template', 'start', 'resume', 'targets', 'actions', 'auxiliaries', 'outcomes', 'goal', 'preview', 'apply', 'undo', 'redo', 'history', 'compare', 'reveal-offer', 'reveal-reroll', 'reveal-select', 'simulate-start', 'simulate-run', 'simulate-resume', 'simulate-next', 'simulate-targets', 'simulate-commit'];
export { craftActions, omenCatalog, selectedOmens } from './craft-effects.mjs';

export { goalMatches } from './craft-validation.mjs';

// These routes share a validator. Only a complete validated effect can
// produce a new snapshot, including during replay and confirmation.
export function evaluateCraft(item, catalog, act, selection = {}, parent = '', details = true) {
  validateCraftSelection(selection);
  const result = { ...available, actionId: act.id, options: [], warnings: ['游戏内随机，实际结果可能不同'] };
  const events = [];
  const failure = validateCraft(item, catalog, act, selection, parent, result, events, details);
  Object.assign(result, failure);
  const effect = result.effect;
  delete result.effect;
  if (!failure && effect && details) {
    const execution = executeCraft(item, catalog, act, parent, effect);
    if (execution.failure) Object.assign(result, execution.failure);
    else {
      result.after = execution.after;
      result.warnings.push(...execution.warnings);
    }
  }
  if (details) result.probability = describeProbability(act, selection, result, events);
  return result;
}
