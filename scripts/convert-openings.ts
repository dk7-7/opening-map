import fs from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';

interface RawEntry {
  eco: string;
  name: string;
  pgn: string;
}

export interface LibraryEntry {
  id: string;
  eco: string;
  name: string;
  opening: string;
  parentOpening: string;
  branch?: 'Accepted' | 'Declined';
  variation: string;
  subvariation: string;
  pgn: string;
  moves: string[];
  epd: string;
  ply: number;
  side: 'white' | 'black';
  aliases?: string[];
}

export interface OpeningFamilySummary {
  opening: string;
  eco: string;
  ecoRange: string;
  count: number;
  mainCount: number;
  acceptedCount: number;
  declinedCount: number;
  side: 'white' | 'black';
  aliases?: string[];
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseName(name: string): { opening: string; variation: string; subvariation: string } {
  const colonIdx = name.indexOf(':');
  if (colonIdx === -1) {
    return { opening: name.trim(), variation: '', subvariation: '' };
  }
  const opening = name.slice(0, colonIdx).trim();
  const rest = name.slice(colonIdx + 1).trim();
  const commaIdx = rest.indexOf(',');
  if (commaIdx === -1) {
    return { opening, variation: rest, subvariation: '' };
  }
  return {
    opening,
    variation: rest.slice(0, commaIdx).trim(),
    subvariation: rest.slice(commaIdx + 1).trim(),
  };
}

/** Group "X Accepted" and "X Declined" families under their parent opening "X" */
function splitParentBranch(opening: string): { parentOpening: string; branch?: 'Accepted' | 'Declined' } {
  if (opening.endsWith(' Accepted')) {
    return { parentOpening: opening.slice(0, -' Accepted'.length).trim(), branch: 'Accepted' };
  }
  if (opening.endsWith(' Declined')) {
    return { parentOpening: opening.slice(0, -' Declined'.length).trim(), branch: 'Declined' };
  }
  return { parentOpening: opening };
}

/** Attach common search aliases for alternative spellings / names */
function getAliasesForEntry(name: string, parentOpening: string, eco: string): string[] | undefined {
  const aliases = new Set<string>();
  const lower = `${name} ${parentOpening}`.toLowerCase();
  if (lower.includes('petrov')) {
    aliases.add('Petroff');
    aliases.add("Petroff's Defense");
  }
  if (lower.includes('rapport-jobava') || (eco === 'D01' && lower.includes('jobava'))) {
    aliases.add('Jobava London');
    aliases.add('Jobava London System');
  }
  return aliases.size > 0 ? Array.from(aliases) : undefined;
}

function formatEcoRange(minEco: string, maxEco: string): string {
  return minEco === maxEco ? minEco : `${minEco}–${maxEco}`;
}

function toEpd(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

function inferPrimarySide(opening: string, ply: number): 'white' | 'black' {
  const lower = opening.toLowerCase();
  if (
    lower.includes('defense') ||
    lower.includes('defence') ||
    lower.includes('countergambit') ||
    lower.includes('counter-gambit') ||
    lower.includes('gambit declined') ||
    lower.includes('gambit accepted') ||
    lower.includes('indian') ||
    lower.includes('sicilian') ||
    lower.includes('french') ||
    lower.includes('caro-kann') ||
    lower.includes('scandinavian') ||
    lower.includes('pirc') ||
    lower.includes('modern') ||
    lower.includes('alekhine') ||
    lower.includes('slav') ||
    lower.includes('petrov') ||
    lower.includes('petroff') ||
    lower.includes('philidor') ||
    lower.includes('benoni') ||
    lower.includes('benko') ||
    lower.includes('grünfeld') ||
    lower.includes('grunfeld') ||
    lower.includes('dutch') ||
    lower.includes('nimzo')
  ) {
    return 'black';
  }
  return ply % 2 === 0 ? 'black' : 'white';
}

function parseTsv(filePath: string): RawEntry[] {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const rows: RawEntry[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split('\t');
    if (parts.length < 3) continue;
    rows.push({
      eco: parts[0].trim(),
      name: parts[1].trim(),
      pgn: parts[2].trim(),
    });
  }
  return rows;
}

function main() {
  const tsvDir = path.resolve('data/tsv');
  const outDir = path.resolve('public/data');
  fs.mkdirSync(outDir, { recursive: true });

  const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
  const entries: LibraryEntry[] = [];
  const usedIds = new Map<string, number>();
  let invalidCount = 0;

  for (const file of files) {
    const fullPath = path.join(tsvDir, file);
    if (!fs.existsSync(fullPath)) {
      console.error(`Missing TSV file: ${fullPath}`);
      process.exit(1);
    }
    const rows = parseTsv(fullPath);
    for (const row of rows) {
      const chess = new Chess();
      const tokens = row.pgn
        .replace(/\d+\.(\.\.)?/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      const moves: string[] = [];
      let valid = true;
      for (const token of tokens) {
        try {
          const result = chess.move(token);
          if (!result) {
            valid = false;
            break;
          }
          moves.push(result.san);
        } catch {
          valid = false;
          break;
        }
      }

      if (!valid || moves.length === 0) {
        invalidCount++;
        console.warn(`Invalid PGN skipped: ${row.eco} ${row.name} (${row.pgn})`);
        continue;
      }

      const { opening, variation, subvariation } = parseName(row.name);
      const { parentOpening, branch } = splitParentBranch(opening);
      const aliases = getAliasesForEntry(row.name, parentOpening, row.eco);
      const baseId = slugify(`${row.eco}-${row.name}`);
      const seen = usedIds.get(baseId) ?? 0;
      usedIds.set(baseId, seen + 1);
      const id = seen === 0 ? baseId : `${baseId}-${seen}`;

      entries.push({
        id,
        eco: row.eco,
        name: row.name,
        opening,
        parentOpening,
        ...(branch ? { branch } : {}),
        variation,
        subvariation,
        pgn: row.pgn,
        moves,
        epd: toEpd(chess.fen()),
        ply: moves.length,
        side: inferPrimarySide(opening, moves.length),
        ...(aliases ? { aliases } : {}),
      });
    }
  }

  // Group families by parentOpening so Accepted & Declined live under their parent
  const familyMap = new Map<
    string,
    {
      opening: string;
      minEco: string;
      maxEco: string;
      count: number;
      mainCount: number;
      acceptedCount: number;
      declinedCount: number;
      side: 'white' | 'black';
      aliases: Set<string>;
    }
  >();

  for (const entry of entries) {
    const key = entry.parentOpening;
    let existing = familyMap.get(key);
    if (!existing) {
      existing = {
        opening: key,
        minEco: entry.eco,
        maxEco: entry.eco,
        count: 0,
        mainCount: 0,
        acceptedCount: 0,
        declinedCount: 0,
        side: inferPrimarySide(key, entry.ply),
        aliases: new Set<string>(),
      };
      familyMap.set(key, existing);
    }
    existing.count++;
    if (entry.branch === 'Accepted') existing.acceptedCount++;
    else if (entry.branch === 'Declined') existing.declinedCount++;
    else existing.mainCount++;
    if (entry.eco < existing.minEco) existing.minEco = entry.eco;
    if (entry.eco > existing.maxEco) existing.maxEco = entry.eco;
    const parentAliases = getAliasesForEntry(key, key, entry.eco);
    if (parentAliases) {
      for (const a of parentAliases) existing.aliases.add(a);
    }
  }

  const families: OpeningFamilySummary[] = Array.from(familyMap.values())
    .map((f) => ({
      opening: f.opening,
      eco: f.minEco,
      ecoRange: formatEcoRange(f.minEco, f.maxEco),
      count: f.count,
      mainCount: f.mainCount,
      acceptedCount: f.acceptedCount,
      declinedCount: f.declinedCount,
      side: f.side,
      ...(f.aliases.size > 0 ? { aliases: Array.from(f.aliases) } : {}),
    }))
    .sort((a, b) => a.opening.localeCompare(b.opening));

  const outFile = path.join(outDir, 'openings-library.json');
  fs.writeFileSync(outFile, JSON.stringify(entries), 'utf8');

  const familiesFile = path.join(outDir, 'opening-families.json');
  fs.writeFileSync(familiesFile, JSON.stringify(families), 'utf8');

  const metaFile = path.join(outDir, 'library-meta.json');
  fs.writeFileSync(
    metaFile,
    JSON.stringify({ totalLines: entries.length, totalFamilies: families.length }),
    'utf8'
  );

  const sizeKb = Math.round(fs.statSync(outFile).size / 1024);
  console.log(
    `Converted ${entries.length} valid openings (${families.length} parent families, ${invalidCount} invalid skipped) -> public/data/openings-library.json (${sizeKb} KB)`
  );

  if (invalidCount > 0) {
    process.exitCode = 1;
  }
}

main();
