import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useAuth } from '../auth';
import { formatDateTime } from '../lib/format';
import { ListIcon, PlusIcon, ReportIcon } from './Icons';

/** По времени сборки видно, одна ли версия открыта на телефоне и на компьютере. */
export function AppVersion() {
    return <p className="app-version">Версия от {formatDateTime(__APP_BUILD__)}</p>;
}

// на форме своя панель с кнопкой сохранения — нижняя навигация там мешает
const FORM_PATH = /^\/transfers\/(new|[^/]+\/edit)$/;

export function Layout({ children }: { children: ReactNode }) {
    const { user, logout } = useAuth();
    const { pathname } = useLocation();
    const isForm = FORM_PATH.test(pathname);

    return (
        <div className="app">
            <header className="topbar">
                <div className="topbar__inner">
                    <Link to="/" className="topbar__brand" aria-label="Перемещения">
                        <img src="/favicon.svg" alt="" />
                        <span className="topbar__brand-text">Перемещения</span>
                    </Link>
                    <nav className="topbar__nav" aria-label="Разделы">
                        <NavLink to="/transfers" end className="topbar__link">
                            Список
                        </NavLink>
                        <NavLink to="/report" className="topbar__link">
                            Отчёт
                        </NavLink>
                        {!isForm && (
                            <Link to="/transfers/new" className="button button--primary">
                                <PlusIcon /> Новое перемещение
                            </Link>
                        )}
                    </nav>
                    <div className="topbar__user">
                        <span className="topbar__name">{user?.name || user?.username}</span>
                        <button type="button" className="topbar__logout" onClick={logout}>
                            Выйти
                        </button>
                    </div>
                </div>
            </header>

            <main className={isForm ? 'main main--form' : 'main'}>
                {children}
                <AppVersion />
            </main>

            {!isForm && (
                <nav className="bottom-nav" aria-label="Разделы">
                    <NavLink to="/transfers" end className="bottom-nav__item">
                        <ListIcon />
                        Список
                    </NavLink>
                    <Link to="/transfers/new" className="bottom-nav__fab" aria-label="Новое перемещение">
                        <PlusIcon />
                    </Link>
                    <NavLink to="/report" className="bottom-nav__item">
                        <ReportIcon />
                        Отчёт
                    </NavLink>
                </nav>
            )}
        </div>
    );
}
