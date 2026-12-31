/** Sidebar account launcher and locally authoritative sign-out action. */
import { useEffect, useRef, useState } from 'react'
import {
  Toast, Menu, IconEllipsisOutlineMedium, IconPaperPlaneOutlineMedium, IconSettingsOutlineMedium, IconUserOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { AccountSectionInjected } from './AccountSection.tsx'
import { SignOutDialog } from './SignOutDialog.tsx'
import { SignInDialog } from './SignInDialog.tsx'
import { LogoutIcon } from './LogoutIcon.tsx'
import { AccountAvatar } from './AccountAvatar.tsx'
import { AccountNoticeStack } from './AccountNotice.tsx'
import css from './AccountMenu.module.css'

/** Account launcher composed by the settings shell. */
export type AccountMenuProps = PropsRuntime<'settings.launcher'> & PropsLocale<'settings.account'> & InjectFace<AccountSectionInjected>

/** The signed-in label stays empty while the profile loads.
 * @param props - sidebar geometry, settings navigation and account operations.
 * @returns account menu launcher.
 */
export function AccountMenu({
  subscribeSessionExpired, subscribeModelSignInRequired, wide, settingsShortcut, openSettings, openOnboarding, settingsOpen,
  useAccount, useTheme, signOut, hasRunningAccountTasks, refreshAccount, bonusNoticeShown, bonusNoticeDismissed,
  contactUs, showLogin, start, cancel, avatarFailed, t,
}: AccountMenuProps) {
  const anchor = useRef<HTMLDivElement>(null)
  // The launcher outlives the panel, so a false-to-true edge is one Settings entry:
  // re-renders, section switches and tab switches inside one open must not read again.
  const settingsWasOpen = useRef(false)
  useEffect(() => {
    if (settingsOpen && !settingsWasOpen.current) void refreshAccount()
    settingsWasOpen.current = settingsOpen
  }, [refreshAccount, settingsOpen])
  const account = useAccount(state => state)
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const signedIn = account.view?.status === 'credential-stored'
  // Donnie: imatrix 登录态（本地标记，由内嵌登录弹层写入）。登录后「更多」
  // 菜单升级为账户控制面板：显示用户名，并提供退出登录。
  const [donnieUser, setDonnieUser] = useState<string | null>(() => {
    try {
      return localStorage.getItem('donnie.loggedIn') === '1'
        ? localStorage.getItem('donnie.account') || 'AI Matrix 用户' : null
    } catch { return null }
  })
  useEffect(() => {
    const sync = (): void => {
      setDonnieUser(localStorage.getItem('donnie.loggedIn') === '1'
        ? localStorage.getItem('donnie.account') || 'AI Matrix 用户' : null)
      try { setDonnieAvatar(localStorage.getItem('donnie.avatar') || null) } catch { /* ignore */ }
    }
    window.addEventListener('donnie:auth-changed', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('donnie:auth-changed', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const donnieSignedIn = donnieUser !== null
  // Donnie: 登录后展示 imatrix 自定义头像（平台未设置则首字母兜底）
  const [donnieAvatar, setDonnieAvatar] = useState<string | null>(() => {
    try { return localStorage.getItem('donnie.avatar') || null } catch { return null }
  })
  const accountKnown = signedIn || donnieSignedIn
  const [signInNotice, setSignInNotice] = useState(0)
  useEffect(() => subscribeModelSignInRequired?.(() => { setSignInNotice(value => value + 1) }), [subscribeModelSignInRequired])
  const [expiryNotice, setExpiryNotice] = useState(false)
  useEffect(() => subscribeSessionExpired?.(() => { setExpiryNotice(true) }), [subscribeSessionExpired])
  const profile = account.details?.profile
  const label = profile === undefined ? null : profile.status === 'ready'
    ? profile.value.name ?? profile.value.contact ?? t('signedIn') : t('signedIn')
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  const [signOutImpact, setSignOutImpact] = useState<boolean | 'unknown'>()
  const requestSignOut = async () => {
    setBusy(true)
    try { setSignOutImpact(await hasRunningAccountTasks()); setOpen(false) }
    catch (_error) { setSignOutImpact('unknown'); setOpen(false) }
    finally { setBusy(false) }
  }
  // Donnie: the menu's sign-in entry opens the imatrix portal directly, so the
  // platform OAuth start flow is no longer reachable from the menu.
  void start
  return <div ref={anchor} className={css.root} data-inset={accountKnown && wide}>
    {signInNotice > 0 && <Toast key={signInNotice} text={t('modelSignInRequired')} onDone={() => { setSignInNotice(0) }} />}
    {expiryNotice && <Toast text={t('sessionExpired')} onDone={() => { setExpiryNotice(false) }} />}
    {signedIn && !account.desktopOnboardingVisible && !account.onboarding && account.notices && <AccountNoticeStack
      notices={account.notices}
      anchor={anchor} title={t('bonusNoticeTitle')} closeLabel={t('close')}
      onShown={bonusNoticeShown} onDismiss={bonusNoticeDismissed} />}
    <Menu open={open} side="top" portal autoFocus className={css.anchor} listClassName={signedIn ? undefined : css.signedOutMenu}
      anchor={<button ref={trigger} type="button" className={css.trigger} data-collapsed={!wide} data-signed-out={!accountKnown} aria-label={t('menu')}
        aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
        {accountKnown
          ? <span className={css.avatar} data-avatar-status={signedIn ? account.avatar?.status : 'ready'}>
            {signedIn
              ? <AccountAvatar avatar={account.avatar} avatarFailed={avatarFailed} />
              : donnieAvatar
                ? <img src={donnieAvatar} alt="" style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                : <span style={{
                  display: 'flex', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center',
                  background: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-label-primary-inverted)', borderRadius: '50%', fontSize: 12, fontWeight: 700,
                }}>{(donnieUser ?? 'D').slice(0, 1).toUpperCase()}</span>}
          </span>
          : <IconEllipsisOutlineMedium size={14} />}
        {wide && <span className={css.label}>{signedIn ? label : donnieUser ?? t('more')}</span>}
      </button>}
      items={[
        { id: 'settings', label: t('settings'), icon: <IconSettingsOutlineMedium size={16} />,
          ...(settingsShortcut === undefined ? {} : { shortcut: settingsShortcut }) },
        { id: 'contact', label: t('contactUs'), icon: <IconPaperPlaneOutlineMedium size={16} /> },
        ...(signedIn ? [{ id: 'signout', label: t('signOut'), icon: <LogoutIcon />, disabled: busy }]
          : donnieSignedIn ? [{ id: 'donnie-signout', label: t('signOut'), icon: <LogoutIcon /> }]
          : [{ id: 'signin', label: t('signIn'), icon: <IconUserOutlineMedium size={16} /> }]),
      ]}
      onClose={() => { setOpen(false) }}
      onSelect={(id) => {
        if (id === 'settings') { setOpen(false); trigger.current?.focus(); openSettings() }
        else if (id === 'contact') { setOpen(false); contactUs() }
        // Donnie: 登录内嵌于 DSH（插件渲染 iframe 弹层），通过事件唤起；注册入口在登录页内。
        else if (id === 'signin') { setOpen(false); window.dispatchEvent(new CustomEvent('donnie:open-auth', { detail: { page: 'login' } })) }
        else if (id === 'donnie-signout') {
          setOpen(false)
          localStorage.removeItem('donnie.loggedIn')
          localStorage.removeItem('donnie.account')
          window.dispatchEvent(new Event('donnie:auth-changed'))
        }
        else void requestSignOut()
      }} />
    {/* Donnie: DeepSeek 登录引导框已退役（登录走 imatrix 内嵌页），永不显示。 */}
    {false && account.loginVisible && !account.onboarding && <SignInDialog account={account} colorScheme={colorScheme}
      start={start} cancel={cancel} t={t}
      close={() => { showLogin(false) }} useApiKey={() => { showLogin(false); openOnboarding('deepseek-official') }} />}
    {signedIn && signOutImpact !== undefined && <SignOutDialog running={signOutImpact} signOut={signOut}
      close={() => { setSignOutImpact(undefined) }} t={t} />}
  </div>
}
