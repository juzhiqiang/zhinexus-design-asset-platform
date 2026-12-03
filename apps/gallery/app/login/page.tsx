import { ZhinexusMark } from '../_home/icons';
import { getPublicApiOrigin, isLanHttpTrialMode } from '../lib/runtime-config';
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

const LOGIN_PARTICLES = [
  { left: '7%', top: '18%', size: 3, tone: 'cyan', delay: '-1.2s', duration: '11s' },
  { left: '14%', top: '62%', size: 2.5, tone: 'mint', delay: '-4.8s', duration: '14s' },
  { left: '22%', top: '34%', size: 2, tone: 'violet', delay: '-7.4s', duration: '13s' },
  { left: '29%', top: '82%', size: 3.5, tone: 'cyan', delay: '-2.6s', duration: '15s' },
  { left: '36%', top: '14%', size: 2, tone: 'mint', delay: '-9.1s', duration: '12s' },
  { left: '43%', top: '48%', size: 3, tone: 'violet', delay: '-5.5s', duration: '16s' },
  { left: '49%', top: '76%', size: 2.5, tone: 'cyan', delay: '-0.8s', duration: '13s' },
  { left: '56%', top: '22%', size: 3.5, tone: 'mint', delay: '-6.3s', duration: '14s' },
  { left: '63%', top: '68%', size: 2, tone: 'cyan', delay: '-3.1s', duration: '11s' },
  { left: '71%', top: '15%', size: 3, tone: 'violet', delay: '-8.2s', duration: '15s' },
  { left: '76%', top: '44%', size: 4, tone: 'mint', delay: '-4.0s', duration: '12s' },
  { left: '83%', top: '79%', size: 2.5, tone: 'cyan', delay: '-10.4s', duration: '16s' },
  { left: '89%', top: '28%', size: 3, tone: 'violet', delay: '-2.0s', duration: '13s' },
  { left: '94%', top: '58%', size: 2, tone: 'mint', delay: '-6.9s', duration: '14s' },
  { left: '18%', top: '88%', size: 2.5, tone: 'violet', delay: '-5.1s', duration: '15s' },
  { left: '60%', top: '90%', size: 3, tone: 'mint', delay: '-1.7s', duration: '12s' },
] as const;

