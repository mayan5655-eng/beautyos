'use client'
// app/signup/WelcomeOptIn.tsx
//
// Whether the signup form may offer "a welcome WhatsApp from Kalmea". Only when the welcome is really sent (OWNER_WELCOME_WA=live,
// lib/ownerWelcome.ts welcomeMode): the env is server-only, so the server layout (app/signup/layout.tsx) reads it and hands the answer
// down through this context. Off (the default, and mock): the checkbox is not shown, so nobody ticks a promise that is never kept.
import { createContext, useContext, type ReactNode } from 'react'

const WelcomeOptInContext = createContext(false)

export function WelcomeOptInProvider({ live, children }: { live: boolean; children: ReactNode }) {
  return <WelcomeOptInContext.Provider value={live}>{children}</WelcomeOptInContext.Provider>
}

export const useWelcomeOptInLive = (): boolean => useContext(WelcomeOptInContext)
