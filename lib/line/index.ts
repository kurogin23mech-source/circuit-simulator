/**
 * lib/line モジュールのエントリポイント
 */

// Types
export type {
  LinePoint,
  RacingLineData,
  SplinePoint,
  CreateRacingLineInput,
  AddPointInput,
  TangentHandle,
} from './types.ts'

// Spline calculation
export {
  generateSpline,
  calculateTotalDistance,
  getPositionAtDistance,
  getDirectionAtDistance,
  getCurvatureAtDistance,
  calculateBankAngle,
  calculateAutoTangentAngle,
} from './splineCalculator.ts'

// Point management
export {
  createRacingLine,
  addPoint,
  updatePoint,
  removePoint,
  closeLine,
  openLine,
  updatePointLabel,
  updatePointTangent,
  findNearestPoint,
  findInsertPosition,
  insertPoint,
} from './pointManager.ts'