const LOGIN_STREAMS = [
  { left: '12%', top: '20%', height: 96, tone: 'cyan', delay: '-2.4s', duration: '9s' },
  { left: '34%', top: '52%', height: 120, tone: 'mint', delay: '-6.1s', duration: '11s' },
  { left: '54%', top: '16%', height: 108, tone: 'violet', delay: '-1.3s', duration: '10s' },
  { left: '74%', top: '46%', height: 132, tone: 'cyan', delay: '-4.7s', duration: '12s' },
  { left: '88%', top: '26%', height: 90, tone: 'mint', delay: '-8.0s', duration: '9.5s' },
] as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const field = (name: string) => typeof params[name] === 'string' ? params[name] as string : '';
  const apiOrigin = getPublicApiOrigin();
  const companyLoginUrl = `${apiOrigin}/v1/auth/oidc/start?target=gallery`;
  const api = new URL(apiOrigin);
  const local = process.env.NODE_ENV !== 'production' && api.protocol === 'http:' && api.hostname === '127.0.0.1';
  const lanTrial = isLanHttpTrialMode() && api.protocol === 'http:' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(api.hostname);
  const valid = !Object.values(params).some(Array.isArray)
    && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(field('client_id'))
    && ['state', 'nonce', 'code_challenge'].every(key => /^[A-Za-z0-9_-]{43}$/.test(field(key)))
    && (api.protocol === 'https:' || local || lanTrial)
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
        <span className="gallery-login-orb gallery-login-orb-glacier" />
      </div>
      <div className="gallery-login-particles" aria-hidden="true">
        {LOGIN_PARTICLES.map((p, index) => (
          <span
            key={index}
            className={`gallery-login-particle gallery-login-particle-${p.tone}`}
            style={{ left: p.left, top: p.top, width: p.size, height: p.size, animationDelay: p.delay, animationDuration: p.duration }}
          />
        ))}
        {LOGIN_STREAMS.map((s, index) => (
          <span
            key={index}
            className={`gallery-login-stream gallery-login-stream-${s.tone}`}
            style={{ left: s.left, top: s.top, height: s.height, animationDelay: s.delay, animationDuration: s.duration }}
          />
        ))}
      </div>
      <svg className="gallery-login-waves" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false">
        <defs>
          <filter id="lg-silk-soft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="16" />
          </filter>
          <filter id="lg-sphere-soft" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="24" />
          </filter>
          <linearGradient id="lg-wave-a" x1="8%" y1="78%" x2="96%" y2="14%">
            <stop offset="0%" stopColor="#6B7C8F" stopOpacity="0" />
            <stop offset="36%" stopColor="#9FB3C7" stopOpacity="0.34" />
            <stop offset="68%" stopColor="#82D6BB" stopOpacity="0.44" />
            <stop offset="100%" stopColor="#CFD8E3" stopOpacity="0.14" />
          </linearGradient>
          <linearGradient id="lg-wave-b" x1="15%" y1="18%" x2="92%" y2="86%">
            <stop offset="0%" stopColor="#7C8BA1" stopOpacity="0" />
            <stop offset="44%" stopColor="#93A6BD" stopOpacity="0.28" />
            <stop offset="76%" stopColor="#82D6BB" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#E6F2EE" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="lg-pulse-cyan" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#82D6BB" stopOpacity="0" />
            <stop offset="50%" stopColor="#E8FAF4" stopOpacity="0.78" />
            <stop offset="100%" stopColor="#A9C0D4" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lg-pulse-violet" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#9FB4CE" stopOpacity="0" />
            <stop offset="50%" stopColor="#E4ECF7" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#82D6BB" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lg-ribbon-fill" x1="0%" y1="15%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#2A3440" stopOpacity="0.16" />
            <stop offset="46%" stopColor="#4F6978" stopOpacity="0.24" />
            <stop offset="76%" stopColor="#68B59E" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#5D6B7D" stopOpacity="0.14" />
          </linearGradient>
          <radialGradient id="lg-glass-sphere" cx="34%" cy="28%" r="66%">
            <stop offset="0%" stopColor="#ECF4F7" stopOpacity="0.46" />
            <stop offset="38%" stopColor="#8BB7B0" stopOpacity="0.22" />
            <stop offset="74%" stopColor="#4B5D72" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#14181E" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Cool titanium-silver silk ribbon and frosted platinum orbs sweeping quietly behind the glass lens */}
        <g className="gallery-login-wave-drift">
          <path d="M-120 710C220 540 500 685 830 435C1065 258 1265 188 1560 245L1560 445C1270 398 1055 478 825 635C540 828 210 785 -120 890Z" fill="url(#lg-ribbon-fill)" filter="url(#lg-silk-soft)" />
        </g>
        <g className="gallery-login-sphere-a">
          <circle cx="1165" cy="240" r="168" fill="url(#lg-glass-sphere)" filter="url(#lg-sphere-soft)" />
        </g>
        <g className="gallery-login-sphere-b">
          <circle cx="810" cy="665" r="136" fill="url(#lg-glass-sphere)" opacity="0.62" filter="url(#lg-sphere-soft)" />
        </g>
        {/* Crisp titanium & mint optical filaments + restrained traveling pulses that refract across the bevel */}
        <path d="M-60 660C250 510 530 676 840 422C1070 232 1270 166 1510 224" stroke="url(#lg-wave-a)" strokeWidth="1.5" />
        <path className="gallery-login-filament-pulse" d="M-60 660C250 510 530 676 840 422C1070 232 1270 166 1510 224" stroke="url(#lg-pulse-cyan)" strokeWidth="2.2" strokeLinecap="round" pathLength={100} />
        <path d="M-40 730C280 590 570 738 880 486C1105 304 1280 250 1510 314" stroke="url(#lg-wave-a)" strokeWidth="1" strokeOpacity="0.52" />
        <path d="M120 120C440 280 690 210 960 460C1150 636 1300 704 1520 650" stroke="url(#lg-wave-b)" strokeWidth="1.35" />
        <path className="gallery-login-filament-pulse gallery-login-filament-pulse-alt" d="M120 120C440 280 690 210 960 460C1150 636 1300 704 1520 650" stroke="url(#lg-pulse-violet)" strokeWidth="2" strokeLinecap="round" pathLength={100} />
        <path d="M180 60C490 230 740 165 1010 420C1190 590 1330 645 1520 595" stroke="url(#lg-wave-b)" strokeWidth="0.9" strokeOpacity="0.42" />
      </svg>
      <header className="gallery-login-bar">
        <div className="gallery-login-bar-inner">
          <a className="gallery-login-home" href="/">
            <ZhinexusMark size={26} />
            <span className="gallery-login-wordmark">Zhinexus</span>
            <span className="gallery-login-sep" aria-hidden="true" />
            <span className="gallery-login-scope">组件画廊</span>
          </a>
        </div>
      </header>
      <div className="gallery-login-stage">
        <div className="gallery-login-grid">
          <div className="gallery-login-showcase" aria-hidden="true">
            <div className="gallery-login-artifact">
              <div className="gallery-login-aura" />
              <svg className="gallery-login-orbits" viewBox="0 0 520 420" fill="none" focusable="false">
                <defs>
                  <linearGradient id="lg-orbit-cyan-tail" x1="108" x2="0" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#70D7FF" stopOpacity="0" />
                    <stop offset="1" stopColor="#C8FFFF" />
                  </linearGradient>
                  <linearGradient id="lg-orbit-violet-tail" x1="88" x2="0" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#A18CFF" stopOpacity="0" />
                    <stop offset="1" stopColor="#F2D8FF" />
                  </linearGradient>
                  <radialGradient id="lg-orbit-cyan-core">
                    <stop stopColor="#84F6FF" />
                    <stop offset="1" stopColor="#84F6FF" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="lg-orbit-violet-core">
                    <stop stopColor="#CFAEFF" />
                    <stop offset="1" stopColor="#CFAEFF" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <g transform="translate(260 210) rotate(-22) scale(1 .46)">
                  <circle r="214" stroke="#78CEDE" strokeOpacity=".26" vectorEffect="non-scaling-stroke" />
                  <g className="gallery-login-comet">
                    <path d="M107 185A214 214 0 0 1 0 214" stroke="url(#lg-orbit-cyan-tail)" strokeWidth="2.6" vectorEffect="non-scaling-stroke" />
                    <circle cy="214" r="16" fill="url(#lg-orbit-cyan-core)" />
                    <circle cy="214" r="4" fill="#F0FFFF" />
                  </g>
                </g>
                <g transform="translate(260 210) rotate(18) scale(1 .55)">
                  <circle r="176" stroke="#A697F5" strokeOpacity=".24" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
                  <g className="gallery-login-comet gallery-login-comet-alt">
                    <path d="M0-176A176 176 0 0 1 82-156" stroke="url(#lg-orbit-violet-tail)" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
                    <circle cy="-176" r="14" fill="url(#lg-orbit-violet-core)" />
                    <circle cy="-176" r="3.4" fill="#FCF0FF" />
                  </g>
                </g>
                <path d="M44 36h12m-12 0v12m432 336h-12m12 0v-12" stroke="#9CB5DB" strokeOpacity=".42" />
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
