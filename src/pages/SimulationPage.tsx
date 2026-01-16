/**
 * シミュレーションページ
 * REQ-SIM-001 ~ REQ-SIM-011 に対応
 * WebXR VRモード対応
 */

import { useAppStore } from '../store/useAppStore.ts'
import { Button } from '../components/Button.tsx'
import { Modal } from '../components/Modal.tsx'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { useRef, useEffect, useMemo, useState, useCallback } from 'react'
import * as THREE from 'three'
import {
  XR,
  XROrigin,
  createXRStore,
  useXR,
  useXRInputSourceState,
} from '@react-three/xr'
import {
  getPositionAtDistance,
  getDirectionAtDistance,
  calculateTotalDistance,
  getCurvatureAtDistance,
} from '@lib/line/splineCalculator.ts'

// XRストアを作成
const xrStore = createXRStore()

// 最大バンク角（度）
const MAX_BANK_ANGLE_DEG = 35
const MAX_BANK_ANGLE_RAD = (MAX_BANK_ANGLE_DEG * Math.PI) / 180

// VR用のカメラリセットオフセットを管理するためのグローバル参照
const vrRotationOffsetRef = { current: 0 }
const currentDirectionRef = { current: 0 }

// XROriginのrefをグローバルで管理（useFrame内からアクセスするため）
const xrOriginRef = { current: null as THREE.Group | null }

