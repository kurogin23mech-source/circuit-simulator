/**
 * コースデータのファイル入出力
 * REQ-HOME-004, REQ-HOME-005 に対応
 */

import type { CourseData } from './types.ts'
import type { RacingLineData } from '../line/types.ts'
import type { SimulationConfig } from '../simulation/types.ts'
import { DEFAULT_SIMULATION_CONFIG } from '../simulation/types.ts'

/** シミュレーション設定（ファイル保存用、オプショナル） */
export interface CourseFileSimulationConfig {
  lapTime?: number
  cameraHeight?: number
}

/** 保存ファイルのスキーマ */
export interface CourseFileSchema {
  version: '1.0' | '1.1'
  course: CourseData
  racingLine: RacingLineData | null
  /** シミュレーション設定（v1.1で追加） */
  simulationConfig?: CourseFileSimulationConfig
}

/** 解析済みファイルデータ（設定含む） */
export interface ParsedCourseFile {
  course: CourseData
  racingLine: RacingLineData | null
  simulationConfig: SimulationConfig
}

// ファイルハンドルを保持（上書き保存用）
let currentFileHandle: FileSystemFileHandle | null = null

/**
 * 現在のファイルハンドルを設定
 * @param handle - ファイルハンドル
 */
export function setCurrentFileHandle(handle: FileSystemFileHandle | null): void {
  currentFileHandle = handle
}

/**
 * 現在のファイルハンドルを取得
 */
export function getCurrentFileHandle(): FileSystemFileHandle | null {
  return currentFileHandle
}

/**
 * コースデータをJSONファイルとしてエクスポート
 * @param course - コースデータ
 * @param racingLine - 走行ラインデータ（オプション）
 * @param simulationConfig - シミュレーション設定（オプション）
 * @param saveAs - 新規保存（名前を付けて保存）かどうか
 */
export async function exportCourseToFile(
  course: CourseData,
  racingLine: RacingLineData | null = null,
  simulationConfig?: SimulationConfig,
  saveAs: boolean = false
): Promise<void> {
  const data: CourseFileSchema = {
    version: '1.1',
    course,
    racingLine,
    simulationConfig: simulationConfig ? {
      lapTime: simulationConfig.lapTime,
      cameraHeight: simulationConfig.cameraHeight,
    } : undefined,
  }

  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })

  // File System Access API がサポートされている場合
  if ('showSaveFilePicker' in window) {
    try {
      let fileHandle: FileSystemFileHandle

      // 既存のファイルハンドルがあり、saveAsでない場合は上書き
      if (currentFileHandle && !saveAs) {
        fileHandle = currentFileHandle
      } else {
        // 新規保存ダイアログを表示
        fileHandle = await window.showSaveFilePicker({
          suggestedName: `${course.name || 'course'}.json`,
          types: [
            {
              description: 'JSON Files',
              accept: { 'application/json': ['.json'] },
            },
          ],
        })
        currentFileHandle = fileHandle
      }

      // ファイルに書き込み
      const writable = await fileHandle.createWritable()
      await writable.write(blob)
      await writable.close()
    } catch (err) {
      // ユーザーがキャンセルした場合は何もしない
      if (err instanceof Error && err.name === 'AbortError') {
        return
      }
      // その他のエラーはフォールバック
      console.warn('File System Access API failed, falling back to download:', err)
      fallbackDownload(blob, course.name)
    }
  } else {
    // フォールバック: 従来のダウンロード方式
    fallbackDownload(blob, course.name)
  }
}

/**
 * 従来のダウンロード方式（フォールバック）
 */
function fallbackDownload(blob: Blob, name: string | undefined): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${name || 'course'}.json`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * JSONファイルからコースデータをインポート
 * @param file - JSONファイル
 * @returns コースデータ、走行ラインデータ、シミュレーション設定
 */
export async function importCourseFromFile(
  file: File
): Promise<ParsedCourseFile> {
  return new Promise((resolve, reject) => {
    if (!file.name.endsWith('.json')) {
      reject(new Error('JSONファイルを選択してください'))
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result as string) as CourseFileSchema

        // バージョン検証（1.0と1.1をサポート）
        if (data.version !== '1.0' && data.version !== '1.1') {
          reject(new Error('サポートされていないファイルバージョンです'))
          return
        }

        // 必須フィールドの検証
        if (!data.course || !data.course.id || !data.course.imageData) {
          reject(new Error('無効なコースデータです'))
          return
        }

        // シミュレーション設定をマージ（ファイルに無い場合はデフォルト値）
        const simulationConfig: SimulationConfig = {
          ...DEFAULT_SIMULATION_CONFIG,
          ...(data.simulationConfig ?? {}),
        }

        resolve({
          course: data.course,
          racingLine: data.racingLine,
          simulationConfig,
        })
      } catch {
        reject(new Error('JSONの解析に失敗しました'))
      }
    }

    reader.onerror = () => {
      reject(new Error('ファイルの読み込みに失敗しました'))
    }

    reader.readAsText(file)
  })
}

/**
 * ファイル選択ダイアログを開く（File System Access API対応）
 * @param accept - 受け入れるファイルタイプ
 * @returns 選択されたファイル
 */
export async function openFilePicker(accept: string): Promise<File> {
  // File System Access API がサポートされている場合
  if ('showOpenFilePicker' in window) {
    try {
      const [fileHandle] = await window.showOpenFilePicker({
        types: [
          {
            description: 'JSON Files',
            accept: { 'application/json': ['.json'] },
          },
        ],
        multiple: false,
      })
      // ファイルハンドルを保持（後で上書き保存に使用）
      currentFileHandle = fileHandle
      return await fileHandle.getFile()
    } catch (err) {
      // ユーザーがキャンセルした場合
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('ファイルが選択されませんでした')
      }
      // その他のエラーはフォールバック
      console.warn('File System Access API failed, falling back to input:', err)
    }
  }

  // フォールバック: 従来のinput方式
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept

    input.onchange = () => {
      const file = input.files?.[0]
      if (file) {
        // フォールバック時はファイルハンドルをクリア
        currentFileHandle = null
        resolve(file)
      } else {
        reject(new Error('ファイルが選択されませんでした'))
      }
    }

    input.click()
  })
}
