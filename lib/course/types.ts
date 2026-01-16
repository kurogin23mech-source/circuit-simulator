/**
 * コースデータの型定義
 * REQ-HOME-001, REQ-HOME-002, REQ-HOME-003 に対応
 */

/** ポイント座標 */
export interface Point {
  x: number
  y: number
}

/** コースデータ */
export interface CourseData {
  /** コースID（UUID） */
  id: string
  /** コース名 */
  name: string
  /** コース画像のBase64データ */
  imageData: string
  /** 画像の幅（ピクセル） */
  imageWidth: number
  /** 画像の高さ（ピクセル） */
  imageHeight: number
  /** ホームストレートの長さ（メートル） */
  homeStraitLength: number
  /** スケール（ピクセル/メートル） */
  scale: number
  /** 作成日時 */
  createdAt: string
  /** 更新日時 */
  updatedAt: string
}

/** コース作成時の入力データ */
export interface CreateCourseInput {
  name: string
  imageData: string
  imageWidth: number
  imageHeight: number
  homeStraitLength: number
}

/** ホームストレート設定 */
export interface HomeStraitConfig {
  /** 長さ（メートル） */
  length: number
}

/** 画像読み込み結果 */
export interface ImageLoadResult {
  /** Base64エンコードされた画像データ */
  data: string
  /** 画像の幅 */
  width: number
  /** 画像の高さ */
  height: number
  /** ファイル名 */
  fileName: string
}
