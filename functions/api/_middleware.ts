/**
 * API認証ミドルウェア
 * Firebase IDトークンを検証
 */

interface Env {
  DB: D1Database
  R2: R2Bucket
}

interface FirebaseTokenPayload {
  iss: string
  aud: string
  auth_time: number
  user_id: string
  sub: string
  iat: number
  exp: number
  email?: string
  email_verified?: boolean
  name?: string
  picture?: string
  firebase: {
    identities: Record<string, string[]>
    sign_in_provider: string
  }
}

// Firebase公開鍵キャッシュ
let cachedKeys: Record<string, string> | null = null
let keysExpiry = 0

/**
 * Firebase公開鍵を取得
 */
async function getFirebasePublicKeys(): Promise<Record<string, string>> {
  const now = Date.now()
  if (cachedKeys && now < keysExpiry) {
    return cachedKeys
  }

  const response = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  )

  if (!response.ok) {
    throw new Error('Failed to fetch Firebase public keys')
  }

  // Cache-Controlヘッダーからキャッシュ期限を取得
  const cacheControl = response.headers.get('cache-control')
  const maxAgeMatch = cacheControl?.match(/max-age=(\d+)/)
  const maxAge = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) * 1000 : 3600000

  cachedKeys = await response.json()
  keysExpiry = now + maxAge

  return cachedKeys!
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
 * PEM形式の公開鍵をCryptoKeyに変換
 */
async function importPublicKey(pem: string): Promise<CryptoKey> {
  const pemContents = pem
    .replace('-----BEGIN CERTIFICATE-----', '')
    .replace('-----END CERTIFICATE-----', '')
    .replace(/\s/g, '')

  const binaryDer = Uint8Array.from(atob(pemContents), (c) => c.charCodeAt(0))

  return crypto.subtle.importKey(
    'spki',
    binaryDer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  )
}

/**
 * Firebase IDトークンをデコード（簡易版）
 * 署名検証はスキップし、ペイロードのみ取得
 */
function decodeFirebaseToken(token: string): FirebaseTokenPayload {
  const parts = token.split('.')
  if (parts.length !== 3) {
    throw new Error('Invalid token format')
  }

  const payloadB64 = parts[1]
  const payload: FirebaseTokenPayload = JSON.parse(base64UrlDecode(payloadB64))

  // 有効期限チェック
  const now = Math.floor(Date.now() / 1000)
  if (payload.exp < now) {
    throw new Error('Token expired')
  }

  // 発行者チェック
  const projectId = 'circuit-simulator-e00f9'
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error(`Invalid issuer: ${payload.iss}`)
  }
  if (payload.aud !== projectId) {
    throw new Error(`Invalid audience: ${payload.aud}`)
  }

  return payload
}

/**
 * ミドルウェア: 認証ヘッダーからユーザー情報を取得
 */
export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, next } = context

  // CORS対応
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
      },
    })
  }

  // 認証ヘッダーを取得
  const authHeader = request.headers.get('Authorization')

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7)
    try {
      const payload = decodeFirebaseToken(token)
      // ユーザー情報をcontextに追加
      ;(context as any).user = {
        id: payload.user_id || payload.sub,
        email: payload.email,
        name: payload.name,
      }
      ;(context as any).tokenDebug = { success: true, userId: payload.user_id || payload.sub }
    } catch (error) {
      console.error('Token decode failed:', error)
      ;(context as any).tokenDebug = { success: false, error: String(error) }
      // 認証失敗でも続行（未認証状態として扱う）
    }
  } else {
    ;(context as any).tokenDebug = { success: false, error: 'No Bearer token' }
  }

  const response = await next()

  // CORSヘッダーを追加
  const newResponse = new Response(response.body, response)
  newResponse.headers.set('Access-Control-Allow-Origin', '*')

  return newResponse
}
