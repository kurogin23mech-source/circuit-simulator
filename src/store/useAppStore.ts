/**
 * アプリケーション状態管理ストア
 */

import { create } from 'zustand'
import type { CourseData } from '@lib/course/types.ts'
import type { RacingLineData, SplinePoint, TangentHandle } from '@lib/line/types.ts'
import type { SimulationConfig, SimulationState } from '@lib/simulation/types.ts'
import {
  DEFAULT_SIMULATION_CONFIG,
  INITIAL_SIMULATION_STATE,
} from '@lib/simulation/types.ts'
import { createCourse, updateCourse } from '@lib/course/courseFactory.ts'
import {
  createRacingLine,
  addPoint,
  updatePoint,
  removePoint,
  closeLine,
  updatePointLabel,
  updatePointTangent,
  insertPoint,
} from '@lib/line/pointManager.ts'
import { generateSpline } from '@lib/line/splineCalculator.ts'
import type { CreateCourseInput } from '@lib/course/types.ts'
import type { AddPointInput } from '@lib/line/types.ts'

/** localStorage のキー */
const STORAGE_KEY_SIMULATION_CONFIG = 'circuit-simulator-config'

/** シミュレーション設定をlocalStorageに保存 */
function saveSimulationConfigToStorage(config: SimulationConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_SIMULATION_CONFIG, JSON.stringify({
      lapTime: config.lapTime,
      cameraHeight: config.cameraHeight,
    }))
  } catch {
    // localStorage が使えない場合は無視
  }
}

/** シミュレーション設定をlocalStorageから読み込み */
function loadSimulationConfigFromStorage(): SimulationConfig {
  try {
    const stored = localStorage.getItem(STORAGE_KEY_SIMULATION_CONFIG)
    if (stored) {
      const parsed = JSON.parse(stored)
      return {
        ...DEFAULT_SIMULATION_CONFIG,
        ...(typeof parsed.lapTime === 'number' ? { lapTime: parsed.lapTime } : {}),
        ...(typeof parsed.cameraHeight === 'number' ? { cameraHeight: parsed.cameraHeight } : {}),
      }
    }
  } catch {
    // パース失敗時はデフォルト値を返す
  }
  return DEFAULT_SIMULATION_CONFIG
}

/** 画面状態 */
export type Screen = 'home' | 'course' | 'lineEdit' | 'simulation'

/** モーダル状態 */
export type Modal =
  | 'none'
  | 'homeStrait'
  | 'settings'
  | 'endConfirm'
  | 'pointLabel'
  | 'saveFile'
  | 'authWarning'

/** 編集モード */
export type EditMode = 'select' | 'add'

/** アプリケーション状態 */
interface AppState {
  // 画面状態
  currentScreen: Screen
  currentModal: Modal

  // コースデータ
  course: CourseData | null

  // 走行ラインデータ
  racingLine: RacingLineData | null
  splinePoints: SplinePoint[]

  // 編集モード
  editMode: EditMode
  selectedPointId: string | null

  // シミュレーション
  simulationConfig: SimulationConfig
  simulationState: SimulationState

  // アクション
  setScreen: (screen: Screen) => void
  setModal: (modal: Modal) => void

  // コースアクション
  setCourse: (input: CreateCourseInput) => void
  updateHomeStraitLength: (length: number) => void
  loadCourseData: (course: CourseData, racingLine: RacingLineData | null, simulationConfig?: SimulationConfig) => void
  clearCourse: () => void

  // 走行ラインアクション
  initRacingLine: () => void
  addLinePoint: (input: AddPointInput) => void
  insertLinePoint: (insertIndex: number, x: number, y: number) => void
  updateLinePoint: (pointId: string, x: number, y: number) => void
  removeLinePoint: (pointId: string) => void
  closeRacingLine: () => void
  setPointLabel: (pointId: string, label: string) => void
  setPointTangent: (pointId: string, tangent: TangentHandle | undefined) => void

  // 編集モードアクション
  setEditMode: (mode: EditMode) => void
  setSelectedPoint: (pointId: string | null) => void

  // シミュレーションアクション
  setLapTime: (lapTime: number) => void
  setCameraHeight: (height: number) => void
  updateSimulation: (state: Partial<SimulationState>) => void
  resetSimulation: () => void
}

