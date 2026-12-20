import { useEffect } from 'react';
import { Gift, X } from 'lucide-react';

const JOIN = 'https://app.vidiq.com/affiliates';
const close = () => { location.hash = '#/feed'; }; // where vidIQ's own X leads (seen live 2026-12-20)

/** vidIQ's Affiliate Center (measured live 2026-12-20, 672 wide): its own program, so joining happens on its page. */
export function Affiliates() {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);
  return (
    <div className="add-channel-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <dialog className="affiliate" open aria-modal aria-labelledby="affiliate-title">
        <button className="affiliate-x" aria-label="Close" onClick={close} autoFocus><X size={20} aria-hidden /></button>
        <header><Gift size={72} aria-hidden /><h2 id="affiliate-title">Affiliate Center</h2></header>
        <p className="affiliate-pitch">Earn money when someone uses<br />your Referral link to buy a vidIQ plan.</p>
        <a className="affiliate-slug" href={JOIN} target="_blank" rel="noreferrer">vidiq.com/<span>Choose your referral URL</span></a>
        <a className="affiliate-join" href={JOIN} target="_blank" rel="noreferrer">ENROLL NOW</a>
        <a className="affiliate-login" href={JOIN} target="_blank" rel="noreferrer">Already have an account? Login here.</a>
        <p className="affiliate-terms">Before signing up as an affiliate, you can review<br /><a href="https://vidiq.com/the-vidiq-affiliate-program-agreement/" target="_blank" rel="noreferrer">vidIQ's affiliate program agreement.</a></p>
      </dialog>
    </div>
  );
}
