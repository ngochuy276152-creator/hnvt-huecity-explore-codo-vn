export type SeatKind = 'car' | 'scooter';

export interface SeatPoseSpec {
  /** Character root position in vehicle local space. */
  rootPos: [number, number, number];
  /** Uniform scale of seated traveler so proportions sit naturally in cabin/saddle. */
  scale: number;
  /** Torso forward lean in radians (positive leans forward toward -Z). */
  torsoLean: number;
  /** Head pitch adjustment in radians. */
  headPitch: number;
  /** Left & right hand targets in traveler root space [X, Y, Z]. */
  hands: [[number, number, number], [number, number, number]];
  /** Left & right foot targets in traveler root space [X, Y, Z]. */
  feet: [[number, number, number], [number, number, number]];
  /** Outward knee splay angle in radians. */
  kneeSpread: number;
  /** Whether the conical Nón Lá stays on while riding/driving. */
  showHat: boolean;
}

export const SEATS: Record<SeatKind, SeatPoseSpec> = {
  car: {
    rootPos: [-0.36, 0.34, 0.22],
    scale: 0.78,
    torsoLean: 0.10,
    headPitch: -0.06,
    hands: [
      [-0.22, 1.07, -0.49],
      [0.22, 1.07, -0.49],
    ],
    feet: [
      [-0.14, 0.44, -0.62],
      [0.14, 0.46, -0.60],
    ],
    kneeSpread: 0.12,
    showHat: false,
  },
  scooter: {
    rootPos: [0, 0.24, 0.24],
    scale: 0.8,
    torsoLean: -0.16,
    headPitch: 0.12,
    hands: [
      [-0.31, 1.18, -0.62],
      [0.31, 1.18, -0.62],
    ],
    feet: [
      [-0.16, 0.28, -0.34],
      [0.16, 0.28, -0.34],
    ],
    kneeSpread: 0.18,
    showHat: true,
  },
};
