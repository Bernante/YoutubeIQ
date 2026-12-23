import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { addKeywords, MAX_KEYWORDS } from '../../server/keyword-list.ts';
import { keywordLink, keywordsLink } from './route.ts';

const FULL = `${MAX_KEYWORDS} keywords at most. Remove one first.`;

/** The keyword search box: Enter or comma makes a chip. The chips live in the link, so a reload keeps them, and adding one spends nothing. */
export function KeywordBox({ keywords }: { keywords: string[] }) {
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => { chips.current!.scrollLeft = chips.current!.scrollWidth; }, [keywords.length]); // the newest chip and the input stay in view

  function add(text: string) {
    const next = addKeywords(keywords, text);
    setDraft(next.rest);
    if (next.keywords.length > keywords.length) location.hash = keywordsLink(next.keywords);
    input.current!.setCustomValidity(next.rest ? FULL : '');
    input.current!.reportValidity();
  }
  function remove(keyword: string) {
    location.hash = keywordsLink(keywords.filter((k) => k !== keyword));
    input.current!.setCustomValidity('');
    input.current!.focus();
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft.trim()) add(draft);
    else if (keywords.length === 1) location.hash = keywordLink(keywords[0]); // a second Enter searches one keyword
  }
  /** A pasted list, one keyword a line: an input would join the lines. */
  function paste(e: ClipboardEvent) {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\n')) return;
    e.preventDefault();
    add(`${draft},${text}`);
  }
  const backspace = (e: KeyboardEvent) => { if (e.key === 'Backspace' && !draft && keywords.length) remove(keywords.at(-1)!); };

  return (
    <form className="search" role="search" onSubmit={submit} noValidate
      title={`Enter or comma adds a keyword, up to ${MAX_KEYWORDS}. Adding is free: you see the cost before anything is searched.`}>
      <Search size={18} aria-hidden />
      <div className="search-chips" ref={chips}>
        {keywords.map((k) => (
          <span key={k} className="pill search-chip">{k}
            <button type="button" className="chip-x" onClick={() => remove(k)} aria-label={`Remove ${k}`}><X size={14} aria-hidden /></button>
          </span>
        ))}
        <input ref={input} value={draft} placeholder={keywords.length ? 'Add more...' : 'Search for a winning keyword'} aria-label="Add a keyword" enterKeyHint="enter"
          onChange={(e) => { e.target.setCustomValidity(''); if (e.target.value.includes(',') && keywords.length < MAX_KEYWORDS) add(e.target.value); else setDraft(e.target.value); }}
          onKeyDown={backspace} onPaste={paste} />
      </div>
    </form>
  );
}
