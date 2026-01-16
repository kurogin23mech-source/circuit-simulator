/**
 * 走行ラインの型定義
 * REQ-LINE-001 ~ REQ-LINE-013 に対応
 */

import type { Point } from '../course/types.ts'

/** 接線ハンドル情報 */
export interface TangentHandle {
  /** 出口側（進行方向）のハンドル長さ（ピクセル） */
  outLength: number
  /** 入口側（逆方向）のハンドル長さ（ピクセル） */
  inLength: number
  /** ハンドルの角度（ラジアン、出口方向） */
  angle: number
}

/** 走行ラインのポイント */
export interface LinePoint extends Point {
  /** ポイントID */
  id: string
  /** ポイント番号（1から始まる表示用） */
  number: number
  /** ポイントの説明（オプション） */
  label?: string
  /** カスタム接線（設定されている場合、自動計算を上書き） */
  tangent?: TangentHandle
}

/** 走行ラインデータ */
export interface RacingLineData {
  /** 走行ラインID */
  id: string
  /** コースID（関連付け） */
  courseId: string
  /** ポイントリスト */
  points: LinePoint[]
  /** ループが閉じているか */
  isClosed: boolean
  /** 総距離（メートル） */
  totalDistance: number
  /** 作成日時 */
  createdAt: string
  /** 更新日時 */
  updatedAt: string
}

/** スプライン曲線上の点 */
export interface SplinePoint extends Point {
  /** 曲線上での位置（0-1） */
  t: number
  /** この点までの累積距離 */
  distance: number
}

/** 走行ライン作成時の入力 */
export interface CreateRacingLineInput {
  courseId: string
  points: Omit<LinePoint, 'id' | 'number'>[]
}

/** ポイント追加入力 */
export interface AddPointInput {
  x: number
  y: number
  label?: string
}
