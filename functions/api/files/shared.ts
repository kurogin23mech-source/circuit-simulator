/**
 * 共有ファイル一覧取得API
 * GET /api/files/shared - 他の人が共有したファイル一覧
 */

interface Env {
  DB: D1Database
  R2: R2Bucket
}

interface SharedFileRecord {
  id: string
  name: string
  created_at: string
  updated_at: string
  owner_name: string
}

/**
 * GET: 共有ファイル一覧取得
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const result = await context.env.DB.prepare(`
      SELECT
        cf.id,
        cf.name,
        cf.created_at,
        cf.updated_at,
        u.display_name as owner_name
      FROM course_files cf
      JOIN users u ON cf.user_id = u.id
      WHERE cf.is_shared = 1
      ORDER BY cf.updated_at DESC
    `).all<SharedFileRecord>()

    return Response.json({
      files: result.results.map((f) => ({
        id: f.id,
        name: f.name,
        ownerName: f.owner_name || '匿名',
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      })),
    })
  } catch (error) {
    console.error('Database error:', error)
    return Response.json({ error: 'Database error' }, { status: 500 })
  }
}
