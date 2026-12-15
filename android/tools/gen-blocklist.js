'use strict';

// Builds android/app/src/main/assets/blocklist.txt from the same public
// filter lists that the desktop app uses. Run with: node android/tools/gen-blocklist.js
//
// The list is domain-level. Important CDNs, font hosts, payment providers and
// login domains are excluded so that a blocked parent domain cannot break
// unrelated sites. Subdomains of a listed domain are blocked by the app.

const fs = require('fs');
const path = require('path');

const sources = [
  ['brave-specific', 'https://cdn.jsdelivr.net/gh/brave/adblock-lists@master/brave-lists/brave-specific.txt'],
  ['brave-social', 'https://cdn.jsdelivr.net/gh/brave/adblock-lists@master/brave-lists/brave-social.txt'],
  ['easylist', 'https://cdn.jsdelivr.net/gh/ghostery/adblocker@master/packages/adblocker/assets/easylist/easylist.txt'],
  ['easyprivacy', 'https://cdn.jsdelivr.net/gh/ghostery/adblocker@master/packages/adblocker/assets/easylist/easyprivacy.txt']
];

// Domains that must never be blocked as a whole. This keeps CDNs, fonts,
// payment, login and media infrastructure working on third-party sites.
const extra = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com',
  'google-analytics.com', 'googletagmanager.com', 'googletagservices.com',
  'adservice.google.com', 'pagead2.googlesyndication.com',
  'securepubads.g.doubleclick.net', 'stats.g.doubleclick.net', 'ad.doubleclick.net',
  'facebook.net', 'connect.facebook.net', 'scorecardresearch.com', 'quantserve.com',
  'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'adsrvr.org',
  'rubiconproject.com', 'pubmatic.com', 'openx.net', 'casalemedia.com',
  'adnxs.com', 'moatads.com', 'amazon-adsystem.com', 'media.net', 'hotjar.com',
  'mixpanel.com', 'segment.io', 'amplitude.com', 'appsflyer.com', 'adjust.com',
  'onesignal.com', 'inmobi.com', 'applovin.com', 'vungle.com', 'chartboost.com',
  'ironsrc.com', 'adcolony.com', 'startapp.com', 'fyber.com', 'smaato.com',
  'adform.net', 'smartadserver.com', '33across.com', 'bidswitch.net',
  'sharethrough.com', 'triplelift.com', 'teads.tv', 'spotxchange.com',
  'springserve.com', 'freewheel.tv'
];

const allow = [
  'google.com', 'google.de', 'google.co.uk', 'google.fr', 'google.es',
  'google.it', 'google.nl', 'google.pl', 'google.ca', 'google.com.au',
  'google.co.jp', 'googleapis.com', 'gstatic.com', 'googleusercontent.com',
  'googlevideo.com', 'ggpht.com', 'gmail.com', 'youtube.com', 'ytimg.com',
  'amazon.com', 'media-amazon.com', 'ssl-images-amazon.com', 'amazonaws.com',
  'cloudfront.net', 'akamai.net', 'akamaihd.net', 'akamaized.net',
  'edgekey.net', 'edgesuite.net', 'fastly.net', 'fastlylb.net',
  'jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'cloudflare.com',
  'cloudflare-dns.com', 'bootstrapcdn.com', 'jquery.com', 'fontawesome.com',
  'typekit.net', 'adobe.com', 'paypal.com', 'paypalobjects.com', 'stripe.com',
  'stripe.net', 'github.com', 'githubusercontent.com', 'wikipedia.org',
  'wikimedia.org', 'mozilla.org', 'apple.com', 'icloud.com', 'microsoft.com',
  'live.com', 'office.com', 'office.net', 'outlook.com', 'hotmail.com',
  'msn.com', 'bing.com', 'yahoo.com', 'yimg.com', 'brave.com',
  'search.brave.com', 'duckduckgo.com', 'ecosia.org', 'startpage.com',
  'qwant.com', 'yandex.ru', 'yandex.net', 'ya.ru', 'vk.com', 'vk.ru',
  'ok.ru', 'mail.ru', 'shopify.com', 'shopifycdn.com', 'wp.com',
  'wordpress.com', 'gravatar.com', 'vimeo.com', 'vimeocdn.com', 'twitch.tv',
  'ttvnw.net', 'discord.com', 'discordapp.com', 'discordapp.net',
  'telegram.org', 't.me', 'whatsapp.com', 'whatsapp.net', 'signal.org',
  'zoom.us', 'slack.com', 'slack-edge.com', 'dropbox.com',
  'dropboxusercontent.com', 'box.com', 'boxcdn.net', 'onedrive.com',
  'sharepoint.com', 'archive.org', 'stackoverflow.com', 'stackexchange.com',
  'sstatic.net', 'npmjs.com', 'npmjs.org', 'imgur.com', 'giphy.com',
  'tenor.com', 'cloudinary.com', 'imgix.net', 'jwplayer.com', 'jwplatform.com',
  'brightcove.net', 'mux.com', 'scdn.co', 'spotifycdn.com', 'soundcloud.com',
  'sndcdn.com', 'licdn.com', 'licdn.net', 'pinimg.com', 'redd.it',
  'redditmedia.com', 'redditstatic.com', 'twimg.com', 'fbcdn.net',
  'cdninstagram.com', 'tiktokcdn.com', 'sentry.io', 'sentry-cdn.com',
  'newrelic.com', 'nr-data.net', 'datadoghq.com', 'datadoghq-browser-agent.com',
  'llnwd.net', 'cdn77.org', 'cachefly.net', 'stackpathdns.com',
  'netdna-cdn.com', 'maxcdn.com', 'keycdn.com', 'b-cdn.net', 'bunny.net',
  'bunnycdn.com'
];