function SimulationScene() {
  const {
    course,
    splinePoints,
    simulationConfig,
    simulationState,
    updateSimulation,
  } = useAppStore()

  const { camera, gl } = useThree()
  const lastTimeRef = useRef(0)
  const currentBankAngleRef = useRef(0) // スムーズなバンク角遷移用
  const xrSession = useXR((state) => state.session)

  // コース画像をテクスチャとして読み込み
  const texture = useTexture(course?.imageData ?? '')

  // テクスチャの解像度を最大化
  useMemo(() => {
    if (texture) {
      texture.minFilter = THREE.LinearFilter
      texture.magFilter = THREE.LinearFilter
      // レンダラーがサポートする最大異方性を使用
      const maxAnisotropy = gl.capabilities.getMaxAnisotropy()
      texture.anisotropy = maxAnisotropy
      texture.generateMipmaps = false // ミップマップを無効化して解像度を維持
      texture.needsUpdate = true
    }
  }, [texture, gl])

  // 地面のサイズを計算
  const groundSize = useMemo(() => {
    if (!course) return { width: 100, height: 100 }
    // スケールを使用してメートル単位に変換
    return {
      width: course.imageWidth / course.scale,
      height: course.imageHeight / course.scale,
    }
  }, [course])

  // アニメーションループ
  useFrame((state) => {
    if (!simulationState.isRunning || splinePoints.length === 0 || !course)
      return

    const currentTime = state.clock.elapsedTime
    let deltaTime = currentTime - lastTimeRef.current
    lastTimeRef.current = currentTime

    // リスタート時や一時停止からの復帰時に大きなdeltaTimeを防ぐ
    if (deltaTime > 0.1) {
      deltaTime = 0.016 // 約60fpsの1フレーム分に制限
    }

    // 距離を更新
    const totalDistance = calculateTotalDistance(splinePoints)
    const speed = totalDistance / simulationConfig.lapTime
    const newDistance =
      (simulationState.currentDistance + speed * deltaTime) % totalDistance

    // 位置と方向を取得
    const position = getPositionAtDistance(splinePoints, newDistance)
    const direction = getDirectionAtDistance(splinePoints, newDistance)

    // 曲率を取得してバンク角を計算
    const rawCurvature = getCurvatureAtDistance(splinePoints, newDistance)

    // 小さな曲率はノイズとして無視（デッドゾーン）
    // 直線区間で傾かないようにする
    const curvatureDeadzone = 0.0015
    const curvature = Math.abs(rawCurvature) < curvatureDeadzone ? 0 : rawCurvature

    // バンク角の計算
    // 曲率は非常に小さい値（ラジアン/ピクセル）なので係数が必要
    // 右カーブ（曲率負）→ 右バンク（負のroll）
    // 左カーブ（曲率正）→ 左バンク（正のroll）
    const sensitivity = 1 // 感度係数（調整済み）
    let targetBankAngle = curvature * speed * sensitivity

    // 最大バンク角でクランプ
    targetBankAngle = Math.max(
      -MAX_BANK_ANGLE_RAD,
      Math.min(MAX_BANK_ANGLE_RAD, targetBankAngle)
    )

    // スムーズなバンク角遷移（補間）- ゆっくり遷移させる
    const bankLerpFactor = 3 * deltaTime // 遷移速度を下げてスムーズに
    currentBankAngleRef.current +=
      (targetBankAngle - currentBankAngleRef.current) * Math.min(bankLerpFactor, 1)

    if (position) {
      // ピクセル座標をメートル座標に変換
      const x = position.x / course.scale - groundSize.width / 2
      const z = position.y / course.scale - groundSize.height / 2

      // 現在の進行方向を保存（カメラリセット用）
      currentDirectionRef.current = direction

      // VRモードかどうかで処理を分岐
      const isPresenting = xrSession !== null && xrSession !== undefined

      if (isPresenting && xrOriginRef.current) {
        // VRモード: XROriginの位置を更新
        // XROriginを移動することでプレイヤー（HMD）の位置が変わる
        xrOriginRef.current.position.set(x, 0, z)
        // 進行方向に向ける（Y軸回転）
        const yaw = -direction - Math.PI / 2
        xrOriginRef.current.rotation.y = yaw + vrRotationOffsetRef.current
      } else if (!isPresenting) {
        // 通常モード: 既存のカメラ制御を維持
        // カメラ位置を更新
        camera.position.set(x, simulationConfig.cameraHeight, z)

        // カメラの向きを設定（Yaw + Roll）
        const yaw = -direction - Math.PI / 2
        const roll = currentBankAngleRef.current

        // Quaternionを使って正確に回転を合成
        // 1. まずYaw回転（Y軸周り）
        const yawQuat = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          yaw
        )

        // 2. カメラの前方ベクトルを計算（Yaw適用後）
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(yawQuat)

        // 3. 前方軸周りにRoll回転
        const rollQuat = new THREE.Quaternion().setFromAxisAngle(forward, roll)

        // 4. 回転を合成（Roll × Yaw の順で適用）
        camera.quaternion.copy(rollQuat).multiply(yawQuat)
      }

      // 状態を更新
      updateSimulation({
        currentDistance: newDistance,
        currentDirection: direction,
      })
    }
  })

  // シミュレーション開始/リスタート時の初期化
  useEffect(() => {
    if (simulationState.isRunning && simulationState.currentDistance === 0) {
      // リスタート時：バンク角をリセット
      currentBankAngleRef.current = 0
    }
  }, [simulationState.isRunning, simulationState.currentDistance])

  return (
    <>
      {/* 環境光 */}
      <ambientLight intensity={0.8} />
      <directionalLight position={[10, 10, 5]} intensity={0.5} />

      {/* 地面（コース画像） */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[groundSize.width, groundSize.height]} />
        <meshBasicMaterial map={texture} side={THREE.DoubleSide} />
      </mesh>

      {/* 空（スカイボックス） */}
      <mesh>
        <sphereGeometry args={[1500, 32, 32]} />
        <meshBasicMaterial color="#87CEEB" side={THREE.BackSide} />
      </mesh>
    </>
  )
}

