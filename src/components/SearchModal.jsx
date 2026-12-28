import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { DOC_SECTIONS, SIDEBAR_GROUPS } from '../data/apiDocs';

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function HighlightText({ text, query }) {
  if (!text) return null;
  const trimmed = query?.trim();
  if (!trimmed) return text;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return text;

  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = String(text).split(pattern);

  return parts.map((part, i) =>
    tokens.some((t) => part.toLowerCase() === t.toLowerCase()) ? (
      <mark key={i} className="search-highlight">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function getExcerpt(text, query, maxLen = 130) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;

  const lower = clean.toLowerCase();
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let matchIdx = -1;
  for (const tok of tokens) {
    const idx = lower.indexOf(tok);
    if (idx !== -1 && (matchIdx === -1 || idx < matchIdx)) {
      matchIdx = idx;
    }
  }

  if (matchIdx === -1) {
    return `${clean.slice(0, maxLen - 1)}…`;
  }

  const start = Math.max(0, matchIdx - 40);
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

function buildSearchIndex() {
  const items = [];
  const orderedIds = SIDEBAR_GROUPS.flatMap((g) => g.items.map((i) => i.id));
  const iconBySection = {};
  for (const g of SIDEBAR_GROUPS) {
    for (const item of g.items) {
      iconBySection[item.id] = item.icon;
    }
  }

  for (const id of orderedIds) {
    const sec = DOC_SECTIONS[id];
    if (!sec) continue;
    const icon = iconBySection[id] || 'code';

    items.push({
      key: `${id}:section`,
      sectionId: id,
      sectionTitle: sec.title,
      group: sec.group,
      icon,
      kind: 'Section',
      text: `${sec.title} ${sec.subtitle || ''}`,
      snippet: sec.subtitle || '',
      weight: 4,
    });

    if (sec.bullets) {
      sec.bullets.forEach((b, idx) => {
        items.push({
          key: `${id}:bullet:${idx}`,
          sectionId: id,
          sectionTitle: sec.title,
          group: sec.group,
          icon,
          kind: b.label,
          text: `${b.label}: ${b.text}`,
          snippet: `${b.label}: ${b.text}`,
          weight: 3,
        });
      });
    }

    if (sec.enumGroups) {
      sec.enumGroups.forEach((eg, idx) => {
        const joined = eg.values.join(', ');
        items.push({
          key: `${id}:enum:${idx}`,
          sectionId: id,
          sectionTitle: sec.title,
          group: sec.group,
          icon,
          kind: eg.heading,
          text: `${eg.heading} ${joined}`,
          snippet: `${eg.heading}: ${joined}`,
          weight: 3,
        });
      });
    }

    if (sec.tables) {
      sec.tables.forEach((tbl, tIdx) => {
        tbl.rows.forEach((row, rIdx) => {
          const rowText = row
            .map((cell) => {
              if (cell && typeof cell === 'object' && 'param' in cell) {
                return cell.type ? `${cell.param} (${cell.type})` : cell.param;
              }
              return String(cell ?? '');
            })
            .filter(Boolean)
            .join(' — ');
          items.push({
            key: `${id}:table:${tIdx}:${rIdx}`,
            sectionId: id,
            sectionTitle: sec.title,
            group: sec.group,
            icon,
            kind: tbl.heading || 'Table',
            text: rowText,
            snippet: rowText,
            weight: 3,
          });
        });
      });
    }

    if (sec.urls) {
      sec.urls.forEach((u, idx) => {
        items.push({
          key: `${id}:url:${idx}`,
          sectionId: id,
          sectionTitle: sec.title,
          group: sec.group,
          icon,
          kind: u.title,
          text: `${u.title} ${u.url}`,
          snippet: u.url,
          weight: 2,
        });
      });
    }

    if (sec.codeBoxes) {
      sec.codeBoxes.forEach((box, idx) => {
        const code =
          box.fixedCode ||
          (box.snippets ? Object.values(box.snippets)[0] || '' : '');
        items.push({
          key: `${id}:code:${idx}`,
          sectionId: id,
          sectionTitle: sec.title,
          group: sec.group,
          icon,
          kind: box.title,
          text: `${box.title} ${code}`,
          snippet: code,
          weight: 1,
        });
      });
    }

    if (sec.response?.body) {
      const jsonStr = JSON.stringify(sec.response.body, null, 2);
      items.push({
        key: `${id}:response`,
        sectionId: id,
        sectionTitle: sec.title,
        group: sec.group,
        icon,
        kind: `Response (${sec.response.statusLabel || '200'})`,
        text: jsonStr,
        snippet: jsonStr,
        weight: 1,
      });
    }
  }

  return items;
}

export function SearchModal({ isOpen, onClose, onSelect, iconMap }) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const searchIndex = useMemo(() => buildSearchIndex(), []);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

  const results = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return searchIndex.filter((item) => item.kind === 'Section');
    }

    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const scored = [];
    const perSectionCount = {};

    for (const item of searchIndex) {
      const hay = `${item.sectionTitle} ${item.group} ${item.kind} ${item.text}`.toLowerCase();
      if (!tokens.every((tok) => hay.includes(tok))) continue;

      let score = item.weight;
      const titleLower = item.sectionTitle.toLowerCase();
      if (titleLower.includes(trimmed)) score += 6;
      else if (tokens.every((tok) => titleLower.includes(tok))) score += 4;
      if (item.text.toLowerCase().includes(trimmed)) score += 2;

      scored.push({ ...item, score });
    }

    scored.sort((a, b) => b.score - a.score);

    const filtered = [];
    for (const item of scored) {
      const count = perSectionCount[item.sectionId] || 0;
      if (count >= 3) continue;
      perSectionCount[item.sectionId] = count + 1;
      filtered.push(item);
      if (filtered.length >= 24) break;
    }

    return filtered;
  }, [query, searchIndex]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector('[data-active="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, isOpen]);

  if (!isOpen) return null;

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      onSelect(results[selectedIndex].sectionId, query.trim());
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="search-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search documentation"
    >
      <div className="search-modal" onClick={(e) => e.stopPropagation()}>
        <div className="search-modal__input-row">
          <Search size={17} className="search-modal__icon" />
          <input
            ref={inputRef}
            type="text"
            className="search-modal__input"
            placeholder="Search endpoints, fields, webhooks, error codes..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="Search documentation"
          />
          {query && (
            <button
              type="button"
              className="search-modal__clear"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
          <kbd className="search-kbd">ESC</kbd>
        </div>

        <div className="search-modal__results" ref={listRef} role="listbox">
          {results.length === 0 ? (
            <div className="search-modal__empty">
              No matching documentation found for <strong>&ldquo;{query}&rdquo;</strong>
            </div>
          ) : (
            results.map((item, idx) => {
              const Icon = iconMap[item.icon] || Search;
              const isSelected = idx === selectedIndex;
              const excerpt = query.trim()
                ? getExcerpt(item.snippet, query)
                : item.snippet;

              return (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-active={isSelected}
                  className={`search-result ${isSelected ? 'search-result--active' : ''}`}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => onSelect(item.sectionId, query.trim())}
                >
                  <div className="search-result__header">
                    <div className="search-result__title-wrap">
                      <Icon size={15} className="search-result__icon" />
                      <span className="search-result__title">
                        <HighlightText text={item.sectionTitle} query={query} />
                      </span>
                    </div>
                    <div className="search-result__meta">
                      {item.kind !== 'Section' && (
                        <span className="search-result__kind">{item.kind}</span>
                      )}
                      <span className="search-result__group">{item.group}</span>
                    </div>
                  </div>
                  {excerpt && (
                    <div className="search-result__snippet">
                      <HighlightText text={excerpt} query={query} />
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="search-modal__footer">
          <span>
            <kbd className="search-kbd">↑</kbd> <kbd className="search-kbd">↓</kbd> to navigate
          </span>
          <span>
            <kbd className="search-kbd">
              <CornerDownLeft size={11} />
            </kbd>{' '}
            to open
          </span>
          <span>
            <kbd className="search-kbd">Ctrl</kbd> + <kbd className="search-kbd">K</kbd> to toggle
          </span>
        </div>
      </div>
    </div>
  );
}
