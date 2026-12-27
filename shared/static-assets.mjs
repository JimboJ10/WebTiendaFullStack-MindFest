import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, sep } from 'node:path';

const root = fileURLToPath(new URL('../',import.meta.url));
const manifest = join(root,'shared/static-assets.json');
const read = file => readFileSync(file,'utf8').replaceAll('\r\n','\n');

export function inventory() {
  const result = {};
  for (const app of ['admin','tienda']) {
    const dir = join(root,app,'src/assets');
    const build = JSON.parse(read(join(root,app,'angular.json'))).projects[app].architect.build;
    const ignored = new Set(build.options.assets.find(asset => asset.input === 'src/assets')?.ignore);
    const index = read(join(root,app,'src/index.html')).replace(/<!--[\s\S]*?-->/g,'');
    const files = readdirSync(dir,{recursive:true,withFileTypes:true})
      .filter(entry => entry.isFile() && /\.(js|css)$/i.test(entry.name))
      .map(entry => join(entry.parentPath,entry.name).slice(dir.length+1).split(sep).join('/'))
      .filter(name => !ignored.has(name)).sort();
    const hashes = {};
    for (const name of files) {
      const content = read(join(dir,name));
      hashes[name] = createHash('sha256').update(content).digest('hex');
    }
    const urls = [...index.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)];
    result[app] = {external:urls.map(match => match[1]),sha256:hashes};
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = JSON.stringify(inventory(),null,2)+'\n';
  if (process.argv[2] === '--write') writeFileSync(manifest,data);
  else if (read(manifest) !== data) {
    console.error('Inventario modificado. Revisa el origen y las versiones antes de actualizarlo.');
    process.exitCode = 1;
  }
}