// VRコントローラー入力ハンドラー
// 右トリガー + スティック方向で操作
// - 下: 一時停止/再開
// - 右: リスタート
// - 上: カメラリセット
// - 左: VRモード終了
function VRControllerHandler({
  onTogglePause,
  onRestart,
  onExitVR,
}: {
  onTogglePause: () => void
  onRestart: () => void
  onExitVR: () => void
}) {
  const rightController = useXRInputSourceState('controller', 'right')
  const { gl } = useThree()
  const actionExecutedRef = useRef(false) // アクション実行済みフラグ
  const lastDirectionRef = useRef<string | null>(null) // 最後に検出した方向

  // スティック方向を判定（閾値0.7）
  const getStickDirection = (
    axes: readonly number[] | undefined
  ): 'up' | 'down' | 'left' | 'right' | null => {
    if (!axes || axes.length < 2) return null
    const x = axes[2] ?? axes[0] // Quest: axes[2]がスティックX, フォールバックでaxes[0]
    const y = axes[3] ?? axes[1] // Quest: axes[3]がスティックY, フォールバックでaxes[1]
    const threshold = 0.7

    if (y < -threshold) return 'up' // スティック上
    if (y > threshold) return 'down' // スティック下
    if (x < -threshold) return 'left' // スティック左
    if (x > threshold) return 'right' // スティック右
    return null
  }

  // カメラリセット処理
  const handleCameraReset = useCallback(() => {
    if (!gl.xr.isPresenting || !xrOriginRef.current) return

    const xrCamera = gl.xr.getCamera()

    // HMDのワールド空間でのyawを取得
    const cameraWorldQuat = new THREE.Quaternion()
    xrCamera.getWorldQuaternion(cameraWorldQuat)
    const cameraEuler = new THREE.Euler().setFromQuaternion(cameraWorldQuat, 'YXZ')
    const hmdWorldYaw = cameraEuler.y

    // XROriginの現在のyawを取得
    const originYaw = xrOriginRef.current.rotation.y

    // HMDのローカルyaw（XROriginに対する相対回転）
    const hmdLocalYaw = hmdWorldYaw - originYaw

    // オフセットを設定：HMDのローカルyawを打ち消すことで、
    // HMDが進行方向を向くようにする
    vrRotationOffsetRef.current = -hmdLocalYaw
  }, [gl])

  useFrame(() => {
    const gamepad = rightController?.inputSource?.gamepad
    if (!gamepad) return

    // トリガーの状態を取得（buttons[0]がトリガー）
    const triggerPressed = gamepad.buttons[0]?.pressed ?? false
    const stickDirection = getStickDirection(gamepad.axes)

    if (triggerPressed && stickDirection) {
      // トリガー + スティック方向が押されている
      if (!actionExecutedRef.current || lastDirectionRef.current !== stickDirection) {
        // まだアクションを実行していない、または方向が変わった
        actionExecutedRef.current = true
        lastDirectionRef.current = stickDirection

        switch (stickDirection) {
          case 'down':
            onTogglePause()
            break
          case 'right':
            onRestart()
            break
          case 'up':
            handleCameraReset()
            break
          case 'left':
            onExitVR()
            break
        }
      }
    } else if (!triggerPressed) {
      // トリガーが離されたらリセット
      actionExecutedRef.current = false
      lastDirectionRef.current = null
    }
  })

  return null
}

