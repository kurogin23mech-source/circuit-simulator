/**
 * Catmull-Rom スプライン計算（カスタム接線対応）
 * REQ-LINE-005, REQ-LINE-006 に対応
 */

import type { Point } from '../course/types.ts'
import type { LinePoint, SplinePoint, TangentHandle } from './types.ts'

/**
 * Catmull-Romスプライン補間
 * @param p0 - 制御点0
 * @param p1 - 制御点1（開始点）
 * @param p2 - 制御点2（終了点）
 * @param p3 - 制御点3
 * @param t - パラメータ (0-1)
 * @returns 補間された点
 */
function catmullRomInterpolate(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  t: number
): Point {
  const t2 = t * t
  const t3 = t2 * t

  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3)

  const y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)

  return { x, y }
}

/**
 * Hermiteスプライン補間（カスタム接線対応）
 * @param p0 - 開始点
 * @param p1 - 終了点
 * @param t0 - 開始点での接線ベクトル
 * @param t1 - 終了点での接線ベクトル
 * @param t - パラメータ (0-1)
 * @returns 補間された点
 */
function hermiteInterpolate(
  p0: Point,
  p1: Point,
  t0: Point,
  t1: Point,
  t: number
): Point {
  const t2 = t * t
  const t3 = t2 * t

  // Hermite基底関数
  const h00 = 2 * t3 - 3 * t2 + 1
  const h10 = t3 - 2 * t2 + t
  const h01 = -2 * t3 + 3 * t2
  const h11 = t3 - t2

  return {
    x: h00 * p0.x + h10 * t0.x + h01 * p1.x + h11 * t1.x,
    y: h00 * p0.y + h10 * t0.y + h01 * p1.y + h11 * t1.y,
  }
}

// 接線ベクトルのスケール係数（ハンドル長さに対する曲率の感度）
const TANGENT_SCALE = 3.0

/**
 * 接線ハンドルからベクトルを計算（出口方向）
 */
function tangentToOutVector(tangent: TangentHandle): Point {
  const scaledLength = tangent.outLength * TANGENT_SCALE
  return {
    x: Math.cos(tangent.angle) * scaledLength,
    y: Math.sin(tangent.angle) * scaledLength,
  }
}

/**
 * 接線ハンドルからベクトルを計算（入口側の長さを使用、角度はOUT方向）
 * Hermite補間では終点の接線も進行方向を表すため、OUT方向を使用
 */
function tangentToInVector(tangent: TangentHandle): Point {
  const scaledLength = tangent.inLength * TANGENT_SCALE
  return {
    x: Math.cos(tangent.angle) * scaledLength,
    y: Math.sin(tangent.angle) * scaledLength,
  }
}

/**
 * Catmull-Romの自動接線を計算
 */
function calculateAutoTangent(p0: Point, p2: Point): Point {
  return {
    x: (p2.x - p0.x) * 0.5,
    y: (p2.y - p0.y) * 0.5,
  }
}

/**
 * ポイントの自動接線角度を計算（UI初期化用）
 * @param points - 制御ポイント配列
 * @param pointIndex - 対象ポイントのインデックス
 * @param isClosed - ループが閉じているか
 * @returns 接線角度（ラジアン）
 */
export function calculateAutoTangentAngle(
  points: { x: number; y: number }[],
  pointIndex: number,
  isClosed: boolean
): number {
  const n = points.length
  if (n < 2) return 0

  const p1 = points[pointIndex]
  let p0: Point
  let p2: Point

  if (isClosed) {
    p0 = points[(pointIndex - 1 + n) % n]
    p2 = points[(pointIndex + 1) % n]
  } else {
    if (pointIndex === 0) {
      // 最初のポイント: 次のポイント方向を使用
      p2 = points[1]
      p0 = { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y }
    } else if (pointIndex === n - 1) {
      // 最後のポイント: 前のポイントからの方向を使用
      p0 = points[n - 2]
      p2 = { x: 2 * p1.x - p0.x, y: 2 * p1.y - p0.y }
    } else {
      p0 = points[pointIndex - 1]
      p2 = points[pointIndex + 1]
    }
  }

  const tangent = calculateAutoTangent(p0, p2)
  return Math.atan2(tangent.y, tangent.x)
}

