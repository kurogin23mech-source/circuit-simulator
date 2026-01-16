/**
 * Firebase初期化
 */

import { initializeApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyByZFnL5UllZATp27uTRA6OOj8lJ9z8BpI',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'circuit-simulator-e00f9.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'circuit-simulator-e00f9',
  storageBucket: 'circuit-simulator-e00f9.firebasestorage.app',
  messagingSenderId: '323734523674',
  appId: '1:323734523674:web:a4cf76b3d7f3c10c4726a3',
}

// Firebase初期化
const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)

// Google認証プロバイダー
const googleProvider = new GoogleAuthProvider()

/**
 * Googleでサインイン
 */
export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider)
  return result.user
}

/**
 * サインアウト
 */
export async function signOut(): Promise<void> {
  await firebaseSignOut(auth)
}

/**
 * 認証状態の監視
 */
export function onAuthChange(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback)
}

/**
 * 現在のユーザーのIDトークンを取得
 */
export async function getIdToken(): Promise<string | null> {
  const user = auth.currentUser
  if (!user) return null
  return user.getIdToken()
}

export type { User }
