/**
 * ホームページ
 * REQ-HOME-001 ~ REQ-HOME-005 に対応
 * ログイン機能とサーバー保存機能を追加
 */

import { useAppStore } from '../store/useAppStore.ts'
import { Button } from '../components/Button.tsx'
import { Modal } from '../components/Modal.tsx'
import { loadImageFromFile, isValidImageFile } from '@lib/course/imageLoader.ts'
import { importCourseFromFile, openFilePicker } from '@lib/course/fileIO.ts'
import { useState, useEffect, useCallback } from 'react'
import {
  useAuth,
  getMyFiles,
  getSharedFiles,
  getFile,
  deleteFile,
  toggleShare,
  type FileInfo,
} from '../hooks/useAuth.ts'

export function HomePage() {
  const { currentModal, setModal, setCourse, loadCourseData } = useAppStore()
  const { user, loading: authLoading, isLoggedIn, login, logout } = useAuth()

  const [homeStraitLength, setHomeStraitLength] = useState('300')
  const [pendingImage, setPendingImage] = useState<{
    data: string
    width: number
    height: number
    fileName: string
  } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // ファイル一覧
  const [myFiles, setMyFiles] = useState<FileInfo[]>([])
  const [sharedFiles, setSharedFiles] = useState<FileInfo[]>([])
  const [filesLoading, setFilesLoading] = useState(false)

  // ファイル一覧を取得
  const fetchFiles = useCallback(async () => {
    if (!isLoggedIn) {
      setMyFiles([])
      setSharedFiles([])
      return
    }

    setFilesLoading(true)
    try {
      const [my, shared] = await Promise.all([getMyFiles(), getSharedFiles()])
      setMyFiles(my)
      setSharedFiles(shared)
    } catch (err) {
      console.error('Failed to fetch files:', err)
    } finally {
      setFilesLoading(false)
    }
  }, [isLoggedIn])

  useEffect(() => {
    fetchFiles()
  }, [fetchFiles])

  const handleAddCourse = async () => {
    try {
      setError(null)
      const file = await openFilePicker('image/*')

      if (!isValidImageFile(file)) {
        setError('PNG, JPEG, またはWebP形式の画像を選択してください')
        return
      }

      const result = await loadImageFromFile(file)
      setPendingImage(result)
      setModal('homeStrait')
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message)
      }
    }
  }

  const handleLoadCourse = async () => {
    try {
      setError(null)
      const file = await openFilePicker('.json')
      const data = await importCourseFromFile(file)
      loadCourseData(data.course, data.racingLine, data.simulationConfig)
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message)
      }
    }
  }

  const handleConfirmHomeStrait = () => {
    if (!pendingImage) return

    const length = parseFloat(homeStraitLength)
    if (isNaN(length) || length <= 0) {
      setError('正の数値を入力してください')
      return
    }

    setCourse({
      name: pendingImage.fileName.replace(/\.[^.]+$/, ''),
      imageData: pendingImage.data,
      imageWidth: pendingImage.width,
      imageHeight: pendingImage.height,
      homeStraitLength: length,
    })

    setPendingImage(null)
    setHomeStraitLength('300')
  }

  const handleCloseModal = () => {
    setModal('none')
    setPendingImage(null)
    setError(null)
  }

  // サーバーからファイルを読み込み
  const handleLoadFromServer = async (fileId: string) => {
    try {
      setError(null)
      const result = await getFile(fileId)
      const data = result.data
      loadCourseData(data.course, data.racingLine, data.simulationConfig)
    } catch (err) {
      setError('ファイルの読み込みに失敗しました')
    }
  }

  // ファイルを削除
  const handleDelete = async (fileId: string, fileName: string) => {
    if (!confirm(`「${fileName}」を削除しますか？`)) return

    try {
      await deleteFile(fileId)
      await fetchFiles()
    } catch (err) {
      setError('削除に失敗しました')
    }
  }

  // 共有状態を切り替え
  const handleToggleShare = async (fileId: string, currentlyShared: boolean) => {
    try {
      setError(null)
      await toggleShare(fileId, !currentlyShared)
      await fetchFiles()
    } catch (err) {
      setError('共有設定の変更に失敗しました')
    }
  }

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col items-center p-4">
      <div className="bg-white rounded-xl shadow-lg p-8 max-w-2xl w-full mt-8">
        {/* ヘッダー */}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-800">
            サーキット走行ラインシミュレーター
          </h1>
          {isLoggedIn ? (
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-600">{user?.displayName || user?.email}</span>
              <Button variant="secondary" onClick={logout}>
                ログアウト
              </Button>
            </div>
          ) : (
            <Button onClick={login} disabled={authLoading}>
              {authLoading ? '読込中...' : 'Googleでログイン'}
            </Button>
          )}
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* ログイン時: ファイル一覧 */}
        {isLoggedIn && (
          <>
            {/* マイコース */}
            <div className="mb-6">
              <h2 className="text-lg font-semibold text-gray-700 mb-3 border-b pb-2">
                マイコース
              </h2>
              {filesLoading ? (
                <p className="text-gray-500 text-sm">読み込み中...</p>
              ) : myFiles.length === 0 ? (
                <p className="text-gray-500 text-sm">保存されたコースはありません</p>
              ) : (
                <div className="space-y-2">
                  {myFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                    >
                      <span className="font-medium text-gray-800">{file.name}</span>
                      <div className="flex gap-2">
                        <Button
                          onClick={() => handleLoadFromServer(file.id)}
                          className="text-sm px-3 py-1"
                        >
                          読込
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => handleToggleShare(file.id, file.isShared || false)}
                          className="text-sm px-3 py-1"
                        >
                          {file.isShared ? '共有中' : '共有'}
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => handleDelete(file.id, file.name)}
                          className="text-sm px-3 py-1"
                        >
                          削除
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 共有コース */}
            <div className="mb-6">
              <h2 className="text-lg font-semibold text-gray-700 mb-3 border-b pb-2">
                共有コース
              </h2>
              {filesLoading ? (
                <p className="text-gray-500 text-sm">読み込み中...</p>
              ) : sharedFiles.length === 0 ? (
                <p className="text-gray-500 text-sm">共有されたコースはありません</p>
              ) : (
                <div className="space-y-2">
                  {sharedFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                    >
                      <div>
                        <span className="font-medium text-gray-800">{file.name}</span>
                        <span className="ml-2 text-sm text-gray-500">
                          by {file.ownerName}
                        </span>
                      </div>
                      <Button
                        onClick={() => handleLoadFromServer(file.id)}
                        className="text-sm px-3 py-1"
                      >
                        読込
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <hr className="my-6" />
          </>
        )}

        {/* アクションボタン */}
        <div className="space-y-4">
          <Button onClick={handleAddCourse} className="w-full">
            コースを追加
          </Button>

          <Button
            variant="secondary"
            onClick={handleLoadCourse}
            className="w-full"
          >
            {isLoggedIn ? 'ローカルから読み込み' : 'コースを読み込み'}
          </Button>
        </div>
      </div>

      <Modal
        isOpen={currentModal === 'homeStrait'}
        onClose={handleCloseModal}
        title="ホームストレート長設定"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              ホームストレートの長さ（メートル）
            </label>
            <input
              type="number"
              value={homeStraitLength}
              onChange={(e) => setHomeStraitLength(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
              placeholder="300"
              min="1"
            />
          </div>
          <p className="text-sm text-gray-500">
            この値を基準にコースのスケールを計算します。
          </p>
          <div className="flex gap-3">
            <Button onClick={handleConfirmHomeStrait} className="flex-1">
              設定
            </Button>
            <Button
              variant="secondary"
              onClick={handleCloseModal}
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
