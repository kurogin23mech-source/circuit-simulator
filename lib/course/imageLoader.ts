/**
 * 画像読み込みユーティリティ
 * REQ-HOME-001 に対応
 */

import type { ImageLoadResult } from './types.ts'

/**
 * Fileオブジェクトから画像を読み込む
 * @param file - 画像ファイル
 * @returns 画像読み込み結果
 */
export async function loadImageFromFile(file: File): Promise<ImageLoadResult> {
  return new Promise((resolve, reject) => {
    // ファイルタイプの検証
    if (!file.type.startsWith('image/')) {
      reject(new Error('ファイルは画像形式である必要があります'))
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      const dataUrl = reader.result as string

      // 画像サイズを取得するためにImageオブジェクトを作成
      const img = new Image()
      img.onload = () => {
        resolve({
          data: dataUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          fileName: file.name,
        })
      }
      img.onerror = () => {
        reject(new Error('画像の読み込みに失敗しました'))
      }
      img.src = dataUrl
    }

    reader.onerror = () => {
      reject(new Error('ファイルの読み込みに失敗しました'))
    }

    reader.readAsDataURL(file)
  })
}

/**
 * 画像ファイルのMIMEタイプを検証
 * @param file - 検証するファイル
 * @returns 有効な画像ファイルかどうか
 */
export function isValidImageFile(file: File): boolean {
  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
  return validTypes.includes(file.type)
}
