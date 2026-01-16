/**
 * シミュレーションの型定義
 * REQ-SIM-001 ~ REQ-SIM-011 に対応
 */

/** シミュレーション設定 */
export interface SimulationConfig {
  /** 周回タイム（秒） */
  lapTime: number
  /** 視点高さ（メートル） */
  cameraHeight: number
  /** 視野角（度） */
  fieldOfView: number
}

/** シミュレーション状態 */
export interface SimulationState {
  /** 実行中かどうか */
  isRunning: boolean
  /** 現在の経過時間（秒） */
  elapsedTime: number
  /** 現在位置のスプライン上の距離 */
  currentDistance: number
  /** 現在の進行方向（ラジアン） */
  currentDirection: number
  /** 現在最寄りのポイント番号 */
  nearestPointNumber: number | null
  /** 現在最寄りのポイントラベル */
  nearestPointLabel: string | null
}

/** カメラ位置 */
export interface CameraPosition {
  /** X座標（メートル） */
  x: number
  /** Y座標（メートル） */
  y: number
  /** Z座標（高さ、メートル） */
  z: number
  /** 回転角（ラジアン） */
  rotation: number
}

/** シミュレーション初期設定 */
export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  lapTime: 90, // 90秒
  cameraHeight: 1.0, // 1メートル
  fieldOfView: 75, // 75度
}

/** シミュレーション初期状態 */
export const INITIAL_SIMULATION_STATE: SimulationState = {
  isRunning: false,
  elapsedTime: 0,
  currentDistance: 0,
  currentDirection: 0,
  nearestPointNumber: null,
  nearestPointLabel: null,
}
