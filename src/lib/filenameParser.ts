import { Equipment } from '@/types';

const normalizeToken = (val: string) => (val || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

const MONTH_NAME_MAP: Record<string, string> = {
  ene: '01',
  jan: '01',
  feb: '02',
  mar: '03',
  abr: '04',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  ago: '08',
  aug: '08',
  sep: '09',
  set: '09',
  sept: '09',
  oct: '10',
  nov: '11',
  dic: '12',
  dec: '12'
};

const pad2 = (n: number | string) => String(n).padStart(2, '0');

const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  if (year < 2000 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
};

const isPlainDateString = (token: string): boolean => {
  return (
    /^(20\d{2})[-_/.](0?[1-9]|1[0-2])[-_/.](0?[1-9]|[12]\d|3[01])$/.test(token) ||
    /^(0?[1-9]|[12]\d|3[01])[-_/.](0?[1-9]|1[0-2])[-_/.](20\d{2})$/.test(token) ||
    /^(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(token) ||
    /^(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])(20\d{2})$/.test(token)
  );
};

/**
 * Splits a filename (without extension) into structured parts when formatted with
 * " - " or "_" delimiters (e.g. "MFFL-26-09-002 - XZZS33457 - VENTILADOR" or
 * "RP2026-09-0030_11080427_SK600I_2026-09-15").
 */
const splitStructuredFilename = (cleanName: string): { delimiter: 'dash' | 'underscore' | 'none'; parts: string[] } => {
  const dashParts = cleanName.split(/\s+-\s+/).map(p => p.trim()).filter(Boolean);
  if (dashParts.length >= 2) {
    return { delimiter: 'dash', parts: dashParts };
  }
  const underParts = cleanName.split(/_+/).map(p => p.trim()).filter(Boolean);
  if (underParts.length >= 2) {
    return { delimiter: 'underscore', parts: underParts };
  }
  return { delimiter: 'none', parts: [cleanName] };
};

/**
 * Extracts report number/code from filenames such as:
 * - "MFFL-26-09-002 - XZZS33457 - VENTILADOR.pdf" -> "MFFL-26-09-002"
 * - "RP2026-09-0030_11080427_SK600I_2026-09-15.pdf" -> "RP2026-09-0030"
 */
export const extractReportNumberFromFilename = (filename: string, fallback: string): string => {
  const clean = filename.replace(/\.[^/.]+$/, '').trim();
  if (!clean) return fallback;

  const { delimiter, parts } = splitStructuredFilename(clean);
  if (delimiter !== 'none' && parts.length >= 2) {
    const firstSeg = parts[0];
    if (
      /^[A-Za-z0-9]{2,}(?:[-_][A-Za-z0-9]+)*$/.test(firstSeg) &&
      /\d/.test(firstSeg) &&
      !isPlainDateString(firstSeg) &&
      firstSeg.length <= 40
    ) {
      return firstSeg.toUpperCase();
    }
  }

  const leadingCodeMatch = clean.match(/^([A-Za-z]{1,12}[A-Za-z0-9]*(?:-[A-Za-z0-9]{1,12}){1,5})(?=[\s_]|$)/);
  if (leadingCodeMatch && /\d/.test(leadingCodeMatch[1]) && !isPlainDateString(leadingCodeMatch[1])) {
    return leadingCodeMatch[1].toUpperCase();
  }

  const keywordMatch = clean.match(/(?:RP|MP|MC|CAL|REP|NRO|CERT|DOC|OT)[-_# ]*([a-zA-Z0-9-]+)/i);
  if (keywordMatch && keywordMatch[1]) {
    return keywordMatch[0].toUpperCase().replace(/\s+/g, '-');
  }

  return fallback;
};

const findLastDateInText = (text: string): string | null => {
  if (!text) return null;

  // Helper to return the last valid regex match using custom mapper
  const tryPattern = (regex: RegExp, mapper: (m: RegExpExecArray) => [number, number, number] | null): string | null => {
    let lastValid: string | null = null;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const parsed = mapper(m);
      if (parsed) {
        const [y, mo, d] = parsed;
        if (isValidCalendarDate(y, mo, d)) {
          lastValid = `${y}-${pad2(mo)}-${pad2(d)}`;
        }
      }
      // Step back one index in case trailing delimiter is shared with next candidate
      if (regex.lastIndex > 0) regex.lastIndex -= 1;
    }
    return lastValid;
  };

  // 1. YYYY-MM-DD / YYYY_MM_DD / YYYY.MM.DD / YYYY/MM/DD
  const iso = tryPattern(
    /(?:^|[^0-9])(20\d{2})[-_/.](0?[1-9]|1[0-2])[-_/.](0?[1-9]|[12]\d|3[01])(?:$|[^0-9])/g,
    m => [Number(m[1]), Number(m[2]), Number(m[3])]
  );
  if (iso) return iso;

  // 2. DD-MM-YYYY / DD_MM_YYYY / DD.MM.YYYY / DD/MM/YYYY
  const dmy = tryPattern(
    /(?:^|[^0-9])(0?[1-9]|[12]\d|3[01])[-_/.](0?[1-9]|1[0-2])[-_/.](20\d{2})(?:$|[^0-9])/g,
    m => [Number(m[3]), Number(m[2]), Number(m[1])]
  );
  if (dmy) return dmy;

  // 3. YYYYMMDD compact
  const compactIso = tryPattern(
    /(?:^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:$|[^0-9])/g,
    m => [Number(m[1]), Number(m[2]), Number(m[3])]
  );
  if (compactIso) return compactIso;

  // 4. DDMMYYYY compact
  const compactDmy = tryPattern(
    /(?:^|[^0-9])(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])(20\d{2})(?:$|[^0-9])/g,
    m => [Number(m[3]), Number(m[2]), Number(m[1])]
  );
  if (compactDmy) return compactDmy;

  // 5. DD-MMM-YYYY or DDMMMYYYY (Spanish/English short month names)
  const monthText = tryPattern(
    /(?:^|[^a-zA-Z0-9])(0?[1-9]|[12]\d|3[01])[-_/. ]?(ene|jan|feb|mar|abr|apr|may|jun|jul|ago|aug|sept|sep|set|oct|nov|dic|dec)[-_/. ]?(20\d{2}|2\d|3\d)(?:$|[^a-zA-Z0-9])/gi,
    m => {
      const monthStr = MONTH_NAME_MAP[m[2].toLowerCase()];
      if (!monthStr) return null;
      const rawYear = Number(m[3]);
      const fullYear = rawYear < 100 ? 2000 + rawYear : rawYear;
      return [fullYear, Number(monthStr), Number(m[1])];
    }
  );
  if (monthText) return monthText;

  // 6. DD-MM-YY / DD_MM_YY (2-digit year 20..39)
  const dmyShort = tryPattern(
    /(?:^|[^0-9])(0?[1-9]|[12]\d|3[01])[-_/.](0?[1-9]|1[0-2])[-_/.](2\d|3\d)(?:$|[^0-9])/g,
    m => [2000 + Number(m[3]), Number(m[2]), Number(m[1])]
  );
  if (dmyShort) return dmyShort;

  return null;
};

/**
 * Extracts a YYYY-MM-DD date from the filename (handling "_" separators properly,
 * avoiding confusion with leading report codes like "RP2026-09-0030_11080427_SK600I_2026-09-15.pdf").
 */
export const extractDateFromFilename = (
  filename: string,
  fallbackDate: string
): { date: string; autoDetected: boolean } => {
  const clean = filename.replace(/\.[^/.]+$/, '').trim();
  if (!clean) {
    return { date: fallbackDate, autoDetected: false };
  }

  const { delimiter, parts } = splitStructuredFilename(clean);

  // Check trailing segment(s) first if structured (e.g. "..._2026-09-15" or "..._2026_09_15")
  if (delimiter !== 'none' && parts.length >= 2) {
    const lastSeg = parts[parts.length - 1];
    const fromLast = findLastDateInText(lastSeg);
    if (fromLast) {
      return { date: fromLast, autoDetected: true };
    }

    // If the date itself used underscores (e.g. "..._SK600I_2026_09_15"), inspect last 3 segments joined
    if (delimiter === 'underscore' && parts.length >= 4) {
      const lastThree = parts.slice(-3).join('_');
      const fromLastThree = findLastDateInText(lastThree);
      if (fromLastThree) {
        return { date: fromLastThree, autoDetected: true };
      }
    }

    // Fallback: search everything except leading report code segment
    const firstSeg = parts[0];
    const hasLeadingReportCode =
      /^[A-Za-z0-9]{2,}(?:[-_][A-Za-z0-9]+)*$/.test(firstSeg) &&
      /\d/.test(firstSeg) &&
      !isPlainDateString(firstSeg);

    const remainder = hasLeadingReportCode
      ? parts.slice(1).join(delimiter === 'dash' ? ' - ' : '_')
      : clean;

    const fromRemainder = findLastDateInText(remainder);
    if (fromRemainder) {
      return { date: fromRemainder, autoDetected: true };
    }
  } else {
    const fromWhole = findLastDateInText(clean);
    if (fromWhole) {
      return { date: fromWhole, autoDetected: true };
    }
  }

  return { date: fallbackDate, autoDetected: false };
};

export const inferReportTypeFromFilename = (
  filename: string,
  fallbackType: 'preventive' | 'corrective' | 'calibration'
): 'preventive' | 'corrective' | 'calibration' => {
  const lower = filename.toLowerCase();
  if (
    lower.includes('calibrac') ||
    lower.includes('metrolog') ||
    lower.includes('certific') ||
    lower.includes('calificacion') ||
    lower.includes('calificación')
  ) {
    return 'calibration';
  }
  if (
    lower.includes('correctiv') ||
    lower.includes('falla') ||
    lower.includes('reparac') ||
    lower.includes('danio') ||
    lower.includes('daño')
  ) {
    return 'corrective';
  }
  if (lower.includes('preventiv')) {
    return 'preventive';
  }
  return fallbackType;
};

/**
 * Matches an equipment item from filename serial or assetNumber.
 * Supports both "CODIGO - SERIAL - EQUIPO" and "CODIGO_SERIAL_EQUIPO_FECHA".
 */
export const matchEquipmentFromFilename = (
  filename: string,
  equipmentList: Equipment[]
): Equipment | undefined => {
  const clean = filename.replace(/\.[^/.]+$/, '').trim();
  if (!clean) return undefined;

  const { delimiter, parts } = splitStructuredFilename(clean);
  const activePool = equipmentList.filter(e => e.serial || e.assetNumber);

  // Prioritize the second segment (serial slot) when structured
  if (delimiter !== 'none' && parts.length >= 2) {
    const serialSegment = parts[1];
    const normSeg = normalizeToken(serialSegment);
    if (normSeg.length >= 3) {
      const exactSerial = activePool.filter(eq => normalizeToken(eq.serial || '') === normSeg);
      if (exactSerial.length === 1) return exactSerial[0];

      // Handle compound serials like "FMA028743BG-FMAO06770BG"
      const subTokens = serialSegment
        .split(/[-_/,\s]+/)
        .map(normalizeToken)
        .filter(t => t.length >= 4);
      if (subTokens.length > 0) {
        const subMatches = activePool.filter(eq => {
          const s = normalizeToken(eq.serial || '');
          return s.length >= 4 && subTokens.some(tok => s === tok || s.includes(tok) || tok.includes(s));
        });
        if (subMatches.length === 1) return subMatches[0];
      }

      const exactAsset = activePool.filter(eq => normalizeToken(eq.assetNumber || '') === normSeg);
      if (exactAsset.length === 1) return exactAsset[0];
    }
  }

  // Exclude leading report code segment so report codes don't collide with serials
  const searchTarget =
    delimiter !== 'none' && parts.length >= 2 ? parts.slice(1).join(' ') : clean;
  const normalizedFile = normalizeToken(searchTarget);
  if (!normalizedFile) return undefined;

  const serialMatches = activePool.filter(eq => {
    const s = normalizeToken(eq.serial || '');
    return s.length >= 4 && normalizedFile.includes(s);
  });
  if (serialMatches.length === 1) return serialMatches[0];

  const assetMatches = activePool.filter(eq => {
    const a = normalizeToken(eq.assetNumber || '');
    return a.length >= 4 && normalizedFile.includes(a);
  });
  if (assetMatches.length === 1) return assetMatches[0];

  return undefined;
};
