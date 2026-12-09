import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const pending = new Map();
const unavailable = new Map();
const waiting = [];
let running = 0;
const artPaths = {
  'Topaz Charm': 'Art/2DItems/Charms/Basetypes/TopazCharm.webp',
  'Thawing Charm': 'Art/2DItems/Charms/Basetypes/ThawingCharm.webp',
  'Pearl Ring': 'Art/2DItems/Rings/Basetypes/PearlRing.webp',
  'Bloodstone Amulet': 'Art/2DItems/Amulets/Basetypes/BloodstoneAmulet.webp',
  'Amor Mandragora': 'Art/2DItems/Offhand/Talismans/Uniques/AmorMandragora.webp',
  'Changeling Talisman': 'Art/2DItems/Offhand/Talismans/ChangelingTalisman.webp',
  'Frost Bomb': 'art/2dart/skillicons/4k/sorceressfrostbomb.webp',
  'Living Lightning': 'art/2dart/skillicons/support/4k/livinglightningsupport.webp',
  'Bidding I': 'art/2dart/skillicons/support/4k/biddingsupport.webp',
  Malice: 'art/2dart/skillicons/4k/maliceweaponskill.webp',
  'Raise Shield': 'art/2dart/skillicons/4k/bruteshieldblock.webp',
  'Mark for Death': 'art/2dart/skillicons/support/4k/singleoutsupport.webp',
  'Last Gasp': 'art/2dart/skillicons/support/4k/lastgaspsupport.webp',
  'Kelari, the Tainted Sands': 'art/2dart/skillicons/4k/sorceresssummonsanddjinn.webp',
  'Skeletal Warrior': 'art/2dart/skillicons/4k/witchwarriorskeleton.webp',
  'Bind Spectre': 'art/2dart/skillicons/4k/witchbindspectre.webp',
  'Skeletal Frost Mage': 'art/2dart/skillicons/4k/witchfrostskeleton.webp',
  Thorns: 'Art/2DArt/SkillIcons/passives/ThornsNode1.webp',
  'Skeletal Arsonist': 'art/2dart/skillicons/4k/witcharsonistskeleton.webp',
  'Skeletal Sniper': 'art/2dart/skillicons/4k/witcharcherskeleton.webp',
  'Pounce': 'art/2dart/skillicons/4k/druidwolfleapattack.webp',
};

function limited(operation) {
  return new Promise((resolve, reject) => {
    const start = () => {
      running++;
      operation().then(resolve, reject).finally(() => {
        running--;
        waiting.shift()?.();
      });
    };
    if (running < 5) start();
    else waiting.push(start);
  });
}

function findWikiImage(name) {
  const page = 'https://poe2db.tw/us/' + encodeURIComponent(name.trim().replace(/\s+/g, '_'));
  return new Promise((resolve, reject) => {
    const child = spawn('curl.exe', ['-fsSL', '--max-redirs', '2', '--connect-timeout', '5', '--max-time', '12', page], { windowsHide: true });
    let text = '';
    let resolved = false;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      if (resolved) return;
      text += chunk;
      const url = text.match(/<meta\s+property=["']og:image["']\s+content=["'](https:\/\/cdn\.poe2db\.tw\/image\/[^"']+)["']/i)?.[1];
      if (url && /^https:\/\/cdn\.poe2db\.tw\/image\/Art\/(?:2DItems|2DArt\/SkillIcons)\//i.test(url)) {
        resolved = true;
        child.kill();
        resolve(url);
      } else if (text.length > 96000) {
        child.kill();
      }
    });
    child.on('error', reject);
    child.on('close', () => {
      if (!resolved) reject(new Error('图标未收录'));
    });
  });
}

async function downloadArt(cacheDir, name) {
  const path = join(cacheDir, createHash('sha256').update(name).digest('hex') + '.webp');
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const verified = Object.hasOwn(artPaths, name) ? artPaths[name] : null;
  const url = verified ? 'https://cdn.poe2db.tw/image/' + verified : await findWikiImage(name);
  const { stdout } = await run('curl.exe', ['-fsS', '--connect-timeout', '5', '--max-time', '12', url], {
    encoding: 'buffer', maxBuffer: 800_000, windowsHide: true,
  });
  if (stdout.subarray(0, 4).toString() !== 'RIFF' || stdout.subarray(8, 12).toString() !== 'WEBP') {
    throw new Error('图标格式不可用');
  }
  await mkdir(cacheDir, { recursive: true });
  await writeFile(path, stdout);
  return stdout;
}

export function getIcon(cacheDir, name) {
  if (!name || name.length > 100 || /[\/\\\u0000-\u001f]/u.test(name) ||
    (unavailable.get(name) ?? 0) > Date.now()) return null;
  if (!pending.has(name)) {
    pending.set(name, limited(() => downloadArt(cacheDir, name)).catch(() => {
      if (unavailable.size >= 500) unavailable.clear();
      unavailable.set(name, Date.now() + 60_000);
      return null;
    }).finally(() => pending.delete(name)));
  }
  return pending.get(name);
}
