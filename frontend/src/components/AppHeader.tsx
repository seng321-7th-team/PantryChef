import { useEffect, useRef, useState } from 'react';
import { href, type RoleNav } from '../navigation/routes';

/** The signed-in user (http mode). Without it the header shows the demo role preview. */
export interface HeaderAccount {
  fullName: string;
  roleLabel: string;
  onSignOut: () => void;
}

interface AppHeaderProps {
  /** Menu of the previewed or signed-in role; null when no menu applies. */
  roleNav: RoleNav | null;
  currentPath: string | null;
  dataSourceLabel: string;
  account?: HeaderAccount;
  /** The app is not configured: no role text or role actions, only the data source label. */
  notConfigured?: boolean;
}

/**
 * Top bar from the Figma navigation component (03 Screens v2). In mock mode the role is a demo
 * preview chosen on the start screen ("Change role"). In http mode it shows the signed-in user and
 * Sign out.
 *
 * On narrow screens (see app.css) the same menu and context are shown in a panel that the Menu
 * button opens and closes. The panel closes with Escape, when a link in it is chosen, or when the
 * user clicks outside the header.
 */
export function AppHeader({ roleNav, currentPath, dataSourceLabel, account, notConfigured = false }: AppHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const header = headerRef.current;
    if (!menuOpen || !header) return;
    // Only keys pressed inside the header close the menu; Escape elsewhere belongs to other parts of the page.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      toggleRef.current?.focus();
    };
    const closeOutside = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    header.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      header.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="app-header" ref={headerRef}>
      <a className="app-header__brand" href={href('/')}>
        PantryChef
      </a>
      {roleNav ? (
        <button
          ref={toggleRef}
          type="button"
          className="app-nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="app-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="app-nav-toggle__icon" aria-hidden="true" />
          Menu
        </button>
      ) : null}
      <div
        id="app-menu"
        className={roleNav ? 'app-header__menu' : 'app-header__menu app-header__menu--static'}
        data-open={menuOpen}
      >
        {roleNav ? (
          <nav className="app-nav" aria-label={`${roleNav.label} menu`}>
            {roleNav.items.map((item) => (
              <a
                key={item.page}
                className="nav-tab"
                href={href(item.path)}
                aria-current={item.path === currentPath ? 'page' : undefined}
                onClick={closeMenu}
              >
                {item.label}
              </a>
            ))}
          </nav>
        ) : null}
        <div className="app-header__context">
          {notConfigured ? null : account ? (
            <span>
              <strong>{account.fullName}</strong> ({account.roleLabel})
            </span>
          ) : roleNav ? (
            <span>
              Demo role preview: <strong>{roleNav.label}</strong>
            </span>
          ) : (
            <span>Demo role preview</span>
          )}
          <span className="app-header__source">{dataSourceLabel}</span>
          {notConfigured ? null : account ? (
            <button type="button" className="app-header__link app-header__sign-out" onClick={account.onSignOut}>
              Sign out
            </button>
          ) : roleNav ? (
            <a className="app-header__link" href={href('/')} onClick={closeMenu}>
              Change role
            </a>
          ) : null}
        </div>
      </div>
    </header>
  );
}
