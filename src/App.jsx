import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  ChevronRight,
  Code2,
  Gauge,
  Layers,
  MapPin,
  Menu,
  Package,
  RefreshCw,
  Repeat,
  RotateCcw,
  Route,
  Search,
  Shield,
  Table2,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import { DOC_SECTIONS, SIDEBAR_GROUPS } from './data/apiDocs';
import { CodeBox, UrlBox } from './components/CodeBox';
import { DocTable } from './components/DocTable';
import { HighlightText, SearchModal } from './components/SearchModal';

const ICON_MAP = {
  shield: Shield,
  gauge: Gauge,
  refresh: RefreshCw,
  package: Package,
  layers: Layers,
  route: Route,
  rotate: RotateCcw,
  repeat: Repeat,
  search: Search,
  map: MapPin,
  xcircle: XCircle,
  ban: Ban,
  webhook: Webhook,
  alert: AlertTriangle,
  table: Table2,
  code: Code2,
};

function getInitialSection() {
  const hash = window.location.hash.replace('#', '');
  return DOC_SECTIONS[hash] ? hash : 'auth';
}

export default function App() {
  const [activeId, setActiveId] = useState(getInitialSection);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightQuery, setHighlightQuery] = useState('');

  useEffect(() => {
    const onHashChange = () => {
      const next = window.location.hash.replace('#', '');
      if (DOC_SECTIONS[next]) {
        setActiveId(next);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectSection = (id, query = '') => {
    setActiveId(id);
    setHighlightQuery(query);
    setMobileMenuOpen(false);
    setSearchOpen(false);
    window.history.replaceState(null, '', `#${id}`);
    if (query) {
      requestAnimationFrame(() => {
        const firstMark = document.querySelector('.content-pane .search-highlight');
        if (firstMark) {
          firstMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const section = DOC_SECTIONS[activeId] || DOC_SECTIONS.auth;
  const hasRightPanel = Boolean(
    section.codeBoxes?.length || section.urls?.length || section.response
  );

  return (
    <div className="portal-shell">
      {/* Sticky Top Header */}
      <header className="top-header" role="banner">
        <div className="top-header__left">
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <a
            href="#auth"
            className="brand-link"
            onClick={(e) => {
              e.preventDefault();
              selectSection('auth');
            }}
          >
            <img
              src="/logo.png"
              alt="Megaship API Platform logo"
              className="brand-logo"
            />
            <div className="brand-text">
              <span className="brand-mark">Megaship API Platform</span>
              <span className="brand-sub">Developer Integration Spec</span>
            </div>
          </a>
        </div>

        <nav className="top-header__right" aria-label="Primary">
          <button
            type="button"
            className="search-trigger"
            onClick={() => setSearchOpen(true)}
            aria-label="Search documentation (Ctrl+K)"
          >
            <Search size={14} strokeWidth={2} />
            <span className="search-trigger__text">Search docs...</span>
            <kbd className="search-kbd">Ctrl K</kbd>
          </button>
          <button
            type="button"
            className="ap-button"
            onClick={() => selectSection('book-forward')}
          >
            Endpoints Reference
          </button>
          <button
            type="button"
            className={`top-nav-link ${activeId === 'auth' ? 'top-nav-link--active' : ''}`}
            onClick={() => selectSection('auth')}
          >
            AUTH
          </button>
          <button
            type="button"
            className={`top-nav-link ${activeId === 'errors' ? 'top-nav-link--active' : ''}`}
            onClick={() => selectSection('errors')}
          >
            ERROR CODES
          </button>
        </nav>
      </header>

      {/* Body Split */}
      <div className="portal-body">
        {mobileMenuOpen && (
          <div
            className="sidebar-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside className={`ap-tabs--vertical ${mobileMenuOpen ? 'ap-tabs--open' : ''}`}>
          <nav className="ap-tabs__nav" role="navigation" aria-label="Documentation sections">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.title} className="nav-group">
                <div className="ap-tabs__nav-item ap-tabs__nav-item-default--disabled">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const Icon = ICON_MAP[item.icon] || Code2;
                  const isActive = item.id === activeId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`ap-tabs__nav-item ap-tabs__nav-item-default ${
                        isActive ? 'ap-tabs__nav-item-default--active' : ''
                      }`}
                      onClick={() => selectSection(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <Icon size={15} strokeWidth={1.8} className="nav-icon" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        <main className="content-pane">
          {/* Breadcrumbs */}
          <nav className="ap-breadcrumb" aria-label="Breadcrumb">
            <span>Documents</span>
            <ChevronRight size={13} className="breadcrumb-sep" />
            <span>{section.group}</span>
            <ChevronRight size={13} className="breadcrumb-sep" />
            <span className="breadcrumb-current">{section.title}</span>
          </nav>

          {/* Endpoint / Section Header */}
          <div className="doc-header">
            {highlightQuery && (
              <div className="search-active-banner">
                <span>
                  Highlighting matches for <strong>&ldquo;{highlightQuery}&rdquo;</strong>
                </span>
                <button
                  type="button"
                  className="search-active-banner__clear"
                  onClick={() => setHighlightQuery('')}
                >
                  Clear
                </button>
              </div>
            )}
            <h1 className="heading">
              <HighlightText text={section.title} query={highlightQuery} />
            </h1>
            <p className="doc-subtitle">
              <HighlightText text={section.subtitle} query={highlightQuery} />
            </p>
            <hr className="doc-divider" />
          </div>

          {/* Two-Column Documentation Split */}
          <div className={`b2b-wrapper ${!hasRightPanel ? 'b2b-wrapper--single' : ''}`}>
            <div className="doc-left-col">
              {section.bullets && section.bullets.length > 0 && (
                <ul className="doc-bullets">
                  {section.bullets.map((item, idx) => (
                    <li key={idx}>
                      <strong>
                        <HighlightText text={item.label} query={highlightQuery} />:
                      </strong>{' '}
                      {item.mono ? (
                        <code>
                          <HighlightText text={item.text} query={highlightQuery} />
                        </code>
                      ) : (
                        <HighlightText text={item.text} query={highlightQuery} />
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {section.enumGroups &&
                section.enumGroups.map((eg) => (
                  <div key={eg.heading} className="enum-block">
                    <h3 className="table-heading">
                      <HighlightText text={eg.heading} query={highlightQuery} />
                    </h3>
                    <div className="enum-list">
                      {eg.values.map((val) => (
                        <span key={val} className="param-value">
                          <HighlightText text={val} query={highlightQuery} />
                        </span>
                      ))}
                    </div>
                  </div>
                ))}

              {section.tables &&
                section.tables.map((tbl, idx) => (
                  <DocTable
                    key={idx}
                    heading={tbl.heading}
                    columns={tbl.columns}
                    rows={tbl.rows}
                    highlightQuery={highlightQuery}
                  />
                ))}
            </div>

            {hasRightPanel && (
              <div className="doc-right-col">
                {section.codeBoxes?.map((box, idx) => (
                  <CodeBox
                    key={`${section.id}-code-${idx}`}
                    title={box.title}
                    snippets={box.snippets}
                    fixedCode={box.fixedCode}
                    highlightQuery={highlightQuery}
                  />
                ))}
                {section.urls?.map((u, idx) => (
                  <UrlBox
                    key={`${section.id}-url-${idx}`}
                    title={u.title}
                    url={u.url}
                    highlightQuery={highlightQuery}
                  />
                ))}
                {section.response && (
                  <CodeBox
                    key={`${section.id}-response`}
                    title="Success Response"
                    statusBadge={section.response.statusLabel}
                    fixedCode={JSON.stringify(section.response.body, null, 2)}
                    highlightQuery={highlightQuery}
                  />
                )}
              </div>
            )}
          </div>

          {/* Global Footer */}
          <footer className="global-footer">
            <h4 className="global-footer__title">MegaShip × ShipDelight — Complete Developer Integration Spec</h4>
            <p className="global-footer__desc">
              HTTPS only (<code>Cache-Control: no-store</code> on all responses). Authenticate every request with{' '}
              <code>Authorization: Bearer sd_&lt;24-hex-chars&gt;.&lt;43-char-secret&gt;</code> and{' '}
              <code>Content-Type: application/json</code>.
            </p>
          </footer>
        </main>
      </div>

      <SearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={selectSection}
        iconMap={ICON_MAP}
      />
    </div>
  );
}
