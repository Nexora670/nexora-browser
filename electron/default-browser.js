'use strict';

// Windows integration: make Nexora Browser selectable as the default browser
// and open http/https links passed on the command line.
//
// Windows 10/11 does not let an app silently become the default browser.
// Nexora registers itself as a browser candidate; the user picks it in
// Windows Settings (Default apps -> Web browser).

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BROWSER_NAME = 'Nexora Browser';
const BROWSER_DESCRIPTION = 'Nexora Browser - Browser im Nexora-Stil mit Werbeblocker';
const COMPANY_NAME = 'Nexora670';
const PROG_ID = 'NexoraBrowserHTML';
const PROTOCOLS = ['http', 'https'];

const REG = {
  clientKey: String.raw`Software\Clients\StartMenuInternet\Nexora Browser`,
  capabilitiesKey: String.raw`Software\Clients\StartMenuInternet\Nexora Browser\Capabilities`,
  progIdKey: String.raw`Software\Classes\NexoraBrowserHTML`,
  registeredApplications: String.raw`Software\RegisteredApplications`,
  urlAssociations: String.raw`Software\Microsoft\Windows\Shell\Associations\UrlAssociations`,
};

function runReg(args) {
  return execFileSync('reg.exe', args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

// Reads a single value from the 64-bit registry view. Returns null when the
// key or value does not exist. DWORD values are returned in decimal.
function queryRegValue(hive, key, valueName = null) {
  const args = valueName == null
    ? ['query', `${hive}\\${key}`, '/ve', '/reg:64']
    : ['query', `${hive}\\${key}`, '/v', valueName, '/reg:64'];
  let output;
  try {
    output = runReg(args);
  } catch {
    return null;
  }
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s*(\S.*?)\s{2,}(REG_(?:SZ|EXPAND_SZ|DWORD|QWORD|BINARY|MULTI_SZ|NONE))\s*(.*?)\s*$/i.exec(line);
    if (!match) continue;
    if (valueName != null && match[1].trim().toLowerCase() !== valueName.toLowerCase()) continue;
    if (/^REG_DWORD$/i.test(match[2])) {
      const raw = match[3].trim();
      const parsed = /^0x[0-9a-f]+$/i.test(raw) ? Number.parseInt(raw, 16) : Number.parseInt(raw, 10);
      return Number.isFinite(parsed) ? String(parsed) : null;
    }
    return match[3];
  }
  return null;
}

function normalizeForCompare(value) {
  return String(value || '').trim().toLowerCase();
}

function regString(value) {
  return `"${String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`;
}

function buildRegistrationRegFile(exePath, scope = 'HKCU') {
  // .reg files need full root key names (HKEY_CURRENT_USER), not abbreviations.
  const root = scope === 'HKLM' ? 'HKEY_LOCAL_MACHINE' : 'HKEY_CURRENT_USER';
  const command = `"${exePath}" "%1"`;
  const icon = `${exePath},0`;
  const lines = [
    'Windows Registry Editor Version 5.00',
    '',
    `[${root}\\${REG.clientKey}]`,
    `@=${regString(BROWSER_NAME)}`,
    `"LocalizedString"=${regString(BROWSER_NAME)}`,
    '',
    `[${root}\\${REG.clientKey}\\DefaultIcon]`,
    `@=${regString(icon)}`,
    '',
    `[${root}\\${REG.clientKey}\\shell\\open\\command]`,
    `@=${regString(`"${exePath}"`)}`,
    '',
    `[${root}\\${REG.capabilitiesKey}]`,
    `"ApplicationName"=${regString(BROWSER_NAME)}`,
    `"ApplicationDescription"=${regString(BROWSER_DESCRIPTION)}`,
    `"ApplicationIcon"=${regString(icon)}`,
    '',
    `[${root}\\${REG.capabilitiesKey}\\Startmenu]`,
    `"StartMenuInternet"=${regString(BROWSER_NAME)}`,
    '',
    `[${root}\\${REG.capabilitiesKey}\\URLAssociations]`,
    ...PROTOCOLS.map((protocol) => `"${protocol}"=${regString(PROG_ID)}`),
    '',
    `[${root}\\${REG.progIdKey}]`,
    `@=${regString('Nexora Browser Webseite')}`,
    '"URL Protocol"=""',
    '',
    `[${root}\\${REG.progIdKey}\\DefaultIcon]`,
    `@=${regString(icon)}`,
    '',
    `[${root}\\${REG.progIdKey}\\Application]`,
    `"ApplicationName"=${regString(BROWSER_NAME)}`,
    `"ApplicationDescription"=${regString(BROWSER_DESCRIPTION)}`,
    `"ApplicationIcon"=${regString(icon)}`,
    `"ApplicationCompany"=${regString(COMPANY_NAME)}`,
    '',
    `[${root}\\${REG.progIdKey}\\shell\\open\\command]`,
    `@=${regString(command)}`,
    '',
    `[${root}\\${REG.registeredApplications}]`,
    `"${BROWSER_NAME}"=${regString(REG.capabilitiesKey)}`,
    '',
  ];
  return lines.join('\r\n');
}

function isRegistrationForExecutable(hive, exePath) {
  if (hive !== 'HKCU' && hive !== 'HKLM') return false;
  const registered = queryRegValue(hive, REG.registeredApplications, BROWSER_NAME);
  if (!registered || normalizeForCompare(registered) !== normalizeForCompare(REG.capabilitiesKey)) return false;
  const association = queryRegValue(hive, `${REG.capabilitiesKey}\\URLAssociations`, 'http');
  if (!association || normalizeForCompare(association) !== normalizeForCompare(PROG_ID)) return false;
  const command = queryRegValue(hive, `${REG.progIdKey}\\shell\\open\\command`);
  if (command == null) return false;
  return normalizeForCompare(command) === normalizeForCompare(`"${exePath}" "%1"`);
}

function hasHkcuRegistration() {
  return (
    queryRegValue('HKCU', REG.registeredApplications, BROWSER_NAME) != null ||
    queryRegValue('HKCU', `${REG.progIdKey}\\shell\\open\\command`) != null ||
    queryRegValue('HKCU', REG.clientKey) != null
  );
}

function removeHkcuRegistration() {
  let removed = false;
  for (const args of [
    ['delete', `HKCU\\${REG.registeredApplications}`, '/v', BROWSER_NAME, '/f'],
    ['delete', `HKCU\\${REG.clientKey}`, '/f'],
    ['delete', `HKCU\\${REG.progIdKey}`, '/f'],
  ]) {
    try {
      runReg(args);
      removed = true;
    } catch {
      /* key or value was not present */
    }
  }
  return removed;
}

// Registers Nexora as a browser candidate for the current user. Uses an
// existing per-machine registration when it already points to this executable,
// so the app is not listed twice in Windows Settings. In that case stale HKCU
// entries are removed because HKCU\Software\Classes wins in the merged HKCR
// view and would otherwise launch an old portable copy instead.
function ensureWindowsBrowserRegistration(exePath) {
  if (process.platform !== 'win32') return { scope: null, wrote: false, cleanedUser: false };
  const exe = path.resolve(String(exePath || process.execPath));
  if (isRegistrationForExecutable('HKLM', exe)) {
    const cleanedUser = hasHkcuRegistration() ? removeHkcuRegistration() : false;
    return { scope: 'HKLM', wrote: false, cleanedUser };
  }
  if (isRegistrationForExecutable('HKCU', exe)) return { scope: 'HKCU', wrote: false, cleanedUser: false };

  const content = buildRegistrationRegFile(exe, 'HKCU');
  const tempFile = path.join(os.tmpdir(), `nexora-browser-${process.pid}-${Date.now()}.reg`);
  try {
    const bom = Buffer.from([0xff, 0xfe]);
    fs.writeFileSync(tempFile, Buffer.concat([bom, Buffer.from(content, 'utf16le')]));
    runReg(['import', tempFile]);
  } finally {
    try {
      fs.unlinkSync(tempFile);
    } catch {
      /* temp file already gone */
    }
  }

  if (!isRegistrationForExecutable('HKCU', exe)) {
    throw new Error('Browser registration could not be verified');
  }
  return { scope: 'HKCU', wrote: true, cleanedUser: false };
}

function readUserChoiceProgId(protocol) {
  const base = `${REG.urlAssociations}\\${protocol}`;
  // Windows 11 24H2+ stores the active choice in UserChoiceLatest (either as
  // a direct ProgId value or nested under a ProgId subkey). Windows 10 and
  // older Windows 11 builds use UserChoice.
  for (const key of [`${base}\\UserChoiceLatest`, `${base}\\UserChoiceLatest\\ProgId`, `${base}\\UserChoice`]) {
    const progId = queryRegValue('HKCU', key, 'ProgId');
    if (progId) return progId.trim();
  }
  return null;
}

function isWindowsDefaultBrowser() {
  if (process.platform !== 'win32') return false;
  return PROTOCOLS.every((protocol) => normalizeForCompare(readUserChoiceProgId(protocol)) === normalizeForCompare(PROG_ID));
}

function getWindowsBuildInfo() {
  const parts = os.release().split('.').map((part) => Number.parseInt(part, 10));
  const build = Number.isFinite(parts[2]) ? parts[2] : 0;
  const ubrRaw = queryRegValue('HKLM', String.raw`SOFTWARE\Microsoft\Windows NT\CurrentVersion`, 'UBR');
  const ubr = Number.parseInt(ubrRaw || '0', 10) || 0;
  return { build, ubr };
}

function supportsAppDefaultSettingsDeepLink(build, ubr) {
  if (build >= 22631) return true;
  if (build === 22621) return ubr >= 1555;
  if (build === 22000) return ubr >= 1817;
  return false;
}

function getDefaultAppsSettingsUrl(scope = 'HKCU') {
  const { build, ubr } = getWindowsBuildInfo();
  if (supportsAppDefaultSettingsDeepLink(build, ubr)) {
    const param = scope === 'HKLM' ? 'registeredAppMachine' : 'registeredAppUser';
    return `ms-settings:defaultapps?${param}=${encodeURIComponent(BROWSER_NAME)}`;
  }
  return 'ms-settings:defaultapps';
}

// Returns the http/https URLs passed to Nexora by Windows (or another app).
function extractBrowserUrls(argv, limit = 20) {
  const urls = [];
  for (const value of Array.isArray(argv) ? argv : []) {
    if (typeof value !== 'string') continue;
    const arg = value.trim();
    if (!/^https?:\/\//i.test(arg)) continue;
    try {
      const parsed = new URL(arg);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
        urls.push(parsed.href);
        if (urls.length >= limit) break;
      }
    } catch {
      /* not a valid URL */
    }
  }
  return urls;
}

module.exports = {
  BROWSER_NAME,
  PROG_ID,
  buildRegistrationRegFile,
  ensureWindowsBrowserRegistration,
  extractBrowserUrls,
  getDefaultAppsSettingsUrl,
  getWindowsBuildInfo,
  isRegistrationForExecutable,
  isWindowsDefaultBrowser,
  supportsAppDefaultSettingsDeepLink,
};
