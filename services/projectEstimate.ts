export type EstimateMaterial = {
  name: string;
  quantity: string;
  unitCost: number;
  total: number;
};

export type EstimateQuestion = { question: string; options: string[] };

export type ProjectEstimate = {
  materials: EstimateMaterial[];
  materialsTotal: number;
  toolsNeeded: number;
  laborHours: number;
  laborNotes: string;
  recommendedService: string;
  estimateType: 'standardized' | 'refined';
  clarifyingQuestions: EstimateQuestion[];
};

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function parseProjectEstimate(value: unknown): ProjectEstimate | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
  } catch {
    return null;
  }
  const estimate = object(parsed);
  if (!estimate) return null;
  const { materials, materialsTotal, toolsNeeded, laborHours, laborNotes, recommendedService, estimateType, clarifyingQuestions } = estimate;
  if (!Array.isArray(materials) || !nonnegative(materialsTotal) || !nonnegative(toolsNeeded) || !nonnegative(laborHours)
    || typeof laborNotes !== 'string' || !nonempty(recommendedService)
    || (estimateType !== 'standardized' && estimateType !== 'refined') || !Array.isArray(clarifyingQuestions)) return null;

  const items: EstimateMaterial[] = [];
  for (const value of materials) {
    const item = object(value);
    if (!item || !nonempty(item.name) || !nonempty(item.quantity) || !nonnegative(item.unitCost) || !nonnegative(item.total)) return null;
    items.push({ name: item.name.trim(), quantity: item.quantity.trim(), unitCost: item.unitCost, total: item.total });
  }

  const questions: EstimateQuestion[] = [];
  for (const value of clarifyingQuestions.slice(0, 4)) {
    const question = object(value);
    if (!question || !nonempty(question.question) || !Array.isArray(question.options)) return null;
    const options = Array.from(new Set(question.options.filter(nonempty).map(option => option.trim()))).slice(0, 5);
    if (options.length < 2) return null;
    questions.push({ question: question.question.trim(), options });
  }

  const subtotal = items.length ? Number(items.reduce((sum, item) => sum + item.total, 0).toFixed(2)) : materialsTotal;
  if (!nonnegative(subtotal)) return null;
  return {
    materials: items,
    materialsTotal: subtotal,
    toolsNeeded,
    laborHours,
    laborNotes: laborNotes.trim(),
    recommendedService: recommendedService.trim(),
    estimateType,
    clarifyingQuestions: questions,
  };
}
