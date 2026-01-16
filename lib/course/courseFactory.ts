/**
 * コースデータのファクトリ関数
 */

import type { CourseData, CreateCourseInput } from './types.ts'
import { calculateScale } from './scaleCalculator.ts'

/**
 * UUIDを生成
 */
function generateId(): string {
  return crypto.randomUUID()
}

/**
 * コースデータを作成
 * @param input - コース作成入力
 * @returns 新しいコースデータ
 */
export function createCourse(input: CreateCourseInput): CourseData {
  const now = new Date().toISOString()
  const scale = calculateScale(input.homeStraitLength)

  return {
    id: generateId(),
    name: input.name,
    imageData: input.imageData,
    imageWidth: input.imageWidth,
    imageHeight: input.imageHeight,
    homeStraitLength: input.homeStraitLength,
    scale,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * コースデータを更新
 * @param course - 既存のコースデータ
 * @param updates - 更新するフィールド
 * @returns 更新されたコースデータ
 */
export function updateCourse(
  course: CourseData,
  updates: Partial<Omit<CourseData, 'id' | 'createdAt'>>
): CourseData {
  const now = new Date().toISOString()

  // ホームストレート長が更新された場合はスケールも再計算
  let scale = course.scale
  if (updates.homeStraitLength !== undefined) {
    scale = calculateScale(updates.homeStraitLength)
  }

  return {
    ...course,
    ...updates,
    scale,
    updatedAt: now,
  }
}
