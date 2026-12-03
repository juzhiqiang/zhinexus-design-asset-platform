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
      <svg className="gallery-login-waves" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false">
        <defs>
          <filter id="lg-silk-soft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
          <filter id="lg-sphere-soft" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="20" />
          </filter>
          <linearGradient id="lg-wave-a" x1="8%" y1="78%" x2="96%" y2="14%">
            <stop offset="0%" stopColor="#3B6EF5" stopOpacity="0" />
            <stop offset="32%" stopColor="#72B6FF" stopOpacity="0.46" />
            <stop offset="68%" stopColor="#94F2EA" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#D6CCFF" stopOpacity="0.18" />
          </linearGradient>
          <linearGradient id="lg-wave-b" x1="15%" y1="18%" x2="92%" y2="86%">
            <stop offset="0%" stopColor="#8B7AF8" stopOpacity="0" />
            <stop offset="42%" stopColor="#7BB3FF" stopOpacity="0.38" />
            <stop offset="76%" stopColor="#7CEAD0" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#E6FDF9" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id="lg-ribbon-fill" x1="0%" y1="15%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#264EA8" stopOpacity="0.16" />
            <stop offset="45%" stopColor="#398FA6" stopOpacity="0.32" />
            <stop offset="78%" stopColor="#66D9C8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#5D59B8" stopOpacity="0.18" />
          </linearGradient>
          <radialGradient id="lg-glass-sphere" cx="35%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#E8FCFF" stopOpacity="0.58" />
            <stop offset="38%" stopColor="#6EC8DC" stopOpacity="0.34" />
            <stop offset="74%" stopColor="#3864C8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#162244" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Organic silk-light ribbon and luminous glass orbs flowing smoothly behind the Liquid Glass panel */}
        <path d="M-120 710C220 540 500 685 830 435C1065 258 1265 188 1560 245L1560 445C1270 398 1055 478 825 635C540 828 210 785 -120 890Z" fill="url(#lg-ribbon-fill)" filter="url(#lg-silk-soft)" />
        <circle cx="1155" cy="240" r="168" fill="url(#lg-glass-sphere)" filter="url(#lg-sphere-soft)" />
        <circle cx="840" cy="665" r="134" fill="url(#lg-glass-sphere)" opacity="0.68" filter="url(#lg-sphere-soft)" />
        {/* Crisp luminous optical filaments that visibly refract across the glass bevel */}
        <path d="M-60 660C250 510 530 676 840 422C1070 232 1270 166 1510 224" stroke="url(#lg-wave-a)" strokeWidth="1.8" />
        <path d="M-40 730C280 590 570 738 880 486C1105 304 1280 250 1510 314" stroke="url(#lg-wave-a)" strokeWidth="1.1" strokeOpacity="0.62" />
        <path d="M120 120C440 280 690 210 960 460C1150 636 1300 704 1520 650" stroke="url(#lg-wave-b)" strokeWidth="1.6" />
        <path d="M180 60C490 230 740 165 1010 420C1190 590 1330 645 1520 595" stroke="url(#lg-wave-b)" strokeWidth="0.95" strokeOpacity="0.5" />
      </svg>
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
