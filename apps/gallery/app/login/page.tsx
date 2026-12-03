import { companyLoginUrl, platformApiOrigin } from '../lib/auth';
import { LoginSessionGuard } from './LoginSessionGuard';
import './login.css';

export const dynamic = 'force-dynamic';
// Keep Origin on native cross-origin form POSTs without sending the authorization query in Referer.
export const metadata = { title: '登录组件画廊', robots: { index: false, follow: false }, referrer: 'strict-origin' as const };

const messages: Record<string, string> = {
  credentials: '用户名或密码不正确，请重试。',
  'first-login': '首次登录需设置新密码。新密码至少 12 个字符，且不能与临时密码相同。',
  disabled: '该账号已停用，请联系平台管理员。',
  'invalid-request': '本次登录无效或已过期，请重新登录。',
  unavailable: '登录服务暂时不可用，请稍后重试。',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const field = (name: string) => typeof params[name] === 'string' ? params[name] as string : '';
  const api = new URL(platformApiOrigin);
  const local = process.env.NODE_ENV !== 'production' && api.protocol === 'http:' && api.hostname === '127.0.0.1';
  const valid = !Object.values(params).some(Array.isArray)
    && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(field('client_id'))
    && ['state', 'nonce', 'code_challenge'].every(key => /^[A-Za-z0-9_-]{43}$/.test(field(key)))
    && (api.protocol === 'https:' || local)
    && field('redirect_uri') === api.origin + '/v1/auth/oidc/callback';
  const reason = field('reason');
  const firstLogin = reason === 'first-login';
  const username = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/.test(field('username')) ? field('username') : '';
  return (
    <main className="gallery-login">
      <a className="gallery-login-home" href="/">Zhinexus · 组件画廊</a>
      <section className="gallery-login-panel" aria-labelledby="login-heading">
        <h1 id="login-heading">登录组件画廊</h1>
        <p>使用平台账号登录，查看你有权限访问的组件。</p>
        <LoginSessionGuard>
        {valid ? (
          <>
            <form method="post" action={`${api.origin}/identity/authorize`}>
              {['client_id', 'redirect_uri', 'state', 'code_challenge', 'nonce'].map(name => <input key={name} type="hidden" name={name} value={field(name)} />)}
              <input type="hidden" name="scope" value="openid" />
              <label htmlFor="username">用户名</label>
              <input id="username" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} defaultValue={username} maxLength={64} aria-describedby={reason ? 'login-error' : undefined} aria-invalid={reason === 'credentials' || undefined} required />
              <label htmlFor="password">{firstLogin ? '临时密码' : '密码'}</label>
              <input id="password" name="password" type="password" autoComplete="current-password" aria-describedby={reason ? 'login-error' : undefined} aria-invalid={reason === 'credentials' || undefined} required />
              {firstLogin ? <>
                <label htmlFor="new-password">新密码</label>
                <input id="new-password" name="new_password" type="password" autoComplete="new-password" minLength={12} aria-describedby="login-error" required />
              </> : null}
              {reason ? <p id="login-error" role="alert">{messages[reason] ?? messages['invalid-request']}</p> : null}
              <button type="submit">{firstLogin ? '设置密码并登录' : '登录'}</button>
            </form>
            <p className="gallery-login-help">忘记密码？请联系平台管理员重置。</p>
          </>
        ) : (
          <>
            {Object.keys(params).length ? <p role="alert">登录入口无效或已过期，请重新登录。</p> : null}
            <a className="gallery-login-start" href={companyLoginUrl}>{Object.keys(params).length ? '重新登录' : '开始登录'}</a>
          </>
        )}
        </LoginSessionGuard>
      </section>
    </main>
  );
}
