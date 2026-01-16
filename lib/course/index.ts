/**
 * lib/course モジュールのエントリポイント
 */

// Types
export type {
  Point,
  CourseData,
  CreateCourseInput,
  HomeStraitConfig,
  ImageLoadResult,
} from './types.ts'

// Image loading
export { loadImageFromFile, isValidImageFile } from './imageLoader.ts'

// Scale calculation
export {
  calculateScale,
  pixelsToMeters,
  metersToPixels,
} from './scaleCalculator.ts'

// File I/O
export type { CourseFileSchema } from './fileIO.ts'
export {
  exportCourseToFile,
  importCourseFromFile,
  openFilePicker,
} from './fileIO.ts'

// Course factory
export { createCourse, updateCourse } from './courseFactory.ts'
