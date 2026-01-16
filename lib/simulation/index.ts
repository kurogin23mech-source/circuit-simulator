/**
 * lib/simulation モジュールのエントリポイント
 */

// Types
export type {
  SimulationConfig,
  SimulationState,
  CameraPosition,
} from './types.ts'

export {
  DEFAULT_SIMULATION_CONFIG,
  INITIAL_SIMULATION_STATE,
} from './types.ts'

// Camera controller
export {
  calculateDistanceFromTime,
  updateSimulationState,
  calculateCameraPosition,
  startSimulation,
  stopSimulation,
  resetSimulation,
} from './cameraController.ts'
