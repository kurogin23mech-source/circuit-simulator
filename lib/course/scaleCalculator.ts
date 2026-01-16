/**
 * スケール計算ユーティリティ
 * REQ-HOME-003, REQ-COURSE-006 に対応
 */

/**
 * ホームストレートの長さからスケールを計算
 * 注: 実際のスケール計算には画像上でのホームストレートのピクセル長が必要
 * この関数はデフォルトのスケール値を返す（後で画像上での測定値で更新）
 *
 * @param homeStraitLengthMeters - ホームストレートの長さ（メートル）
 * @param homeStraitLengthPixels - ホームストレートのピクセル長（オプション）
 * @returns スケール（ピクセル/メートル）
 */
export function calculateScale(
  homeStraitLengthMeters: number,
  homeStraitLengthPixels?: number
): number {
  if (homeStraitLengthMeters <= 0) {
    throw new Error('ホームストレートの長さは正の値である必要があります')
  }

  // ピクセル長が指定されている場合はスケールを計算
  if (homeStraitLengthPixels !== undefined && homeStraitLengthPixels > 0) {
    return homeStraitLengthPixels / homeStraitLengthMeters
  }

  // デフォルトスケール（仮の値、画像の解像度に依存）
  // 一般的なサーキット画像では1ピクセル = 約1メートルと仮定
  return 1.0
}

/**
 * ピクセル距離をメートルに変換
 * @param pixels - ピクセル距離
 * @param scale - スケール（ピクセル/メートル）
 * @returns メートル距離
 */
export function pixelsToMeters(pixels: number, scale: number): number {
  if (scale <= 0) {
    throw new Error('スケールは正の値である必要があります')
  }
  return pixels / scale
}

/**
 * メートル距離をピクセルに変換
 * @param meters - メートル距離
 * @param scale - スケール（ピクセル/メートル）
 * @returns ピクセル距離
 */
export function metersToPixels(meters: number, scale: number): number {
  if (scale <= 0) {
    throw new Error('スケールは正の値である必要があります')
  }
  return meters * scale
}
