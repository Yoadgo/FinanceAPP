/* שם וסמל לכל נייר. הסמלים ב-assets/logos (us-stock-logos, רישיון MIT).
   נייר שלא ברשימה: בלי שם, ואותיות במקום סמל. */
const NAMES = {
  AAPL: 'Apple', AMD: 'Advanced Micro Devices', AMZN: 'Amazon', AVGO: 'Broadcom', BE: 'Bloom Energy', BMNR: 'BitMine Immersion', CIFR: 'Cipher Mining',
  CRWD: 'CrowdStrike', CRWV: 'CoreWeave', ETHA: 'iShares Ethereum Trust', GOOG: 'Alphabet', GOOGL: 'Alphabet', HOOD: 'Robinhood', HPE: 'Hewlett Packard Enterprise',
  IBIT: 'iShares Bitcoin Trust', INTC: 'Intel', INVZ: 'Innoviz', IREN: 'IREN Limited', ISRG: 'Intuitive Surgical', IVV: 'iShares Core S&P 500', MBLY: 'Mobileye',
  MRVL: 'Marvell', MSFT: 'Microsoft', NBIS: 'Nebius', NFLX: 'Netflix', NIO: 'NIO', NOW: 'ServiceNow', NVDA: 'NVIDIA', ONDS: 'Ondas', OPEN: 'Opendoor', ORCL: 'Oracle',
  PLTR: 'Palantir', QQQ: 'Invesco QQQ', RKLB: 'Rocket Lab', RKT: 'Rocket Companies', SCHW: 'Charles Schwab', SNDK: 'SanDisk', SPCX: 'SpaceX', TQQQ: 'ProShares UltraPro QQQ', TSLA: 'Tesla', ZS: 'Zscaler',
};
const NO_LOGO = new Set(['ETHA', 'IBIT', 'IVV', 'QQQ', 'TQQQ']);

export const companyName = sym => NAMES[sym] || '';
export const logoUrl = sym => (NAMES[sym] && !NO_LOGO.has(sym) ? `assets/logos/${sym === 'GOOG' ? 'GOOGL' : sym}.png` : null);
