import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { HighlightText } from './SearchModal';

const LANGUAGE_LABELS = {
  'shell-curl': 'shell-curl',
  'javascript-fetch': 'javascript-fetch',
  'python-requests': 'python-requests',
};

function CopyButton({ text, label = 'Copy to clipboard' }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      className="copy-btn"
      onClick={handleCopy}
      aria-label={label}
      title={copied ? 'Copied!' : label}
    >
      {copied ? <Check size={14} strokeWidth={2.2} /> : <Copy size={14} strokeWidth={1.8} />}
    </button>
  );
}

export function CodeBox({ title, snippets, fixedCode, statusBadge, highlightQuery = '' }) {
  const availableKeys = snippets ? Object.keys(snippets) : [];
  const [selectedLang, setSelectedLang] = useState(availableKeys[0] || 'shell-curl');

  const activeCode = fixedCode ?? (snippets ? snippets[selectedLang] || snippets[availableKeys[0]] : '');

  return (
    <div className="curl-box">
      <div className="curl-title">
        <div className="curl-title__left">
          <span>
            <HighlightText text={title} query={highlightQuery} />
          </span>
          {statusBadge && <span className="status-badge">{statusBadge}</span>}
        </div>
        <div className="curl-actions">
          <CopyButton text={activeCode} label={`Copy ${title}`} />
          {snippets && availableKeys.length > 1 && (
            <select
              className="language-dropdown"
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value)}
              aria-label="Select code language"
            >
              {availableKeys.map((key) => (
                <option key={key} value={key}>
                  {LANGUAGE_LABELS[key] || key}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      <pre className="curl-pre">
        <code className="codeblock">
          <HighlightText text={activeCode} query={highlightQuery} />
        </code>
      </pre>
    </div>
  );
}

export function UrlBox({ title, url, highlightQuery = '' }) {
  return (
    <div className="url-box">
      <div className="box-title">
        <HighlightText text={title} query={highlightQuery} />
      </div>
      <div className="box-content">
        <span className="url">
          <HighlightText text={url} query={highlightQuery} />
        </span>
        <CopyButton text={url} label={`Copy ${title}`} />
      </div>
    </div>
  );
}
