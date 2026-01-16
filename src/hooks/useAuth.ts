/**
 * 認証フック
 */

import { useState, useEffect, useCallback } from 'react'
import {
  signInWithGoogle,
  signOut,
  onAuthChange,
  getIdToken,
  type User,
} from '../lib/firebase'

interface AuthState {
  user: User | null
  loading: boolean
  error: string | null
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    error: null,
  })

  useEffect(() => {
    const unsubscribe = onAuthChange((user) => {
      setState({ user, loading: false, error: null })
    })
    return () => unsubscribe()
  }, [])

  const login = useCallback(async () => {
    try {
      setState((prev) => ({ ...prev, loading: true, error: null }))
      await signInWithGoogle()
    } catch (error) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'ログインに失敗しました',
      }))
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await signOut()
    } catch (error) {
      setState((prev) => ({
        ...prev,
        error: error instanceof Error ? error.message : 'ログアウトに失敗しました',
      }))
    }
  }, [])

  return {
    user: state.user,
    loading: state.loading,
    error: state.error,
    isLoggedIn: !!state.user,
    login,
    logout,
  }
}

/**
 * APIクライアント（認証付き）
 */
const API_BASE = '/api'

async function fetchWithAuth(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const token = await getIdToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  // Merge existing headers
  if (options.headers) {
    const existingHeaders = new Headers(options.headers)
    existingHeaders.forEach((value, key) => {
      headers[key] = value
    })
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })
}

export interface FileInfo {
  id: string
  name: string
  isShared?: boolean
  ownerName?: string
  createdAt: string
  updatedAt: string
}

/**
 * 自分のファイル一覧を取得
 */
export async function getMyFiles(): Promise<FileInfo[]> {
  const res = await fetchWithAuth('/files')
  if (!res.ok) {
    throw new Error('Failed to fetch files')
  }
  const data = await res.json()
  return data.files
}

/**
 * 共有ファイル一覧を取得
 */
export async function getSharedFiles(): Promise<FileInfo[]> {
  const res = await fetchWithAuth('/files/shared')
  if (!res.ok) {
    throw new Error('Failed to fetch shared files')
  }
  const data = await res.json()
  return data.files
}

/**
 * ファイルを取得
 */
export async function getFile(id: string): Promise<{ name: string; data: any; isOwner: boolean }> {
  const res = await fetchWithAuth(`/files/${id}`)
  if (!res.ok) {
    throw new Error('Failed to fetch file')
  }
  return res.json()
}

/**
 * ファイルを保存
 */
export async function saveFile(name: string, data: any): Promise<{ id: string; name: string }> {
  const res = await fetchWithAuth('/files', {
    method: 'POST',
    body: JSON.stringify({ name, data }),
  })
  if (!res.ok) {
    throw new Error('Failed to save file')
  }
  return res.json()
}

/**
 * ファイルを削除
 */
export async function deleteFile(id: string): Promise<void> {
  const res = await fetchWithAuth(`/files/${id}`, {
    method: 'DELETE',
  })
  if (!res.ok) {
    throw new Error('Failed to delete file')
  }
}

/**
 * 共有状態を切り替え
 */
export async function toggleShare(id: string, isShared: boolean): Promise<void> {
  const res = await fetchWithAuth(`/files/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ isShared }),
  })
  if (!res.ok) {
    throw new Error('Failed to update share status')
  }
}
