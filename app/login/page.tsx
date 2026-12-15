// app/login/page.tsx
//
// Log-in in Hebrew. The screen itself is app/login/LoginForm.tsx, shared with /login/ar and /login/en.
import LoginForm from './LoginForm'

export default function LoginPage() {
  return <LoginForm lang="he" />
}
