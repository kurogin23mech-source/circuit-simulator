/**
 * カメラコントローラー
 * REQ-SIM-003 ~ REQ-SIM-007 に対応
 */

import type { SplinePoint, LinePoint } from '../line/types.ts'
import type {
  SimulationConfig,
  SimulationState,
  CameraPosition,
} from './types.ts'
import {
  getPositionAtDistance,
  getDirectionAtDistance,
  calculateTotalDistance,
} from '../line/splineCalculator.ts'

/**
 * 経過時間から移動距離を計算
 * @param elapsedTime - 経過時間（秒）
 * @param lapTime - 周回タイム（秒）
 * @param totalDistance - 総距離
 * @returns 移動距離
 */
export function calculateDistanceFromTime(
  elapsedTime: number,
  lapTime: number,
  totalDistance: number
): number {
  if (lapTime <= 0) {
    return 0
  }
  // 速度 = 総距離 / 周回タイム
  const speed = totalDistance / lapTime
  return (elapsedTime * speed) % totalDistance
}

/**
 * シミュレーション状態を更新
 * @param state - 現在の状態
 * @param deltaTime - 経過時間の差分（秒）
 * @param config - シミュレーション設定
 * @param splinePoints - スプライン曲線上の点
 * @param linePoints - 走行ラインのポイント
 * @param scale - スケール（ピクセル/メートル）
 * @returns 更新された状態
 */
export function updateSimulationState(
  state: SimulationState,
  deltaTime: number,
  config: SimulationConfig,
  splinePoints: SplinePoint[],
  linePoints: LinePoint[],
  scale: number
): SimulationState {
  if (!state.isRunning || splinePoints.length === 0) {
    return state
  }

  const totalDistance = calculateTotalDistance(splinePoints)
  const newElapsedTime = state.elapsedTime + deltaTime
  const newDistance = calculateDistanceFromTime(
    newElapsedTime,
    config.lapTime,
    totalDistance
  )
  const newDirection = getDirectionAtDistance(splinePoints, newDistance)

  // 最寄りのポイントを探す
  const { nearestPointNumber, nearestPointLabel } = findNearestLinePoint(
    splinePoints,
    linePoints,
    newDistance,
    scale
  )

  return {
    ...state,
    elapsedTime: newElapsedTime,
    currentDistance: newDistance,
    currentDirection: newDirection,
    nearestPointNumber,
    nearestPointLabel,
  }
}

/**
 * 最寄りの走行ラインポイントを探す
 */
function findNearestLinePoint(
  splinePoints: SplinePoint[],
  linePoints: LinePoint[],
  currentDistance: number,
  scale: number
): { nearestPointNumber: number | null; nearestPointLabel: string | null } {
  if (linePoints.length === 0) {
    return { nearestPointNumber: null, nearestPointLabel: null }
  }

  const currentPos = getPositionAtDistance(splinePoints, currentDistance)
  if (!currentPos) {
    return { nearestPointNumber: null, nearestPointLabel: null }
  }

  // 閾値: 50メートル以内のポイントを表示
  const thresholdPixels = 50 * scale
  let nearestDistance = thresholdPixels
  let nearestPoint: LinePoint | null = null

  for (const point of linePoints) {
    const dx = point.x - currentPos.x
    const dy = point.y - currentPos.y
    const distance = Math.sqrt(dx * dx + dy * dy)

    if (distance < nearestDistance) {
      nearestDistance = distance
      nearestPoint = point
    }
  }

  return {
    nearestPointNumber: nearestPoint?.number ?? null,
    nearestPointLabel: nearestPoint?.label ?? null,
  }
}

/**
 * カメラ位置を計算
 * @param splinePoints - スプライン曲線上の点
 * @param currentDistance - 現在の距離
 * @param config - シミュレーション設定
 * @param scale - スケール（ピクセル/メートル）
 * @returns カメラ位置
 */
export function calculateCameraPosition(
  splinePoints: SplinePoint[],
  currentDistance: number,
  config: SimulationConfig,
  scale: number
): CameraPosition {
  const position = getPositionAtDistance(splinePoints, currentDistance)
  const direction = getDirectionAtDistance(splinePoints, currentDistance)

  if (!position) {
    return { x: 0, y: 0, z: config.cameraHeight, rotation: 0 }
  }

  // ピクセル座標をメートルに変換
  return {
    x: position.x / scale,
    y: position.y / scale,
    z: config.cameraHeight,
    rotation: direction,
  }
}

/**
 * シミュレーションを開始
 * @param state - 現在の状態
 * @returns 更新された状態
 */
export function startSimulation(state: SimulationState): SimulationState {
  return {
    ...state,
    isRunning: true,
  }
}

/**
 * シミュレーションを停止
 * @param state - 現在の状態
 * @returns 更新された状態
 */
export function stopSimulation(state: SimulationState): SimulationState {
  return {
    ...state,
    isRunning: false,
  }
}

/**
 * シミュレーションをリセット
 * @param state - 現在の状態
 * @returns 初期状態
 */
export function resetSimulation(state: SimulationState): SimulationState {
  return {
    ...state,
    elapsedTime: 0,
    currentDistance: 0,
    currentDirection: 0,
    nearestPointNumber: null,
    nearestPointLabel: null,
  }
}
