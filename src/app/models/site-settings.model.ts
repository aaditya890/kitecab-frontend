/** Contact details shown on the website. Defaults come from site.config.ts; admin can override them in Settings. */
export interface ContactInfo {
  /** E.164, e.g. +916263676216 */
  phone: string;
  /** Human format, e.g. +91 62636 76216 */
  phoneDisplay: string;
  /** Digits with country code, e.g. 916263676216 */
  whatsapp: string;
  email: string;
  address: {
    line: string;
    city: string;
    region: string;
    postalCode: string;
    country: string;
  };
}

/** A row of the public `settings` table. */
export interface SettingRow {
  key: string;
  value: unknown;
}
