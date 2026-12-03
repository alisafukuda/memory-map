// Turns the text of memories.txt into a list of entries.
// Your words are never changed: descriptions are kept as typed.
function parseMemories(text) {
  const entries = [];
  const problems = [];
  const blocks = text.replace(/^﻿/, '').split(/^[ \t]*---[ \t]*$/m);

  blocks.forEach((block) => {
    const fields = {};
    const lines = block.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim().startsWith('#')) continue;
      // Accepts both the English colon and the Japanese full-width colon.
      const match = lines[i].match(/^\s*(name|still there|area|location|radius|photo|street view|description)[^:：]*[:：](.*)$/i);
      if (!match) continue;
      const key = match[1].toLowerCase();
      if (key === 'description') {
        fields.description = [match[2], ...lines.slice(i + 1)].join('\n').trim();
        break;
      }
      fields[key] = match[2].trim();
    }

    if (Object.keys(fields).length === 0) return;

    const label = fields.name || '(entry with no name)';
    const parts = (fields.location || '').split(/[,、，]/).map((p) => p.trim());
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    if (parts.length !== 2 || !parts[0] || !parts[1] ||
        !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
      problems.push(label + ': Location is missing or not written as "latitude, longitude".');
      return;
    }

    // Anything other than yes or no is left unstated rather than guessed.
    const answer = (fields['still there'] || '').toLowerCase();
    const status = answer === 'yes' ? 'open' : answer === 'no' ? 'gone' : 'unstated';
    if (status === 'unstated') problems.push(label + ': "Still there" is not yes or no.');

    entries.push({
      name: fields.name || '',
      status,
      area: fields.area || '',
      lat,
      lng,
      radius: Number(fields.radius) > 0 ? Number(fields.radius) : 150,
      photo: fields.photo || '',
      // Accepts a panorama ID, or a whole Google Maps address that contains one.
      pano: ((fields['street view'] || '').match(/panoid(?:=|%3D)([\w-]+)/i) ||
             (fields['street view'] || '').match(/!1s([\w-]{22})/) ||
             [null, (fields['street view'] || '').trim()])[1] || '',
      description: fields.description || '',
    });
  });

  return { entries, problems };
}

if (typeof module !== 'undefined') module.exports = parseMemories;
