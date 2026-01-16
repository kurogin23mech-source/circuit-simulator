/**
 * ポイント管理
 * REQ-LINE-002 ~ REQ-LINE-004, REQ-LINE-007 ~ REQ-LINE-010 に対応
 */

import type { LinePoint, RacingLineData, AddPointInput, TangentHandle } from './types.ts'
import { generateSpline, calculateTotalDistance } from './splineCalculator.ts'

/**
 * UUIDを生成
 */
function generateId(): string {
  return crypto.randomUUID()
}

/**
 * 空の走行ラインを作成
 * @param courseId - コースID
 * @returns 新しい走行ラインデータ
 */
export function createRacingLine(courseId: string): RacingLineData {
  const now = new Date().toISOString()
  return {
    id: generateId(),
    courseId,
    points: [],
    isClosed: false,
    totalDistance: 0,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * ポイントを追加
 * @param line - 走行ラインデータ
 * @param input - 追加するポイント
 * @returns 更新された走行ラインデータ
 */
export function addPoint(
  line: RacingLineData,
  input: AddPointInput
): RacingLineData {
  const newPoint: LinePoint = {
    id: generateId(),
    number: line.points.length + 1,
    x: input.x,
    y: input.y,
    label: input.label,
  }

  const newPoints = [...line.points, newPoint]
  const spline = generateSpline(newPoints, line.isClosed)

  return {
    ...line,
    points: newPoints,
    totalDistance: calculateTotalDistance(spline),
    updatedAt: new Date().toISOString(),
  }
}

/**
 * ポイントを更新（ドラッグ移動）
 * @param line - 走行ラインデータ
 * @param pointId - 更新するポイントのID
 * @param updates - 更新内容
 * @returns 更新された走行ラインデータ
 */
export function updatePoint(
  line: RacingLineData,
  pointId: string,
  updates: Partial<Pick<LinePoint, 'x' | 'y' | 'label' | 'tangent'>>
): RacingLineData {
  const newPoints = line.points.map((p) =>
    p.id === pointId ? { ...p, ...updates } : p
  )
  const spline = generateSpline(newPoints, line.isClosed)

  return {
    ...line,
    points: newPoints,
    totalDistance: calculateTotalDistance(spline),
    updatedAt: new Date().toISOString(),
  }
}

/**
 * ポイントの接線を更新
 * @param line - 走行ラインデータ
 * @param pointId - ポイントID
 * @param tangent - 接線情報（undefinedで削除）
 * @returns 更新された走行ラインデータ
 */
export function updatePointTangent(
  line: RacingLineData,
  pointId: string,
  tangent: TangentHandle | undefined
): RacingLineData {
  const newPoints = line.points.map((p) => {
    if (p.id !== pointId) return p
    if (tangent === undefined) {
      const { tangent: _, ...rest } = p
      return rest
    }
    return { ...p, tangent }
  })
  const spline = generateSpline(newPoints, line.isClosed)

  return {
    ...line,
    points: newPoints,
    totalDistance: calculateTotalDistance(spline),
    updatedAt: new Date().toISOString(),
  }
}

/**
 * ポイントを削除
 * @param line - 走行ラインデータ
 * @param pointId - 削除するポイントのID
 * @returns 更新された走行ラインデータ
 */
export function removePoint(
  line: RacingLineData,
  pointId: string
): RacingLineData {
  const newPoints = line.points
    .filter((p) => p.id !== pointId)
    .map((p, index) => ({ ...p, number: index + 1 }))

  // ポイント数が2未満になったらループを解除
  const isClosed = newPoints.length >= 2 ? line.isClosed : false
  const spline = generateSpline(newPoints, isClosed)

  return {
    ...line,
    points: newPoints,
    isClosed,
    totalDistance: calculateTotalDistance(spline),
    updatedAt: new Date().toISOString(),
  }
}

/**
 * ループを閉じる
 * @param line - 走行ラインデータ
 * @returns 更新された走行ラインデータ
 */
export function closeLine(line: RacingLineData): RacingLineData {
  if (line.points.length < 2) {
    return line
  }

  const spline = generateSpline(line.points, true)

  return {
    ...line,
    isClosed: true,
    totalDistance: calculateTotalDistance(spline),
    updatedAt: new Date().toISOString(),
  }
}

/**
 * ループを開く
 * @param line - 走行ラインデータ
 * @returns 更新された走行ラインデータ
 */
export function openLine(line: RacingLineData): RacingLineData {
  const spline = generateSpline(line.points, false)

  return {
    ...line,
    isClosed: false,
    totalDistance: calculateTotalDistance(spline),
    updatedAt: new Date().toISOString(),
  }
}

/**
 * ポイントのラベルを更新
 * @param line - 走行ラインデータ
 * @param pointId - ポイントID
 * @param label - 新しいラベル
 * @returns 更新された走行ラインデータ
 */
export function updatePointLabel(
  line: RacingLineData,
  pointId: string,
  label: string
): RacingLineData {
  return updatePoint(line, pointId, { label })
}

/**
 * 指定座標に最も近いポイントを見つける
 * @param line - 走行ラインデータ
 * @param x - X座標
 * @param y - Y座標
 * @param threshold - 検出閾値（ピクセル）
 * @returns 見つかったポイント、または null
 */
export function findNearestPoint(
  line: RacingLineData,
  x: number,
  y: number,
  threshold: number = 20
): LinePoint | null {
  let nearest: LinePoint | null = null
  let minDistance = threshold

  for (const point of line.points) {
    const dx = point.x - x
    const dy = point.y - y
    const distance = Math.sqrt(dx * dx + dy * dy)

    if (distance < minDistance) {
      minDistance = distance
      nearest = point
    }
  }

  return nearest
}

/**
 * スプライン上の最も近い点と、挿入位置を見つける
 * @param splinePoints - スプライン上の点
 * @param linePoints - 制御点
 * @param x - クリックX座標
 * @param y - クリックY座標
 * @param threshold - 検出閾値（ピクセル）
 * @returns 挿入位置のインデックスと座標、または null
 */
export function findInsertPosition(
  splinePoints: { x: number; y: number; t: number }[],
  linePoints: LinePoint[],
  x: number,
  y: number,
  threshold: number = 15
): { insertIndex: number; x: number; y: number } | null {
  if (splinePoints.length === 0 || linePoints.length < 2) {
    return null
  }

  let minDistance = threshold
  let nearestSplinePoint: { x: number; y: number; t: number } | null = null

  // スプライン上の最も近い点を探す
  for (const sp of splinePoints) {
    const dx = sp.x - x
    const dy = sp.y - y
    const distance = Math.sqrt(dx * dx + dy * dy)

    if (distance < minDistance) {
      minDistance = distance
      nearestSplinePoint = sp
    }
  }

  if (!nearestSplinePoint) {
    return null
  }

  // tの値から挿入位置を決定
  // t は 0〜1 の範囲で、セグメント数で割ると各セグメントの位置がわかる
  const segmentCount = linePoints.length // 閉じたループの場合
  const segmentIndex = Math.floor(nearestSplinePoint.t * segmentCount)

  // 挿入位置は現在のセグメントの次のインデックス
  const insertIndex = (segmentIndex + 1) % linePoints.length

  return {
    insertIndex: insertIndex === 0 ? linePoints.length : insertIndex,
    x: nearestSplinePoint.x,
    y: nearestSplinePoint.y,
  }
}

/**
 * 指定位置にポイントを挿入
 * @param line - 走行ラインデータ
 * @param insertIndex - 挿入位置のインデックス
 * @param x - X座標
 * @param y - Y座標
 * @returns 更新された走行ラインデータ
 */
export function insertPoint(
  line: RacingLineData,
  insertIndex: number,
  x: number,
  y: number
): RacingLineData {
  const newPoint: LinePoint = {
    id: generateId(),
    number: 0, // 後で再番号付けする
    x,
    y,
  }

  // 指定位置に挿入
  const newPoints = [
    ...line.points.slice(0, insertIndex),
    newPoint,
    ...line.points.slice(insertIndex),
  ].map((p, index) => ({ ...p, number: index + 1 }))

  const spline = generateSpline(newPoints, line.isClosed)

  return {
    ...line,
    points: newPoints,
    totalDistance: calculateTotalDistance(spline),
    updatedAt: new Date().toISOString(),
  }
}
