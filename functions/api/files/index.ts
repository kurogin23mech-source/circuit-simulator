/**
 * ファイル一覧取得 & 保存API
 * GET /api/files - 自分のファイル一覧取得
 * POST /api/files - ファイル保存（同名上書き）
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
 * UUIDを生成
 */
function generateUUID(): string {
  return crypto.randomUUID()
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

    // 有効期限チェック
    const now = Math.floor(Date.now() / 1000)
    if (payload.exp < now) {
      return { user: null, error: 'Token expired' }
    }

    // 発行者チェック
    const projectId = 'circuit-simulator-e00f9'
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      return { user: null, error: `Invalid issuer: ${payload.iss}` }
    }
    if (payload.aud !== projectId) {
      return { user: null, error: `Invalid audience: ${payload.aud}` }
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
 * GET: 自分のファイル一覧取得
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authHeader = context.request.headers.get('Authorization')
  const { user, error: tokenError } = getUserFromToken(authHeader)

  if (!user) {
    return Response.json({ error: 'Unauthorized', debug: { tokenError } }, { status: 401 })
  }

  try {
    const result = await context.env.DB.prepare(
      'SELECT id, name, is_shared, created_at, updated_at FROM course_files WHERE user_id = ? ORDER BY updated_at DESC'
    )
      .bind(user.id)
      .all<FileRecord>()

    return Response.json({
      files: result.results.map((f) => ({
        id: f.id,
        name: f.name,
        isShared: f.is_shared === 1,
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      })),
    })
  } catch (error) {
    console.error('Database error:', error)
    return Response.json({ error: 'Database error' }, { status: 500 })
  }
}

/**
 * POST: ファイル保存（同名上書き）
 */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authHeader = context.request.headers.get('Authorization')
  const { user, error: tokenError } = getUserFromToken(authHeader)

  if (!user) {
    return Response.json({
      error: 'Unauthorized',
      debug: {
        tokenError,
      }
    }, { status: 401 })
  }

  try {
    const body = await context.request.json<{ name: string; data: any }>()
    const { name, data } = body

    if (!name || !data) {
      return Response.json({ error: 'Missing name or data' }, { status: 400 })
    }

    // ユーザーをupsert
    await context.env.DB.prepare(
      'INSERT INTO users (id, email, display_name) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email, display_name = excluded.display_name'
    )
      .bind(user.id, user.email || '', user.name || '')
      .run()

    // 既存のファイルを検索
    const existing = await context.env.DB.prepare(
      'SELECT id, r2_key FROM course_files WHERE user_id = ? AND name = ?'
    )
      .bind(user.id, name)
      .first<{ id: string; r2_key: string }>()

    const now = new Date().toISOString()
    let fileId: string
    let r2Key: string

    if (existing) {
      // 上書き保存
      fileId = existing.id
      r2Key = existing.r2_key

      // R2に保存
      await context.env.R2.put(r2Key, JSON.stringify(data), {
        httpMetadata: { contentType: 'application/json' },
      })

      // DBを更新
      await context.env.DB.prepare(
        'UPDATE course_files SET updated_at = ? WHERE id = ?'
      )
        .bind(now, fileId)
        .run()
    } else {
      // 新規保存
      fileId = generateUUID()
      r2Key = `${user.id}/${fileId}.json`

      // R2に保存
      await context.env.R2.put(r2Key, JSON.stringify(data), {
        httpMetadata: { contentType: 'application/json' },
      })

      // DBに挿入
      await context.env.DB.prepare(
        'INSERT INTO course_files (id, user_id, name, r2_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
        .bind(fileId, user.id, name, r2Key, now, now)
        .run()
    }

    return Response.json({
      id: fileId,
      name,
      updatedAt: now,
    })
  } catch (error) {
    console.error('Save error:', error)
    return Response.json({ error: 'Save failed' }, { status: 500 })
  }
}