function Minimap() {
  const { course, racingLine, splinePoints, simulationState } = useAppStore()

  if (!course) return null

  // 現在位置を取得
  const currentPos = getPositionAtDistance(
    splinePoints,
    simulationState.currentDistance
  )

  return (
    <div className="absolute top-4 right-4 w-72 h-72 bg-white/90 rounded-lg shadow-lg overflow-hidden">
      <div className="relative w-full h-full">
        <img
          src={course.imageData}
          alt="Minimap"
          className="w-full h-full object-contain"
        />
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox={`0 0 ${course.imageWidth} ${course.imageHeight}`}
          preserveAspectRatio="xMidYMid meet"
        >
          {/* 走行ライン */}
          {splinePoints.length > 0 && (
            <path
              d={`M ${splinePoints.map((p) => `${p.x},${p.y}`).join(' L ')}`}
              fill="none"
              stroke="red"
              strokeWidth="4"
            />
          )}
          {/* 現在位置 */}
          {currentPos && (
            <circle
              cx={currentPos.x}
              cy={currentPos.y}
              r="16"
              fill="#22c55e"
              stroke="white"
              strokeWidth="4"
            />
          )}
          {/* ポイント番号とラベル */}
          {racingLine?.points.map((point) => (
            <g key={point.id}>
              <text
                x={point.x}
                y={point.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="48"
                fill="red"
                fontWeight="bold"
              >
                {point.number}
              </text>
              {point.label && (
                <text
                  x={point.x}
                  y={point.y - 40}
                  textAnchor="middle"
                  fontSize="28"
                  fill="#333"
                  fontWeight="bold"
                >
                  {point.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  )
}

function PointInfo() {
  const { racingLine, splinePoints, simulationState, course } = useAppStore()

  if (!racingLine || !course) return null

  // 現在位置に最も近いポイントを探す
  const currentPos = getPositionAtDistance(
    splinePoints,
    simulationState.currentDistance
  )

  let nearestPoint = null
  let minDistance = 50 * course.scale // 50メートル以内

  if (currentPos) {
    for (const point of racingLine.points) {
      const dx = point.x - currentPos.x
      const dy = point.y - currentPos.y
      const distance = Math.sqrt(dx * dx + dy * dy)

      if (distance < minDistance) {
        minDistance = distance
        nearestPoint = point
      }
    }
  }

  if (!nearestPoint) return null

  return (
    <div className="absolute bottom-20 left-4 bg-black/70 text-white px-8 py-4 rounded-lg">
      <span className="font-bold text-4xl">
        {nearestPoint.number}
        {nearestPoint.label && ` - ${nearestPoint.label}`}
      </span>
    </div>
  )
}

// VR用3Dミニマップコンポーネント
function VRMinimap3D() {
  const { course, splinePoints, simulationState } = useAppStore()
  const { gl } = useThree()
  const meshRef = useRef<THREE.Mesh>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const textureRef = useRef<THREE.CanvasTexture | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const [imageLoaded, setImageLoaded] = useState(false)

  // コース画像を読み込み
  useEffect(() => {
    if (!course?.imageData) return
    const img = new Image()
    img.onload = () => {
      imageRef.current = img
      setImageLoaded(true)
    }
    img.src = course.imageData
  }, [course?.imageData])

  // キャンバスとテクスチャを初期化
  useEffect(() => {
    if (!course) return
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 512
    canvasRef.current = canvas
    textureRef.current = new THREE.CanvasTexture(canvas)
    textureRef.current.needsUpdate = true
  }, [course])

  // 毎フレーム更新
  useFrame(() => {
    if (!meshRef.current || !canvasRef.current || !textureRef.current || !course || !imageLoaded || !imageRef.current) return

    // VRモードかどうかをリアルタイムでチェック
    const isPresenting = gl.xr.isPresenting

    // VRモードでない場合は非表示
    if (!isPresenting) {
      meshRef.current.visible = false
      return
    }
    meshRef.current.visible = true

    // VRモードの場合、XRカメラを取得
    const xrCamera = gl.xr.getCamera()

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // キャンバスをクリア（70%不透明 = 30%透過）
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // コース画像を描画（アスペクト比を維持）
    const img = imageRef.current
    const scale = Math.min(canvas.width / img.width, canvas.height / img.height)
    const offsetX = (canvas.width - img.width * scale) / 2
    const offsetY = (canvas.height - img.height * scale) / 2
    ctx.drawImage(img, offsetX, offsetY, img.width * scale, img.height * scale)

    // 走行ラインを描画
    if (splinePoints.length > 0) {
      ctx.strokeStyle = 'red'
      ctx.lineWidth = 2
      ctx.beginPath()
      splinePoints.forEach((p, i) => {
        const x = offsetX + p.x * scale
        const y = offsetY + p.y * scale
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
    }

    // 現在位置を描画
    const currentPos = getPositionAtDistance(splinePoints, simulationState.currentDistance)
    if (currentPos) {
      const x = offsetX + currentPos.x * scale
      const y = offsetY + currentPos.y * scale
      ctx.fillStyle = '#22c55e'
      ctx.beginPath()
      ctx.arc(x, y, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 2
      ctx.stroke()
    }

    textureRef.current.needsUpdate = true

    // カメラに追従（視界右に配置）
    const distance = 0.5 // カメラからの距離
    const rightOffset = 0.25 // 右へのオフセット
    const upOffset = 0 // 上へのオフセット（0.15下げた）

    // XRカメラのワールド空間での向きを取得
    const cameraWorldQuat = new THREE.Quaternion()
    xrCamera.getWorldQuaternion(cameraWorldQuat)

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cameraWorldQuat)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cameraWorldQuat)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cameraWorldQuat)

    // 位置を計算（XRカメラのワールド位置を使用）
    const cameraWorldPos = new THREE.Vector3()
    xrCamera.getWorldPosition(cameraWorldPos)

    meshRef.current.position.copy(cameraWorldPos)
      .add(forward.multiplyScalar(distance))
      .add(right.multiplyScalar(rightOffset))
      .add(up.multiplyScalar(upOffset))

    // カメラの方を向く（ワールド空間の回転を使用）
    meshRef.current.quaternion.copy(cameraWorldQuat)
  })

  if (!course || !textureRef.current) return null

  return (
    <mesh ref={meshRef} visible={false}>
      <planeGeometry args={[0.225, 0.225]} />
      <meshBasicMaterial
        map={textureRef.current}
        transparent
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

// VR用3Dポイント情報コンポーネント
function VRPointInfo3D() {
  const { racingLine, splinePoints, simulationState, course } = useAppStore()
  const { gl } = useThree()
  const meshRef = useRef<THREE.Mesh>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const textureRef = useRef<THREE.CanvasTexture | null>(null)
  const [initialized, setInitialized] = useState(false)

  // キャンバスとテクスチャを初期化
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024 // 長いテキストに対応するため幅を広げた
    canvas.height = 128
    canvasRef.current = canvas
    textureRef.current = new THREE.CanvasTexture(canvas)
    textureRef.current.needsUpdate = true
    setInitialized(true)
  }, [])

  // 毎フレーム更新
  useFrame(() => {
    if (!meshRef.current || !canvasRef.current || !textureRef.current || !racingLine || !course) return

    // VRモードかどうかをリアルタイムでチェック
    const isPresenting = gl.xr.isPresenting

    // VRモードでない場合は非表示
    if (!isPresenting) {
      meshRef.current.visible = false
      return
    }

    // VRモードの場合、XRカメラを取得
    const xrCamera = gl.xr.getCamera()

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // 現在位置に最も近いポイントを探す
    const currentPos = getPositionAtDistance(splinePoints, simulationState.currentDistance)
    let nearestPoint = null
    let minDistance = 50 * course.scale

    if (currentPos) {
      for (const point of racingLine.points) {
        const dx = point.x - currentPos.x
        const dy = point.y - currentPos.y
        const distance = Math.sqrt(dx * dx + dy * dy)
        if (distance < minDistance) {
          minDistance = distance
          nearestPoint = point
        }
      }
    }

    // キャンバスをクリア
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    if (nearestPoint) {
      // 背景を描画
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)'
      ctx.roundRect(0, 0, canvas.width, canvas.height, 16)
      ctx.fill()

      // テキストを描画
      ctx.fillStyle = 'white'
      ctx.font = 'bold 64px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const text = nearestPoint.label
        ? `${nearestPoint.number} - ${nearestPoint.label}`
        : `${nearestPoint.number}`
      ctx.fillText(text, canvas.width / 2, canvas.height / 2)
    }

    textureRef.current.needsUpdate = true

    // カメラに追従（視界下中央に配置）
    const distance = 0.5 // カメラからの距離
    const leftOffset = 0 // 中央に配置
    const downOffset = -0.3 // 下へのオフセット（0.15下げた）

    // XRカメラのワールド空間での向きを取得
    const cameraWorldQuat = new THREE.Quaternion()
    xrCamera.getWorldQuaternion(cameraWorldQuat)

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cameraWorldQuat)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cameraWorldQuat)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cameraWorldQuat)

    // 位置を計算（XRカメラのワールド位置を使用）
    const cameraWorldPos = new THREE.Vector3()
    xrCamera.getWorldPosition(cameraWorldPos)

    meshRef.current.position.copy(cameraWorldPos)
      .add(forward.multiplyScalar(distance))
      .add(right.multiplyScalar(leftOffset))
      .add(up.multiplyScalar(downOffset))

    // カメラの方を向く（ワールド空間の回転を使用）
    meshRef.current.quaternion.copy(cameraWorldQuat)

    // ポイントがない場合は非表示
    meshRef.current.visible = nearestPoint !== null
  })

  if (!initialized || !textureRef.current) return null

  return (
    <mesh ref={meshRef} visible={false}>
      <planeGeometry args={[0.4, 0.05]} />
      <meshBasicMaterial
        map={textureRef.current}
        transparent
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

export function SimulationPage() {
  const {
    currentModal,
    setModal,
    setScreen,
    simulationState,
    updateSimulation,
    resetSimulation,
  } = useAppStore()

  // VR対応状態
  const [isVRSupported, setIsVRSupported] = useState(false)
  const [isVRMode, setIsVRMode] = useState(false)

  // VR対応チェック
  useEffect(() => {
    if (navigator.xr) {
      navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
        setIsVRSupported(supported)
      })
    }
  }, [])

  // XRセッション状態を監視
  useEffect(() => {
    const unsubscribe = xrStore.subscribe((state) => {
      setIsVRMode(state.session !== null && state.session !== undefined)
    })
    return () => unsubscribe()
  }, [])

  const handleStart = () => {
    updateSimulation({ isRunning: true })
  }

  const handlePause = () => {
    updateSimulation({ isRunning: false })
  }

  // 一時停止/再開をトグル
  const handleTogglePause = useCallback(() => {
    if (simulationState.isRunning) {
      updateSimulation({ isRunning: false })
    } else {
      updateSimulation({ isRunning: true })
    }
  }, [simulationState.isRunning, updateSimulation])

  const handleRestart = useCallback(() => {
    // 一度停止してから状態をリセットし、再開する
    updateSimulation({ isRunning: false })
    // 少し遅延を入れてから再開
    setTimeout(() => {
      resetSimulation()
      // VRモード時はカメラリセットも実行
      if (isVRMode) {
        vrRotationOffsetRef.current = 0
      }
      setTimeout(() => {
        updateSimulation({ isRunning: true })
      }, 50)
    }, 50)
  }, [updateSimulation, resetSimulation, isVRMode])

  const handleEnd = () => {
    setModal('endConfirm')
  }

  const handleConfirmEnd = () => {
    resetSimulation()
    setModal('none')
    setScreen('course')
  }

  // VRモード開始
  const handleEnterVR = useCallback(() => {
    xrStore.enterVR()
  }, [])

  // VRモード終了
  const handleExitVR = useCallback(() => {
    xrStore.getState().session?.end()
  }, [])

  // カメラリセット（VRモード用）
  // HMDを正面に向けた時に進行方向を向くようにオフセットを設定
  const handleCameraReset = useCallback(() => {
    // 現在の進行方向を基準にリセット
    // vrRotationOffsetRefを0にすることで、進行方向が正面になる
    vrRotationOffsetRef.current = 0
  }, [])

  // シミュレーション開始
  useEffect(() => {
    handleStart()
    return () => {
      updateSimulation({ isRunning: false })
    }
  }, [])

  return (
    <div className="h-screen w-screen bg-black relative overflow-hidden">
      {/* 3Dビューポート */}
      <Canvas
        camera={{
          fov: 75,
          near: 0.1,
          far: 2000,
          position: [0, 1, 0],
        }}
      >
        <XR store={xrStore}>
          <XROrigin ref={(ref) => { xrOriginRef.current = ref }}>
            {/* XROrigin内にコントローラーハンドラーを配置 */}
            <VRControllerHandler
              onTogglePause={handleTogglePause}
              onRestart={handleRestart}
              onExitVR={handleExitVR}
            />
          </XROrigin>
          <SimulationScene />
          {/* VR用3D UI（カメラに追従） */}
          <VRMinimap3D />
          <VRPointInfo3D />
        </XR>
      </Canvas>

      {/* ミニマップ */}
      <Minimap />

      {/* ポイント情報 */}
      <PointInfo />

      {/* コントロールボタン */}
      <div className="absolute bottom-4 right-4 flex gap-2">
        {/* VRモードボタン */}
        {isVRMode ? (
          <Button variant="secondary" onClick={handleExitVR}>
            通常モード
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={handleEnterVR}
            disabled={!isVRSupported}
            title={!isVRSupported ? 'VR非対応デバイス' : 'VRモードで開始'}
          >
            VRモード
          </Button>
        )}

        {/* カメラリセット（VRモード時のみ） */}
        {isVRMode && (
          <Button variant="secondary" onClick={handleCameraReset}>
            カメラリセット
          </Button>
        )}

        {simulationState.isRunning ? (
          <Button variant="secondary" onClick={handlePause}>
            一時停止
          </Button>
        ) : (
          <Button onClick={handleStart}>再開</Button>
        )}
        <Button variant="secondary" onClick={handleRestart}>
          リスタート
        </Button>
        <Button variant="danger" onClick={handleEnd}>
          終了
        </Button>
      </div>

      {/* 終了確認モーダル */}
      <Modal
        isOpen={currentModal === 'endConfirm'}
        onClose={() => setModal('none')}
        title="終了確認"
      >
        <div className="space-y-4">
          <p className="text-gray-600">シミュレーションを終了しますか？</p>
          <div className="flex gap-3">
            <Button onClick={handleConfirmEnd} className="flex-1">
              はい
            </Button>
            <Button
              variant="secondary"
              onClick={() => setModal('none')}
              className="flex-1"
            >
              いいえ
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
