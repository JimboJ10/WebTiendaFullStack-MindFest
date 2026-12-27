const [platform, file] = process.argv.slice(2);
const tap = require('node:fs').readFileSync(file,'utf8');
const passed = tap.split(/\r?\n/).filter(line => /^ok \d+ - /.test(line));
const windows = / - Windows verifica /;
const delegated = / - (Windows verifica |PostgreSQL: |PostgreSQL valida )/;
if (!/^# fail 0\s*$/m.test(tap) || !passed.length) throw Error('Informe TAP incompleto');
if (platform === 'windows') {
    if (!/^# skipped 0\s*$/m.test(tap) ||
        !passed.some(line => windows.test(line) && !/# (SKIP|TODO)/i.test(line)))
        throw Error('Falta ejecutar la prueba de respaldo en Windows');
} else if (platform === 'linux') {
    const skipped = passed.filter(line => line.includes('# SKIP'));
    if (skipped.some(line => !delegated.test(line)) ||
        skipped.length !== Number(tap.match(/^# skipped (\d+)/m)?.[1]))
        throw Error('Se omitieron pruebas obligatorias en Linux');
} else throw Error('Plataforma no reconocida');
