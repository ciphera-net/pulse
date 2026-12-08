import { notFound } from 'next/navigation'

/**
 * The Community Edition's replacement for app/auth/callback/page.tsx. Cloud signs in through Ciphera ID and comes back
 * here with an authorisation code; a Community Edition server signs people in on its own /login page, so this address
 * does not exist there (Community Edition plan §19, "Sign-in").
 */
export default function AuthCallbackPage(): never {
  notFound()
}
