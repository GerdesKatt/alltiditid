export interface CoachHub { id: string; name: string }
export interface CoachOperator { key: string; brand: string; words: string[]; match: RegExp; hubs: CoachHub[] }
export const COACH_OPERATORS: CoachOperator[];
export function coachOperatorFor(query: string): CoachOperator | null;
export function searchCoachOperators(query: string, limit?: number): { id: string; name: string; place: string; modes: string[] }[];
export function isCoachOperator(operator?: string): boolean;
export function coachBrand(operator?: string): string;
