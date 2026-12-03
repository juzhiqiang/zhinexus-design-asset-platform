import { ZhinexusMark } from '../_home/icons';
import { companyLoginUrl, platformApiOrigin } from '../lib/auth';
import { LiquidGlassPanel } from './LiquidGlassPanel';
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
  const hasParams = Object.keys(params).length > 0;
  return (
    <main className="gallery-login">
      <div className="gallery-login-ambient" aria-hidden="true" />
      <div className="gallery-login-orbs" aria-hidden="true">
        <span className="gallery-login-orb gallery-login-orb-cobalt" />
        <span className="gallery-login-orb gallery-login-orb-mint" />
        <span className="gallery-login-orb gallery-login-orb-prism" />
      </div>
      <header className="gallery-login-bar">
        <a className="gallery-login-home" href="/">
          <ZhinexusMark size={24} />
          <span className="gallery-login-wordmark">Zhinexus</span>
          <span className="gallery-login-sep" aria-hidden="true" />
          <span className="gallery-login-scope">组件画廊</span>
        </a>
      </header>
      <div className="gallery-login-stage">
        <div className="gallery-login-grid">
          <div className="gallery-login-showcase" aria-hidden="true">
            <div className="gallery-login-artifact">
              <div className="gallery-login-aura" />
              <svg className="gallery-login-orbits" viewBox="0 0 520 420" fill="none" focusable="false">
                <g transform="translate(260 210) rotate(-22) scale(1 .46)">
                  <circle r="214" stroke="#78CEDE" strokeOpacity=".22" vectorEffect="non-scaling-stroke" />
                </g>
                <g transform="translate(260 210) rotate(18) scale(1 .55)">
                  <circle r="176" stroke="#A697F5" strokeOpacity=".2" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
                </g>
                <path d="M44 36h12m-12 0v12m432 336h-12m12 0v-12" stroke="#9CB5DB" strokeOpacity=".4" />
                <circle cx="384" cy="96" r="2.2" fill="#82D6BB" />
                <circle cx="118" cy="316" r="2" fill="#B7C5FF" />
              </svg>
              <img className="gallery-login-ring" src="/home/titanium-ring.webp" width={818} height={724} alt="" fetchPriority="high" />
            </div>
            <p className="gallery-login-meta">
              <span>ZHINEXUS</span>
              <span className="gallery-login-meta-dot" />
              <span>VUE 3 / REACT 19</span>
            </p>
          </div>
          <LiquidGlassPanel>
            <div className="gallery-login-head">
              <h1 id="login-heading">登录组件画廊</h1>
              <p className="gallery-login-lead">使用平台账号登录，查看你有权限访问的组件。</p>
            </div>
            <LoginSessionGuard>
              {valid ? (
                <>
                  <form className="gallery-login-form" method="post" action={`${api.origin}/identity/authorize`}>
                    {['client_id', 'redirect_uri', 'state', 'code_challenge', 'nonce'].map(name => <input key={name} type="hidden" name={name} value={field(name)} />)}
                    <input type="hidden" name="scope" value="openid" />
                    <div className="gallery-login-field">
                      <label htmlFor="username">用户名</label>
                      <input id="username" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="输入平台用户名" defaultValue={username} maxLength={64} aria-describedby={reason ? 'login-error' : undefined} aria-invalid={reason === 'credentials' || undefined} required />
                    </div>
                    <div className="gallery-login-field">
                      <label htmlFor="password">{firstLogin ? '临时密码' : '密码'}</label>
                      <input id="password" name="password" type="password" autoComplete="current-password" enterKeyHint={firstLogin ? 'next' : 'done'} placeholder={firstLogin ? '输入管理员发放的临时密码' : '输入登录密码'} aria-describedby={reason ? 'login-error' : undefined} aria-invalid={reason === 'credentials' || undefined} required />
                    </div>
                    {firstLogin ? (
                      <div className="gallery-login-field">
                        <label htmlFor="new-password">新密码</label>
                        <input id="new-password" name="new_password" type="password" autoComplete="new-password" enterKeyHint="done" placeholder="至少 12 个字符" minLength={12} aria-describedby="login-error" required />
                      </div>
                    ) : null}
                    {reason ? <p id="login-error" role="alert">{messages[reason] ?? messages['invalid-request']}</p> : null}
                    <button className="gallery-login-submit" type="submit">{firstLogin ? '设置密码并登录' : '登录'}</button>
                  </form>
                  <p className="gallery-login-help">忘记密码？请联系平台管理员重置。</p>
                </>
              ) : (
                <div className="gallery-login-fallback">
                  {hasParams ? <p role="alert">登录入口无效或已过期，请重新登录。</p> : null}
                  <a className="gallery-login-start" href={companyLoginUrl}>{hasParams ? '重新登录' : '开始登录'}</a>
                </div>
              )}
            </LoginSessionGuard>
          </LiquidGlassPanel>
        </div>
      </div>
    </main>
  );
}
