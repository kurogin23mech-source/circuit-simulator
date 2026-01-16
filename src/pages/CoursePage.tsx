/**
 * コースページ
 * REQ-COURSE-001 ~ REQ-COURSE-006 に対応
 */

import { useAppStore } from '../store/useAppStore.ts'
import { Button } from '../components/Button.tsx'
import { Modal } from '../components/Modal.tsx'
import { exportCourseToFile } from '@lib/course/fileIO.ts'
import { useState } from 'react'
import { useAuth, saveFile } from '../hooks/useAuth.ts'

export function CoursePage() {
  const { user, isLoggedIn, login, logout } = useAuth()
  const {
    course,
    racingLine,
    splinePoints,
    currentModal,
    simulationConfig,
    setModal,
    setScreen,
    updateHomeStraitLength,
    setLapTime: setStoreLapTime,
    setCameraHeight: setStoreCameraHeight,
    clearCourse,
  } = useAppStore()

  const [newHomeStraitLength, setNewHomeStraitLength] = useState(
    course?.homeStraitLength.toString() ?? '300'
  )
  const [lapTime, setLapTime] = useState(simulationConfig.lapTime.toString())
  const [cameraHeight, setCameraHeight] = useState(simulationConfig.cameraHeight.toString())
  const [pendingAuthAction, setPendingAuthAction] = useState<'login' | 'logout' | null>(null)

  if (!course) {
    return null
  }

  const handleEditLine = () => {
    setScreen('lineEdit')
  }

  const handleStartSimulation = () => {
    if (!racingLine || !racingLine.isClosed) {
      alert('シミュレーションを開始するには、走行ラインを閉じる必要があります。')
      return
    }
    setScreen('simulation')
  }

  const handleSaveSettings = () => {
    const length = parseFloat(newHomeStraitLength)
    if (isNaN(length) || length <= 0) {
      alert('ホームストレート長は正の数値を入力してください')
      return
    }

    const time = parseFloat(lapTime)
    if (isNaN(time) || time <= 0) {
      alert('周回タイムは正の数値を入力してください')
      return
    }

    const height = parseFloat(cameraHeight)
    if (isNaN(height) || height <= 0) {
      alert('目線の高さは正の数値を入力してください')
      return
    }

    updateHomeStraitLength(length)
    setStoreLapTime(time)
    setStoreCameraHeight(height)
    setModal('none')
  }

  const handleSave = async () => {
    await exportCourseToFile(course, racingLine, simulationConfig)
  }

  const handleSaveToServer = async () => {
    try {
      await saveFile(course.name, { course, racingLine, simulationConfig })
      alert('サーバーに保存しました')
    } catch (err) {
      console.error('Save to server failed:', err)
      alert('サーバーへの保存に失敗しました')
    }
  }

  const handleBack = () => {
    clearCourse()
  }

  const handleAuthAction = (action: 'login' | 'logout') => {
    setPendingAuthAction(action)
    setModal('authWarning')
  }

  const handleConfirmAuth = async () => {
    setModal('none')
    if (pendingAuthAction === 'login') {
      await login()
    } else if (pendingAuthAction === 'logout') {
      await logout()
      clearCourse()
    }
    setPendingAuthAction(null)
  }

  const handleCancelAuth = () => {
    setModal('none')
    setPendingAuthAction(null)
  }

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      {/* ヘッダー */}
      <header className="bg-white shadow-sm p-4">
        <div className="flex items-center justify-between max-w-6xl mx-auto">
          <div className="flex items-center gap-4">
            <Button variant="secondary" onClick={handleBack}>
              戻る
            </Button>
            <h1 className="text-xl font-bold text-gray-800">{course.name}</h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex gap-2">
              <Button variant="secondary" onClick={handleSave}>
                保存
              </Button>
              {isLoggedIn && (
                <Button onClick={handleSaveToServer}>
                  サーバーに保存
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2 border-l pl-4">
              {isLoggedIn ? (
                <>
                  <span className="text-sm text-gray-600">{user?.displayName || user?.email}</span>
                  <Button variant="secondary" onClick={() => handleAuthAction('logout')}>
                    ログアウト
                  </Button>
                </>
              ) : (
                <Button onClick={() => handleAuthAction('login')}>
                  ログイン
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="flex-1 p-4">
        <div className="max-w-6xl mx-auto">
          {/* コース画像 */}
          <div className="bg-white rounded-lg shadow-lg p-4 mb-4 overflow-hidden">
            <div className="relative">
              <img
                src={course.imageData}
                alt={course.name}
                className="w-full h-auto"
              />
              {/* スプライン曲線のオーバーレイ */}
              {splinePoints.length > 0 && (
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox={`0 0 ${course.imageWidth} ${course.imageHeight}`}
                  preserveAspectRatio="xMidYMid meet"
                >
                  <path
                    d={`M ${splinePoints.map((p) => `${p.x},${p.y}`).join(' L ')}`}
                    fill="none"
                    stroke="rgba(255, 0, 0, 0.7)"
                    strokeWidth="3"
                  />
                  {/* ポイントマーカー */}
                  {racingLine?.points.map((point) => (
                    <g key={point.id}>
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r="8"
                        fill="white"
                        stroke="red"
                        strokeWidth="2"
                      />
                      <text
                        x={point.x}
                        y={point.y + 4}
                        textAnchor="middle"
                        fontSize="10"
                        fill="red"
                        fontWeight="bold"
                      >
                        {point.number}
                      </text>
                    </g>
                  ))}
                </svg>
              )}
            </div>
          </div>

          {/* アクションボタン */}
          <div className="flex flex-wrap gap-4">
            <Button onClick={handleEditLine}>ライン取り編集</Button>
            <Button
              onClick={handleStartSimulation}
              disabled={!racingLine?.isClosed}
            >
              走行シミュレーション
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setNewHomeStraitLength(course.homeStraitLength.toString())
                setLapTime(simulationConfig.lapTime.toString())
                setCameraHeight(simulationConfig.cameraHeight.toString())
                setModal('settings')
              }}
            >
              設定
            </Button>
          </div>

          {/* 情報パネル */}
          <div className="mt-4 bg-white rounded-lg shadow p-4">
            <h2 className="font-bold text-gray-800 mb-2">コース情報</h2>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <dt className="text-gray-500">ホームストレート長</dt>
              <dd className="text-gray-800">{course.homeStraitLength}m</dd>
              <dt className="text-gray-500">スケール</dt>
              <dd className="text-gray-800">
                {course.scale.toFixed(2)} px/m
              </dd>
              <dt className="text-gray-500">走行ライン</dt>
              <dd className="text-gray-800">
                {racingLine
                  ? `${racingLine.points.length}ポイント${racingLine.isClosed ? '（閉）' : '（開）'}`
                  : '未設定'}
              </dd>
              <dt className="text-gray-500">周回タイム</dt>
              <dd className="text-gray-800">{simulationConfig.lapTime}秒</dd>
              <dt className="text-gray-500">目線の高さ</dt>
              <dd className="text-gray-800">{simulationConfig.cameraHeight}m</dd>
            </dl>
          </div>
        </div>
      </main>

      {/* 設定モーダル */}
      <Modal
        isOpen={currentModal === 'settings'}
        onClose={() => setModal('none')}
        title="設定"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              ホームストレートの長さ（メートル）
            </label>
            <input
              type="number"
              value={newHomeStraitLength}
              onChange={(e) => setNewHomeStraitLength(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
              min="1"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              周回タイム（秒）
            </label>
            <input
              type="number"
              value={lapTime}
              onChange={(e) => setLapTime(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
              min="1"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              目線の高さ（メートル）
            </label>
            <input
              type="number"
              value={cameraHeight}
              onChange={(e) => setCameraHeight(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
              min="0.1"
              step="0.1"
            />
            <p className="mt-1 text-xs text-gray-500">
              ドライバー視点: 約1.0m、バイク視点: 約1.2m
            </p>
          </div>
          <div className="flex gap-3">
            <Button onClick={handleSaveSettings} className="flex-1">
              保存
            </Button>
            <Button
              variant="secondary"
              onClick={() => setModal('none')}
              className="flex-1"
            >
              キャンセル
            </Button>
          </div>
        </div>
      </Modal>

      {/* 認証警告モーダル */}
      <Modal
        isOpen={currentModal === 'authWarning'}
        onClose={handleCancelAuth}
        title="確認"
      >
        <div className="space-y-4">
          <p className="text-gray-700">
            {pendingAuthAction === 'logout'
              ? '現在作業中のデータが失われます。ログアウトする前に保存してください。'
              : '現在作業中のデータが失われる可能性があります。続行しますか？'}
          </p>
          <div className="flex gap-3">
            <Button
              variant="danger"
              onClick={handleConfirmAuth}
              className="flex-1"
            >
              {pendingAuthAction === 'logout' ? 'ログアウト' : 'ログイン'}
            </Button>
            <Button
              variant="secondary"
              onClick={handleCancelAuth}
              className="flex-1"
            >
              キャンセル
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
