export type TrainLive = {
  rtTime: string;
  track: string;
  cancelled: boolean;
  arrRt: string;
  departed: boolean;
  arrived: boolean;
  unknown: boolean;
  reason: string;
  where: string;
  /** Kortad resa: tåget slutar här, före avstigningen. */
  endsAt: string;
  /** Ersättningsbuss efter den här stationen. */
  busFrom: string;
  /** Ny tid finns men är preliminär. */
  prelim: boolean;
  /** Sträckan körs med buss (eller taxi) redan från påstigningen. */
  busAtStart: '' | 'buss' | 'taxi';
  /** Tåget stannar vid påstigningen men du får inte kliva på. */
  noBoarding: boolean;
  /** Tåget stannar vid avstigningen men du får inte kliva av. */
  noAlighting: boolean;
  /** Hela turens sträcka i km, för ersättningsregeln (läggs till av den som hämtar resan). */
  km?: number | null;
};
export function trainLive(stops: unknown[], fromName: string, toName: string): TrainLive | null;
export const LIVE_AFTER_ARRIVAL_MS: number;
