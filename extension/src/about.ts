/** Raise it with every change to the extension: the popup and the page tell me when there is a newer one. */
export const VERSION = '1.7';

/** Set while building a copy for tests against another address (extension/build.ts). */
declare const __SITE__: string | undefined;
/** Our own address: the only one the extension talks to. */
export const SITE = typeof __SITE__ === 'undefined' ? 'https://youtube-iq-azure.vercel.app' : __SITE__;

/** Our page that installs and connects the extension. */
export const CONNECT_PAGE = SITE + '/#/extension';

/** Where our script runs: the only websites the extension can see. */
export const PAGES = ['https://www.youtube.com'];

/** Fixes the extension's ID, so that our page finds it and its settings stay the same on every computer. A public key: nobody has the private one. */
export const PUBLIC_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuTN1+Jt7qMPkWhLNQ6/ro1v5BbQYGw42XbViY0nfsUvxtxBH8fQQDO6BJxmxgQvZ7vdeeSkmX1X/zo18xJrchr6KxA8rOiVY2lAfT0N0EMlkvTUfXJQhiOXArFkAOpP3UeU7GobcN1oLvVKJFKA+lz2HGFf/+2TqidaMLVN5eEAVqSGcck2GNBKs+RxlLxIz+eKLo8m2JxkIHocyl3Stv2vVF46BgLFkR1LhWl1EBu2oUn8JuI+/2GnIGJjGgBUCJVN1PX3oBLp8yuDqPp5LijQiPbwyTDcsOO8tlcvVYLYBLhGL3czz4arbbAB1ecetZLHCewylFtK3RDxi5Nk20QIDAQAB';
export const EXTENSION_ID = 'lkdgacpnkkfimlifaadgakbnlcdinnfi';

/** Where the site keeps the newest extension to download. */
export const ZIP = 'youtubeiq-extension.zip';

/** How the extension stands with youtubeIQ. `signed-out`: never connected, or the key was removed. */
export type State = 'ok' | 'signed-out' | 'unreachable';

/** What our own page asks the extension, and what it says. */
export type SiteAsks = {
  hello: { version: string; state: State; /** Left out: not known yet. */ email?: string | null };
  begin: string;
  finish: boolean;
  /** Closes the window this page is in, if it is the one the extension opened over YouTube. */
  close: undefined;
  /** Whether it is. */
  over: boolean;
};