/**
 * 2点間の距離を計算
 */
function distance(p1: Point, p2: Point): number {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  return Math.sqrt(dx * dx + dy * dy)
}

/**
 * ポイントリストからスプライン曲線を生成
 * @param points - 制御ポイント
 * @param isClosed - ループを閉じるか
 * @param resolution - セグメントあたりの補間点数
 * @returns スプライン曲線上の点リスト
 */
export function generateSpline(
  points: LinePoint[],
  isClosed: boolean,
  resolution: number = 20
): SplinePoint[] {
  if (points.length < 2) {
    return []
  }

  const result: SplinePoint[] = []
  let cumulativeDistance = 0
  const n = points.length

  // セグメント数を決定
  const segmentCount = isClosed ? n : n - 1

  for (let i = 0; i < segmentCount; i++) {
    // 制御点を取得
    const p0 = points[(i - 1 + n) % n]
    const p1 = points[i]
    const p2 = points[(i + 1) % n]
    const p3 = points[(i + 2) % n]

    // ループが閉じていない場合の端点処理
    let cp0: Point = p0
    let cp3: Point = p3

    if (!isClosed) {
      if (i === 0) {
        // 最初のセグメント: p0を外挿
        cp0 = { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y }
      }
      if (i === n - 2) {
        // 最後のセグメント: p3を外挿
        cp3 = { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y }
      }
    }

    // 接線を計算（カスタム接線がある場合はそれを使用）
    const hasCustomTangent1 = p1.tangent !== undefined
    const hasCustomTangent2 = p2.tangent !== undefined

    let tangent1: Point
    let tangent2: Point

    if (hasCustomTangent1) {
      // p1の出口方向（次のポイントへ向かう方向）
      tangent1 = tangentToOutVector(p1.tangent!)
    } else {
      tangent1 = calculateAutoTangent(cp0, p2)
    }

    if (hasCustomTangent2) {
      // p2の入口方向（前のポイントから来る方向）
      tangent2 = tangentToInVector(p2.tangent!)
    } else {
      tangent2 = calculateAutoTangent(p1, cp3)
    }

    // セグメント内の補間点を生成
    const useHermite = hasCustomTangent1 || hasCustomTangent2

    for (let j = 0; j < resolution; j++) {
      const t = j / resolution
      let point: Point

      if (useHermite) {
        point = hermiteInterpolate(p1, p2, tangent1, tangent2, t)
      } else {
        point = catmullRomInterpolate(cp0, p1, p2, cp3, t)
      }

      // 距離を計算
      if (result.length > 0) {
        cumulativeDistance += distance(result[result.length - 1], point)
      }

      result.push({
        ...point,
        t: (i + t) / segmentCount,
        distance: cumulativeDistance,
      })
    }
  }

  // 閉じたループの場合、最初の点に戻る
  if (isClosed && result.length > 0) {
    cumulativeDistance += distance(result[result.length - 1], result[0])
    result.push({
      ...result[0],
      t: 1,
      distance: cumulativeDistance,
    })
  }

  return result
}

/**
 * スプライン曲線の総距離を計算
 * @param splinePoints - スプライン曲線上の点リスト
 * @returns 総距離（ピクセル）
 */
export function calculateTotalDistance(splinePoints: SplinePoint[]): number {
  if (splinePoints.length === 0) {
    return 0
  }
  return splinePoints[splinePoints.length - 1].distance
}

/**
 * 距離に基づいてスプライン上の位置を取得
 * @param splinePoints - スプライン曲線上の点リスト
 * @param targetDistance - 目標距離
 * @returns 位置情報
 */