function isAllowed(domain) {
  return allow.some((allowed) => domain === allowed || domain.endsWith('.' + allowed));
}

(async () => {
  const domains = new Set(extra);
  const exceptions = new Set();

  for (const [name, url] of sources) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(name + ': HTTP ' + response.status);
    }
    const text = await response.text();
    let count = 0;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('!') || line.startsWith('#') || line.startsWith('[')) {
        continue;
      }
      if (line.startsWith('@@')) {
        const exception = line.match(/^@@\|\|([a-z0-9.-]+\.[a-z]{2,})\^/i);
        if (exception) {
          exceptions.add(exception[1].toLowerCase().replace(/\.$/, ''));
        }
        continue;
      }
      let match = line.match(/^\|\|([a-z0-9.-]+\.[a-z]{2,})\^/i);
      if (match) {
        const options = line.slice(match[0].length);
        if (options.startsWith('$')) {
          const flags = options.slice(1);
          // Site-specific and first-party-only rules would overblock when applied globally.
          if (flags.includes('domain=') || flags.includes('~third-party')) {
            continue;
          }
        }
      } else {
        match = line.match(/^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([a-z0-9.-]+\.[a-z]{2,})$/i);
      }
      if (!match) {
        continue;
      }
      const domain = match[1].toLowerCase().replace(/\.$/, '');
      if (domain.length < 4 || domain.includes('*') || domain.includes('/')) {
        continue;
      }
      domains.add(domain);
      count++;
    }
    console.log(name + ': ' + count + ' domains');
  }

  for (const domain of exceptions) {
    domains.delete(domain);
  }

  let removed = 0;
  for (const domain of [...domains]) {
    if (isAllowed(domain)) {
      domains.delete(domain);
      removed++;
    }
  }

  // Ad subdomains of an otherwise allowed domain must stay blocked.
  for (const domain of ['adservice.google.com']) {
    domains.add(domain);
  }

  const sorted = [...domains].sort();
  const output = '# Nexora Browser Android blocklist\n' +
    '# Generated ' + new Date().toISOString().slice(0, 10) +
    ' from Brave Specific, Brave Social, EasyList and EasyPrivacy.\n' +
    '# Important CDNs, fonts, payment and login domains are excluded.\n' +
    '# One domain per line; subdomains are blocked too.\n' +
    sorted.join('\n') + '\n';

  const target = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'blocklist.txt');
  fs.writeFileSync(target, output);
  console.log('exceptions: ' + exceptions.size + ' domains');
  console.log('allowlist removed: ' + removed + ' domains');
  console.log('total: ' + sorted.length + ' domains, ' + output.length + ' bytes');
  console.log('written: ' + target);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
