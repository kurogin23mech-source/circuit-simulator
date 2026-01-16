/**
 * 個別ファイル操作API
 * GET /api/files/:id - ファイル取得
 * DELETE /api/files/:id - ファイル削除
 * PATCH /api/files/:id - 共有状態切り替え
 */

interface Env {
  DB: D1Database
  R2: R2Bucket
}

interface User {
  id: string
  email?: string
  name?: string
}

interface FileRecord {
  id: string
  user_id: string
  name: string
  r2_key: string
  is_shared: number
  created_at: string
  updated_at: string
}

/**
 * Base64URLデコード
 */
function base64UrlDecode(str: string): string {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/')
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  return atob(base64 + padding)
}

/**
 * Firebase IDトークンからユーザー情報を取得
 */
function getUserFromToken(authHeader: string | null): { user: User | null; error?: string } {
  if (!authHeader?.startsWith('Bearer ')) {
    return { user: null, error: 'No Bearer token' }
  }

  const token = authHeader.slice(7)
  const parts = token.split('.')
  if (parts.length !== 3) {
    return { user: null, error: 'Invalid token format' }
  }

  try {
    const payloadB64 = parts[1]
    const payload = JSON.parse(base64UrlDecode(payloadB64))

    const now = Math.floor(Date.now() / 1000)
    if (payload.exp < now) {
      return { user: null, error: 'Token expired' }
    }

    const projectId = 'circuit-simulator-e00f9'
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      return { user: null, error: `Invalid issuer` }
    }
    if (payload.aud !== projectId) {
      return { user: null, error: `Invalid audience` }
    }

    return {
      user: {
        id: payload.user_id || payload.sub,
        email: payload.email,
        name: payload.name,
      }
    }
  } catch (e) {
    return { user: null, error: `Parse error: ${e}` }
  }
}

/**
 * GET: ファイル取得（R2からダウンロード）
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authHeader = context.request.headers.get('Authorization')
  const { user } = getUserFromToken(authHeader)
  const fileId = context.params.id as string

  try {
    // ファイル情報を取得
    const file = await context.env.DB.prepare(
      'SELECT * FROM course_files WHERE id = ?'
    )
      .bind(fileId)
      .first<FileRecord>()

    if (!file) {
      return Response.json({ error: 'File not found' }, { status: 404 })
    }

    // アクセス権チェック（自分のファイルまたは共有されているファイル）
    const isOwner = user?.id === file.user_id
    const isShared = file.is_shared === 1

    if (!isOwner && !isShared) {
      return Response.json({ error: 'Access denied' }, { status: 403 })
    }

    // R2からファイルを取得
    const object = await context.env.R2.get(file.r2_key)
    if (!object) {
      return Response.json({ error: 'File data not found' }, { status: 404 })
    }

    const data = await object.json()

    return Response.json({
      id: file.id,
      name: file.name,
      data,
      isOwner,
    })
  } catch (error) {
    console.error('Get file error:', error)
    return Response.json({ error: 'Failed to get file' }, { status: 500 })
  }
}

/**
 * DELETE: ファイル削除
 */
export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authHeader = context.request.headers.get('Authorization')
  const { user } = getUserFromToken(authHeader)
  const fileId = context.params.id as string

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // ファイル情報を取得
    const file = await context.env.DB.prepare(
      'SELECT * FROM course_files WHERE id = ? AND user_id = ?'
    )
      .bind(fileId, user.id)
      .first<FileRecord>()

    if (!file) {
      return Response.json({ error: 'File not found' }, { status: 404 })
    }

    // R2からファイルを削除
    await context.env.R2.delete(file.r2_key)

    // DBから削除
    await context.env.DB.prepare('DELETE FROM course_files WHERE id = ?')
      .bind(fileId)
      .run()

    return Response.json({ success: true })
  } catch (error) {
    console.error('Delete error:', error)
    return Response.json({ error: 'Delete failed' }, { status: 500 })
  }
}

/**
 * PATCH: 共有状態切り替え
 */
export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authHeader = context.request.headers.get('Authorization')
  const { user } = getUserFromToken(authHeader)
  const fileId = context.params.id as string

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await context.request.json<{ isShared: boolean }>()
    const { isShared } = body

    // ファイルの所有者チェック
    const file = await context.env.DB.prepare(
      'SELECT id FROM course_files WHERE id = ? AND user_id = ?'
    )
      .bind(fileId, user.id)
      .first()

    if (!file) {
      return Response.json({ error: 'File not found' }, { status: 404 })
    }

    // 共有状態を更新
    const now = new Date().toISOString()
    await context.env.DB.prepare(
      'UPDATE course_files SET is_shared = ?, updated_at = ? WHERE id = ?'
    )
      .bind(isShared ? 1 : 0, now, fileId)
      .run()

    return Response.json({ success: true, isShared })
  } catch (error) {
    console.error('Update share error:', error)
    return Response.json({ error: 'Update failed' }, { status: 500 })
  }
}