export function getPositionAtDistance(
  splinePoints: SplinePoint[],
  targetDistance: number
): SplinePoint | null {
  if (splinePoints.length === 0) {
    return null
  }

  const totalDistance = calculateTotalDistance(splinePoints)
  const normalizedDistance = targetDistance % totalDistance

  // 二分探索で位置を見つける
  let left = 0
  let right = splinePoints.length - 1

  while (left < right) {
    const mid = Math.floor((left + right) / 2)
    if (splinePoints[mid].distance < normalizedDistance) {
      left = mid + 1
    } else {
      right = mid
    }
  }

  // 線形補間で正確な位置を計算
  if (left > 0 && left < splinePoints.length) {
    const prev = splinePoints[left - 1]
    const next = splinePoints[left]
    const segmentDistance = next.distance - prev.distance

    if (segmentDistance > 0) {
      const ratio = (normalizedDistance - prev.distance) / segmentDistance
      return {
        x: prev.x + (next.x - prev.x) * ratio,
        y: prev.y + (next.y - prev.y) * ratio,
        t: prev.t + (next.t - prev.t) * ratio,
        distance: normalizedDistance,
      }
    }
  }

  return splinePoints[left] || splinePoints[0]
}

/**
 * スプライン上の2点間の進行方向を計算
 * @param splinePoints - スプライン曲線上の点リスト
 * @param distance - 現在位置の距離
 * @returns 進行方向（ラジアン）
 */
export function getDirectionAtDistance(
  splinePoints: SplinePoint[],
  distance: number
): number {
  const epsilon = 0.1 // 微小距離
  const current = getPositionAtDistance(splinePoints, distance)
  const next = getPositionAtDistance(splinePoints, distance + epsilon)

  if (!current || !next) {
    return 0
  }

  return Math.atan2(next.y - current.y, next.x - current.x)
}

/**
 * スプライン上の曲率を計算
 * 曲率 = 方向の変化率 (dθ/ds)
 * 正の値 = 左カーブ、負の値 = 右カーブ
 * @param splinePoints - スプライン曲線上の点リスト
 * @param distance - 現在位置の距離
 * @returns 曲率（ラジアン/ピクセル）
 */
export function getCurvatureAtDistance(
  splinePoints: SplinePoint[],
  distance: number
): number {
  // より広い範囲で曲率を計算してノイズを減らす
  const epsilon = 10.0 // 曲率計算用の距離間隔（大きくするとスムーズに）

  const dir1 = getDirectionAtDistance(splinePoints, distance - epsilon)
  const dir2 = getDirectionAtDistance(splinePoints, distance + epsilon)

  // 角度の差を計算（-π から π の範囲に正規化）
  let angleDiff = dir2 - dir1
  while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI
  while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI

  // 曲率 = 角度変化 / 距離変化
  return angleDiff / (2 * epsilon)
}

/**
 * 曲率からバンク角を計算
 * @param curvature - 曲率
 * @param speed - 速度（ピクセル/秒）
 * @param maxBankAngle - 最大バンク角（ラジアン）
 * @returns バンク角（ラジアン）、左カーブで負、右カーブで正
 */
export function calculateBankAngle(
  curvature: number,
  speed: number,
  maxBankAngle: number = Math.PI / 180 * 35 // デフォルト35度
): number {
  // 曲率と速度に基づいてバンク角を計算
  // 実際の物理では bankAngle = atan(v² * κ / g) だが、
  // ここでは視覚的な効果を優先してシンプルな計算を使用

  // 曲率に速度を掛けて、感度を調整
  const sensitivity = 0.0001 // 調整用係数
  let bankAngle = -curvature * speed * sensitivity

  // 最大バンク角でクランプ
  bankAngle = Math.max(-maxBankAngle, Math.min(maxBankAngle, bankAngle))

  return bankAngle
}
