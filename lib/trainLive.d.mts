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
};
export function trainLive(stops: unknown[], fromName: string, toName: string): TrainLive | null;
export const LIVE_AFTER_ARRIVAL_MS: number;