export const useAppStore = create<AppState>((set, get) => ({
  // 初期状態
  currentScreen: 'home',
  currentModal: 'none',
  course: null,
  racingLine: null,
  splinePoints: [],
  editMode: 'select',
  selectedPointId: null,
  simulationConfig: loadSimulationConfigFromStorage(),
  simulationState: INITIAL_SIMULATION_STATE,

  // 画面遷移
  setScreen: (screen) => set({ currentScreen: screen }),
  setModal: (modal) => set({ currentModal: modal }),

  // コースアクション
  setCourse: (input) => {
    const course = createCourse(input)
    set({
      course,
      racingLine: null,
      splinePoints: [],
      currentScreen: 'course',
      currentModal: 'none',
    })
  },

  updateHomeStraitLength: (length) => {
    const { course } = get()
    if (!course) return

    const updated = updateCourse(course, { homeStraitLength: length })
    set({ course: updated, currentModal: 'none' })
  },

  loadCourseData: (course, racingLine, simulationConfig) => {
    let splinePoints: SplinePoint[] = []
    if (racingLine && racingLine.points.length >= 2) {
      splinePoints = generateSpline(racingLine.points, racingLine.isClosed)
    }
    // シミュレーション設定が渡された場合は適用
    const newSimConfig = simulationConfig ?? get().simulationConfig
    set({
      course,
      racingLine,
      splinePoints,
      simulationConfig: newSimConfig,
      currentScreen: 'course',
      currentModal: 'none',
    })
    // localStorageに保存
    saveSimulationConfigToStorage(newSimConfig)
  },

  clearCourse: () => {
    set({
      course: null,
      racingLine: null,
      splinePoints: [],
      currentScreen: 'home',
    })
  },

  // 走行ラインアクション
  initRacingLine: () => {
    const { course } = get()
    if (!course) return

    const racingLine = createRacingLine(course.id)
    set({ racingLine, splinePoints: [] })
  },

  addLinePoint: (input) => {
    const { course, racingLine } = get()
    if (!course) return

    let line = racingLine
    if (!line) {
      line = createRacingLine(course.id)
    }

    const updated = addPoint(line, input)
    const splinePoints =
      updated.points.length >= 2
        ? generateSpline(updated.points, updated.isClosed)
        : []

    set({ racingLine: updated, splinePoints })
  },

  insertLinePoint: (insertIndex, x, y) => {
    const { racingLine } = get()
    if (!racingLine) return

    const updated = insertPoint(racingLine, insertIndex, x, y)
    const splinePoints = generateSpline(updated.points, updated.isClosed)
    set({ racingLine: updated, splinePoints })
  },

  updateLinePoint: (pointId, x, y) => {
    const { racingLine } = get()
    if (!racingLine) return

    const updated = updatePoint(racingLine, pointId, { x, y })
    const splinePoints = generateSpline(updated.points, updated.isClosed)
    set({ racingLine: updated, splinePoints })
  },

  removeLinePoint: (pointId) => {
    const { racingLine } = get()
    if (!racingLine) return

    const updated = removePoint(racingLine, pointId)
    const splinePoints =
      updated.points.length >= 2
        ? generateSpline(updated.points, updated.isClosed)
        : []
    set({ racingLine: updated, splinePoints, selectedPointId: null })
  },

  closeRacingLine: () => {
    const { racingLine } = get()
    if (!racingLine || racingLine.points.length < 2) return

    const updated = closeLine(racingLine)
    const splinePoints = generateSpline(updated.points, true)
    set({ racingLine: updated, splinePoints, editMode: 'select' })
  },

  setPointLabel: (pointId, label) => {
    const { racingLine } = get()
    if (!racingLine) return

    const updated = updatePointLabel(racingLine, pointId, label)
    set({ racingLine: updated, currentModal: 'none' })
  },

  setPointTangent: (pointId, tangent) => {
    const { racingLine } = get()
    if (!racingLine) return

    const updated = updatePointTangent(racingLine, pointId, tangent)
    const splinePoints = generateSpline(updated.points, updated.isClosed)
    set({ racingLine: updated, splinePoints })
  },

  // 編集モードアクション
  setEditMode: (mode) => set({ editMode: mode, selectedPointId: null }),
  setSelectedPoint: (pointId) => set({ selectedPointId: pointId }),

  // シミュレーションアクション
  setLapTime: (lapTime) => {
    const newConfig = { ...get().simulationConfig, lapTime }
    set({ simulationConfig: newConfig })
    saveSimulationConfigToStorage(newConfig)
  },

  setCameraHeight: (cameraHeight) => {
    const newConfig = { ...get().simulationConfig, cameraHeight }
    set({ simulationConfig: newConfig })
    saveSimulationConfigToStorage(newConfig)
  },

  updateSimulation: (state) => {
    set({ simulationState: { ...get().simulationState, ...state } })
  },

  resetSimulation: () => {
    set({ simulationState: INITIAL_SIMULATION_STATE })
  },
}))
