/**
 * 走行ライン編集ページ
 * REQ-LINE-001 ~ REQ-LINE-013 に対応
 */

import { useAppStore } from '../store/useAppStore.ts'
import { Button } from '../components/Button.tsx'
import { Modal } from '../components/Modal.tsx'
import { findNearestPoint, findInsertPosition } from '@lib/line/pointManager.ts'
import { calculateAutoTangentAngle } from '@lib/line/splineCalculator.ts'
import {
  exportCourseToFile,
  getCurrentFileHandle,
} from '@lib/course/fileIO.ts'
import { useState, useRef, useCallback, useEffect } from 'react'
import { useAuth, saveFile } from '../hooks/useAuth.ts'

export function LineEditPage() {
  const { user, isLoggedIn, login, logout } = useAuth()
  const {
    course,
    racingLine,
    splinePoints,
    editMode,
    selectedPointId,
    currentModal,
    simulationConfig,
    setScreen,
    setModal,
    setEditMode,
    setSelectedPoint,
    addLinePoint,
    insertLinePoint,
    updateLinePoint,
    removeLinePoint,
    closeRacingLine,
    setPointLabel,
    setPointTangent,
    clearCourse,
  } = useAppStore()

  const canvasRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [draggingTangent, setDraggingTangent] = useState<'out' | 'in' | null>(null)
  const justDraggedRef = useRef(false) // ドラッグ直後のクリックを無視するためのフラグ
  const [labelInput, setLabelInput] = useState('')
  const [saveFileName, setSaveFileName] = useState('')
  const [saveWarning, setSaveWarning] = useState<string | null>(null)
  const [pendingAuthAction, setPendingAuthAction] = useState<'login' | 'logout' | null>(null)

  // ズーム関連の状態
  const [zoomLevel, setZoomLevel] = useState(1) // 1 = 100%
  const [zoomMode, setZoomMode] = useState<'none' | 'in' | 'out'>('none')
  const [viewOffset, setViewOffset] = useState({ x: 0, y: 0 })

  // 接線ハンドルのデフォルト長さ
  const TANGENT_HANDLE_LENGTH = 50

  if (!course) {
    return null
  }

  const getCanvasCoordinates = useCallback(
    (e: React.MouseEvent) => {
      if (!canvasRef.current || !containerRef.current) return null

      const containerRect = containerRef.current.getBoundingClientRect()
      const canvasRect = canvasRef.current.getBoundingClientRect()

      // クリック位置（コンテナ内の相対位置）
      const clickX = e.clientX - containerRect.left
      const clickY = e.clientY - containerRect.top

      // 元画像のサイズに対するスケールを計算（ズーム適用後のキャンバスサイズから）
      const baseWidth = canvasRect.width / zoomLevel
      const baseHeight = canvasRect.height / zoomLevel

      // クリック位置を画像座標に変換
      const x = (clickX / zoomLevel + viewOffset.x) * (course.imageWidth / baseWidth)
      const y = (clickY / zoomLevel + viewOffset.y) * (course.imageHeight / baseHeight)

      return { x, y }
    },
    [course.imageWidth, course.imageHeight, zoomLevel, viewOffset]
  )

  // ズーム処理
  const handleZoom = useCallback(
    (e: React.MouseEvent, direction: 'in' | 'out') => {
      if (!containerRef.current || !canvasRef.current) return

      const containerRect = containerRef.current.getBoundingClientRect()
      const canvasRect = canvasRef.current.getBoundingClientRect()

      // クリック位置（コンテナ内の相対位置）
      const clickX = e.clientX - containerRect.left
      const clickY = e.clientY - containerRect.top

      // 現在のズームレベル
      const currentZoom = zoomLevel
      let newZoom: number

      if (direction === 'in') {
        newZoom = Math.min(currentZoom + 0.25, 4) // 最大400%
      } else {
        newZoom = Math.max(currentZoom - 0.25, 1) // 最小100%
      }

      if (newZoom === currentZoom) return

      // ズームの中心点を計算してオフセットを調整
      const zoomRatio = newZoom / currentZoom

      // クリック位置を中心にズーム
      const newOffsetX = (viewOffset.x + clickX / currentZoom) * zoomRatio - clickX / newZoom
      const newOffsetY = (viewOffset.y + clickY / currentZoom) * zoomRatio - clickY / newZoom

      // オフセットの境界チェック
      const maxOffsetX = Math.max(0, (canvasRect.width * newZoom - containerRect.width) / newZoom)
      const maxOffsetY = Math.max(0, (canvasRect.height * newZoom - containerRect.height) / newZoom)

      setZoomLevel(newZoom)
      setViewOffset({
        x: Math.max(0, Math.min(newOffsetX, maxOffsetX)),
        y: Math.max(0, Math.min(newOffsetY, maxOffsetY)),
      })
    },
    [zoomLevel, viewOffset]
  )

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent) => {
      // ドラッグ直後のクリックは無視
      if (justDraggedRef.current) {
        justDraggedRef.current = false
        return
      }

      // ズームモードの場合はズーム処理
      if (zoomMode === 'in') {
        handleZoom(e, 'in')
        return
      }
      if (zoomMode === 'out') {
        handleZoom(e, 'out')
        return
      }

      const coords = getCanvasCoordinates(e)
      if (!coords) return

      if (editMode === 'add') {
        // ループが閉じている場合、スプライン上をクリックしてポイントを挿入
        if (racingLine?.isClosed && splinePoints.length > 0) {
          const insertPos = findInsertPosition(
            splinePoints,
            racingLine.points,
            coords.x,
            coords.y,
            20
          )
          if (insertPos) {
            insertLinePoint(insertPos.insertIndex, insertPos.x, insertPos.y)
          }
          return
        }

        // ループが閉じていない場合、最初のポイントをクリックしたらループを閉じる
        if (racingLine && racingLine.points.length >= 2 && !racingLine.isClosed) {
          const firstPoint = racingLine.points[0]
          const dx = firstPoint.x - coords.x
          const dy = firstPoint.y - coords.y
          const distance = Math.sqrt(dx * dx + dy * dy)

          if (distance < 20) {
            closeRacingLine()
            return
          }
        }

        // 新しいポイントを追加（ループが閉じていない場合のみ）
        if (!racingLine?.isClosed) {
          addLinePoint({ x: coords.x, y: coords.y })
        }
      } else {
        // 選択モード: ポイントを選択
        if (racingLine) {
          const nearest = findNearestPoint(racingLine, coords.x, coords.y, 20)
          setSelectedPoint(nearest?.id ?? null)
        }
      }
    },
    [
      editMode,
      racingLine,
      splinePoints,
      getCanvasCoordinates,
      addLinePoint,
      insertLinePoint,
      closeRacingLine,
      setSelectedPoint,
      zoomMode,
      handleZoom,
    ]
  )

  // 接線ハンドルの位置を計算（両側）
  const getTangentHandlePositions = useCallback(
    (point: { x: number; y: number; tangent?: { outLength: number; inLength: number; angle: number } }) => {
      const tangent = point.tangent
      const angle = tangent?.angle ?? 0
      const outLength = tangent?.outLength ?? TANGENT_HANDLE_LENGTH
      const inLength = tangent?.inLength ?? TANGENT_HANDLE_LENGTH

      return {
        out: {
          x: point.x + Math.cos(angle) * outLength,
          y: point.y + Math.sin(angle) * outLength,
        },
        in: {
          x: point.x + Math.cos(angle + Math.PI) * inLength,
          y: point.y + Math.sin(angle + Math.PI) * inLength,
        },
      }
    },
    [TANGENT_HANDLE_LENGTH]
  )

  // 接線ハンドルがクリックされたかチェック（どちらのハンドルかも返す）
  const getNearTangentHandle = useCallback(
    (
      coords: { x: number; y: number },
      point: { x: number; y: number; tangent?: { outLength: number; inLength: number; angle: number } }
    ): 'out' | 'in' | null => {
      const handles = getTangentHandlePositions(point)

      const dxOut = coords.x - handles.out.x
      const dyOut = coords.y - handles.out.y
      if (Math.sqrt(dxOut * dxOut + dyOut * dyOut) < 15) {
        return 'out'
      }

      const dxIn = coords.x - handles.in.x
      const dyIn = coords.y - handles.in.y
      if (Math.sqrt(dxIn * dxIn + dyIn * dyIn) < 15) {
        return 'in'
      }

      return null
    },
    [getTangentHandlePositions]
  )

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (editMode !== 'select' || !selectedPointId) return

      const coords = getCanvasCoordinates(e)
      if (!coords || !racingLine) return

      const pointIndex = racingLine.points.findIndex((p) => p.id === selectedPointId)
      if (pointIndex === -1) return
      const selectedPoint = racingLine.points[pointIndex]

      // 表示用の接線を計算（自動角度を含む）
      const autoAngle = !selectedPoint.tangent
        ? calculateAutoTangentAngle(racingLine.points, pointIndex, racingLine.isClosed)
        : 0
      const displayTangent = selectedPoint.tangent ?? {
        outLength: TANGENT_HANDLE_LENGTH,
        inLength: TANGENT_HANDLE_LENGTH,
        angle: autoAngle,
      }

      // 接線ハンドルをクリックしたかチェック（表示用の接線を使用）
      const handleType = getNearTangentHandle(coords, { ...selectedPoint, tangent: displayTangent })
      if (handleType) {
        // まだカスタム接線がない場合、自動接線角度で初期化
        if (!selectedPoint.tangent) {
          setPointTangent(selectedPointId, {
            outLength: TANGENT_HANDLE_LENGTH,
            inLength: TANGENT_HANDLE_LENGTH,
            angle: autoAngle,
          })
        }
        setDraggingTangent(handleType)
        return
      }

      const nearest = findNearestPoint(racingLine, coords.x, coords.y, 20)
      if (nearest?.id === selectedPointId) {
        setIsDragging(true)
      }
    },
    [editMode, selectedPointId, racingLine, getCanvasCoordinates, getNearTangentHandle, setPointTangent, TANGENT_HANDLE_LENGTH]
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!selectedPointId) return

      const coords = getCanvasCoordinates(e)
      if (!coords || !racingLine) return

      // 接線ハンドルをドラッグ中
      if (draggingTangent) {
        const selectedPoint = racingLine.points.find((p) => p.id === selectedPointId)
        if (!selectedPoint || !selectedPoint.tangent) return

        // ドラッグ位置から接線の角度と長さを計算
        const dx = coords.x - selectedPoint.x
        const dy = coords.y - selectedPoint.y
        const dragAngle = Math.atan2(dy, dx)
        const dragLength = Math.max(20, Math.sqrt(dx * dx + dy * dy)) // 最小長さ20

        if (draggingTangent === 'out') {
          // 出口側ハンドル: 角度と出口側長さを更新
          setPointTangent(selectedPointId, {
            ...selectedPoint.tangent,
            angle: dragAngle,
            outLength: dragLength,
          })
        } else {
          // 入口側ハンドル: 角度（反転）と入口側長さを更新
          // ドラッグ角度から180度戻して出口方向の角度にする
          setPointTangent(selectedPointId, {
            ...selectedPoint.tangent,
            angle: dragAngle + Math.PI,
            inLength: dragLength,
          })
        }
        return
      }

      // ポイントをドラッグ中
      if (isDragging) {
        updateLinePoint(selectedPointId, coords.x, coords.y)
      }
    },
    [isDragging, draggingTangent, selectedPointId, racingLine, getCanvasCoordinates, updateLinePoint, setPointTangent]
  )

  const handleMouseUp = useCallback(() => {
    // ドラッグしていた場合、クリックイベントを無視するフラグを立てる
    if (isDragging || draggingTangent) {
      justDraggedRef.current = true
    }
    setIsDragging(false)
    setDraggingTangent(null)
  }, [isDragging, draggingTangent])

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if (editMode !== 'select' || !racingLine) return

      const coords = getCanvasCoordinates(e)
      if (!coords) return

      const nearest = findNearestPoint(racingLine, coords.x, coords.y, 20)
      if (nearest) {
        setSelectedPoint(nearest.id)
        setLabelInput(nearest.label ?? '')
        setModal('pointLabel')
      }
    },
    [editMode, racingLine, getCanvasCoordinates, setSelectedPoint, setModal]
  )

  const handleOpenSaveModal = () => {
    setSaveFileName(course.name)
    setSaveWarning(null)
    setModal('saveFile')
  }

  const handleSave = async () => {
    if (!saveFileName.trim()) {
      setSaveWarning('ファイル名を入力してください')
      return
    }

    const updatedCourse = { ...course, name: saveFileName }

    // ローカルに保存（File System Access APIを使用）
    const hasFileHandle = getCurrentFileHandle() !== null
    await exportCourseToFile(updatedCourse, racingLine, simulationConfig, !hasFileHandle)

    setModal('none')
  }

  const handleSaveToServer = async () => {
    if (!saveFileName.trim()) {
      setSaveWarning('ファイル名を入力してください')
      return
    }

    const updatedCourse = { ...course, name: saveFileName }

    try {
      await saveFile(saveFileName, { course: updatedCourse, racingLine, simulationConfig })
      alert('サーバーに保存しました')
      setModal('none')
    } catch (err) {
      console.error('Save to server failed:', err)
      alert('サーバーへの保存に失敗しました')
    }
  }

  const handleBack = () => {
    setScreen('course')
  }

  const handleDeletePoint = () => {
    if (selectedPointId) {
      removeLinePoint(selectedPointId)
    }
  }

  const handleSetLabel = () => {
    if (selectedPointId) {
      setPointLabel(selectedPointId, labelInput)
    }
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

  // キーボードショートカット
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedPointId && currentModal === 'none') {
          e.preventDefault()
          removeLinePoint(selectedPointId)
        }
      }
      if (e.key === 'Escape') {
        setSelectedPoint(null)
        setEditMode('select')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedPointId, currentModal, removeLinePoint, setSelectedPoint, setEditMode])

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      {/* ヘッダー */}
      <header className="bg-white shadow-sm p-4">
        <div className="flex items-center justify-between max-w-6xl mx-auto">
          <div className="flex items-center gap-4">
            <Button variant="secondary" onClick={handleBack}>
              戻る
            </Button>
            <h1 className="text-xl font-bold text-gray-800">
              走行ライン編集
            </h1>
          </div>
          <div className="flex items-center gap-4">
            <Button onClick={handleOpenSaveModal}>保存</Button>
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

      {/* ツールバー */}
      <div className="bg-white border-b p-2">
        <div className="flex items-center gap-4 max-w-6xl mx-auto">
          <div className="flex gap-2">
            <Button
              variant={editMode === 'select' && zoomMode === 'none' ? 'primary' : 'secondary'}
              onClick={() => { setEditMode('select'); setZoomMode('none') }}
            >
              選択
            </Button>
            <Button
              variant={editMode === 'add' && zoomMode === 'none' ? 'primary' : 'secondary'}
              onClick={() => { setEditMode('add'); setZoomMode('none') }}
            >
              ポイント追加
            </Button>
          </div>

          <div className="flex gap-2 ml-4 border-l pl-4">
            <Button
              variant={zoomMode === 'in' ? 'primary' : 'secondary'}
              onClick={() => setZoomMode(zoomMode === 'in' ? 'none' : 'in')}
            >
              拡大
            </Button>
            <Button
              variant={zoomMode === 'out' ? 'primary' : 'secondary'}
              onClick={() => setZoomMode(zoomMode === 'out' ? 'none' : 'out')}
              disabled={zoomLevel <= 1}
            >
              縮小
            </Button>
            {zoomLevel > 1 && (
              <span className="text-sm text-gray-500 self-center">
                {Math.round(zoomLevel * 100)}%
              </span>
            )}
          </div>

          {selectedPointId && (
            <div className="flex gap-2 ml-4 border-l pl-4">
              <Button variant="secondary" onClick={() => setModal('pointLabel')}>
                ラベル設定
              </Button>
              <Button
                variant="secondary"
                onClick={() => setPointTangent(selectedPointId, undefined)}
              >
                接線リセット
              </Button>
              <Button variant="danger" onClick={handleDeletePoint}>
                削除
              </Button>
            </div>
          )}

          <div className="ml-auto text-sm text-gray-500">
            {racingLine
              ? `${racingLine.points.length}ポイント${racingLine.isClosed ? '（閉）' : ''}`
              : '0ポイント'}
          </div>
        </div>
      </div>

      {/* 編集キャンバス */}
      <main className="flex-1 p-4 overflow-auto">
        <div className="max-w-6xl mx-auto">
          <div
            ref={containerRef}
            className="relative bg-white rounded-lg shadow-lg overflow-hidden"
            style={{
              cursor: zoomMode === 'in' ? 'zoom-in' : zoomMode === 'out' ? 'zoom-out' : 'crosshair',
            }}
            onClick={handleCanvasClick}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onDoubleClick={handleDoubleClick}
          >
            <div
              ref={canvasRef}
              style={{
                transform: `scale(${zoomLevel}) translate(${-viewOffset.x}px, ${-viewOffset.y}px)`,
                transformOrigin: 'top left',
              }}
            >
              <img
                src={course.imageData}
                alt={course.name}
                className="w-full h-auto pointer-events-none select-none"
                draggable={false}
              />

            {/* SVGオーバーレイ */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox={`0 0 ${course.imageWidth} ${course.imageHeight}`}
              preserveAspectRatio="xMidYMid meet"
            >
              {/* スプライン曲線 */}
              {splinePoints.length > 0 && (
                <path
                  d={`M ${splinePoints.map((p) => `${p.x},${p.y}`).join(' L ')}`}
                  fill="none"
                  stroke="rgba(255, 0, 0, 0.7)"
                  strokeWidth="3"
                />
              )}

              {/* ポイントマーカー */}
              {racingLine?.points.map((point, idx) => {
                const isSelected = point.id === selectedPointId
                // 全ポイントで自動角度を計算してハンドル位置を決定
                const autoAngle = !point.tangent
                  ? calculateAutoTangentAngle(racingLine.points, idx, racingLine.isClosed)
                  : 0
                const displayTangent = point.tangent ?? {
                  outLength: TANGENT_HANDLE_LENGTH,
                  inLength: TANGENT_HANDLE_LENGTH,
                  angle: autoAngle,
                }
                const handlePositions = getTangentHandlePositions({ ...point, tangent: displayTangent })

                // 選択状態による色の設定
                const lineColor = isSelected ? '#22c55e' : 'rgba(34, 197, 94, 0.3)'
                const outHandleColor = isSelected ? '#22c55e' : 'rgba(34, 197, 94, 0.4)'
                const inHandleColor = isSelected ? '#16a34a' : 'rgba(22, 163, 74, 0.4)'
                const handleStrokeColor = isSelected ? 'white' : 'rgba(255, 255, 255, 0.5)'

                return (
                  <g key={point.id}>
                    {/* 接線ハンドル（全ポイントで表示、非選択時は薄く） */}
                    <>
                      {/* 両側を貫く線（1本の直線として描画） */}
                      <line
                        x1={handlePositions.in.x}
                        y1={handlePositions.in.y}
                        x2={handlePositions.out.x}
                        y2={handlePositions.out.y}
                        stroke={lineColor}
                        strokeWidth="2"
                        strokeDasharray="4,4"
                      />
                      {/* 出口側ハンドル（ドラッグ用の円） */}
                      <circle
                        cx={handlePositions.out.x}
                        cy={handlePositions.out.y}
                        r={isSelected ? 8 : 6}
                        fill={outHandleColor}
                        stroke={handleStrokeColor}
                        strokeWidth="2"
                        style={{ cursor: isSelected ? 'grab' : 'default' }}
                      />
                      {/* 入口側ハンドル（ドラッグ用の円） */}
                      <circle
                        cx={handlePositions.in.x}
                        cy={handlePositions.in.y}
                        r={isSelected ? 8 : 6}
                        fill={inHandleColor}
                        stroke={handleStrokeColor}
                        strokeWidth="2"
                        style={{ cursor: isSelected ? 'grab' : 'default' }}
                      />
                    </>

                    {/* ポイント本体 */}
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={isSelected ? 12 : 10}
                      fill={isSelected ? '#fbbf24' : 'white'}
                      stroke={isSelected ? '#f59e0b' : 'red'}
                      strokeWidth="3"
                    />
                    <text
                      x={point.x}
                      y={point.y + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fill={isSelected ? '#000' : 'red'}
                      fontWeight="bold"
                    >
                      {point.number}
                    </text>
                    {/* ラベル表示 */}
                    {point.label && (
                      <text
                        x={point.x}
                        y={point.y - 16}
                        textAnchor="middle"
                        fontSize="12"
                        fill="#333"
                        fontWeight="bold"
                        className="pointer-events-none"
                      >
                        {point.label}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
            </div>
          </div>

          {/* ヘルプテキスト */}
          <div className="mt-4 text-sm text-gray-500">
            {zoomMode === 'in' ? (
              <p>画像上をクリックすると、その位置を中心に25%拡大します。</p>
            ) : zoomMode === 'out' ? (
              <p>画像上をクリックすると、その位置を中心に25%縮小します。</p>
            ) : editMode === 'add' ? (
              racingLine?.isClosed ? (
                <p>
                  走行ライン上をクリックすると、その位置にポイントを挿入できます。
                  ポイント番号は自動的に振り直されます。
                </p>
              ) : (
                <p>
                  画像上をクリックしてポイントを追加します。
                  最初のポイントをクリックするとループが閉じます。
                </p>
              )
            ) : (
              <p>
                ポイントをクリックして選択、ドラッグして移動できます。
                ダブルクリックでラベルを設定。選択時の緑のハンドルをドラッグして接線方向を調整できます。
              </p>
            )}
          </div>
        </div>
      </main>

      {/* ラベル設定モーダル */}
      <Modal
        isOpen={currentModal === 'pointLabel'}
        onClose={() => setModal('none')}
        title="ポイントラベル設定"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              ラベル（例：ヘアピン、シケイン）
            </label>
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
              placeholder="ポイント名"
            />
          </div>
          <div className="flex gap-3">
            <Button onClick={handleSetLabel} className="flex-1">
              設定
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

      {/* 保存ファイル名設定モーダル */}
      <Modal
        isOpen={currentModal === 'saveFile'}
        onClose={() => setModal('none')}
        title="ファイル保存"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              ファイル名
            </label>
            <div className="flex items-center">
              <input
                type="text"
                value={saveFileName}
                onChange={(e) => {
                  setSaveFileName(e.target.value)
                  setSaveWarning(null)
                }}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-l-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
                placeholder="ファイル名"
              />
              <span className="px-3 py-2 bg-gray-100 border border-l-0 border-gray-300 rounded-r-lg text-gray-500">
                .json
              </span>
            </div>
          </div>
          {saveWarning && (
            <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-yellow-800 text-sm">
              {saveWarning}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <div className="flex gap-3">
              <Button onClick={handleSave} className="flex-1">
                ローカルに保存
              </Button>
              {isLoggedIn && (
                <Button onClick={handleSaveToServer} className="flex-1">
                  サーバーに保存
                </Button>
              )}
            </div>
            <Button
              variant="secondary"
              onClick={() => setModal('none')}
              className="w-full"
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
