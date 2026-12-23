import { verifyRelease } from './artifact.ts';

const [directory] = process.argv.slice(2);
if (!directory || process.argv.length !== 3) {
  throw new Error('Usage: npm run release:verify -- directory');
}
const manifest = verifyRelease(directory);
console.log(JSON.stringify({ commit: manifest.source.commit, version: manifest.source.version, archive: manifest.archive, files: manifest.files.length }));
