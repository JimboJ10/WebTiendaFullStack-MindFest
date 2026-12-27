// Prueba de integración local. No se lee .env ni se usa la API en ejecución.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const https = require('node:https');
const http = require('node:http');
const {setTimeout:wait} = require('node:timers/promises');
const {render,sources,hostname} = require('./render');
const image = 'nginx:stable-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce';
const docker = (...args) => execFileSync('docker',args,{encoding:'utf8',windowsHide:true}).trim();
const {api,policies} = sources();
const admin = 'admin.mindfest.test', tienda = 'tienda.mindfest.test', backend = hostname(api);
const hosts = [admin,tienda,backend];

async function main() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'mf-https-'));
    const file = name => path.join(dir,name);
    let id;
    try {
        const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
        const openssl = fs.existsSync(gitSSL) ? gitSSL : 'openssl';
        fs.writeFileSync(file('test.cnf'),'[req]\ndistinguished_name=dn\n[dn]\n');
        execFileSync(openssl,['req','-config',file('test.cnf'),'-x509','-newkey','rsa:2048','-nodes','-days','1',
            '-subj','/CN='+admin,'-addext','subjectAltName='+hosts.map(h=>'DNS:'+h).join(','),
            '-keyout',file('privkey.pem'),'-out',file('fullchain.pem')],{windowsHide:true,stdio:'pipe'});
        const ca = fs.readFileSync(file('fullchain.pem'));
        const config = render({ADMIN_FRONTEND_URL:'https://'+admin,FRONTEND_URL:'https://'+tienda},api,policies);
        // Solo en esta prueba, un origen local devuelve las cabeceras que recibió.
        fs.writeFileSync(file('default.conf'),config+`
server {
    listen 127.0.0.1:3000;
    add_header Strict-Transport-Security "max-age=1";
    return 200 "$http_x_forwarded_proto|$http_x_forwarded_for|$http_upgrade|$http_connection";
}`);
        const dist = process.argv[2];
        for (const app of ['admin','tienda']) {
            fs.mkdirSync(file(app));
            const html = dist ? fs.readFileSync(path.resolve(__dirname,'..',app,'dist',dist,'browser/index.html'),'utf8')
                : fs.readFileSync(path.resolve(__dirname,'..',app,'src/index.html'),'utf8');
            fs.writeFileSync(file(app+'/index.html'),html);
        }
        const mounts = [['default.conf','/etc/nginx/conf.d/default.conf'],['privkey.pem','/etc/mindfest/tls/privkey.pem'],
            ['fullchain.pem','/etc/mindfest/tls/fullchain.pem'],['admin','/srv/mindfest/admin'],['tienda','/srv/mindfest/tienda']]
            .flatMap(([src,dst])=>['--mount','type=bind,src='+file(src)+',dst='+dst+',readonly']);
        docker('run','--rm',...mounts,image,'nginx','-t');
        id = docker('run','--rm','-d','-p','127.0.0.1::80','-p','127.0.0.1::443',...mounts,image);
        const port = n => Number(docker('port',id,n+'/tcp').split(':').at(-1));
        const plain=port(80),secure=port(443);
        function request(host,uri,ssl=true,headers={}) {
            return new Promise((resolve,reject)=>{
                const options = {hostname:'127.0.0.1',port:ssl?secure:plain,path:uri,
                    headers:{Host:host,...headers},agent:false,timeout:5000};
                if (ssl) Object.assign(options,{servername:host,ca,minVersion:'TLSv1.2'});
                const req = (ssl?https:http).get(options,res=>{
                    let body='';
                    res.setEncoding('utf8');
                    res.on('data',chunk=>body+=chunk);
                    res.on('end',()=>resolve({code:res.statusCode,h:res.headers,body}));
                    res.on('error',reject);
                });
                req.on('timeout',()=>req.destroy(Error('Tiempo de espera agotado')));
                req.on('error',reject);
            });
        }
        for (let i=0;i<30;i++) {
            try { await request(admin,'/',false); break; }
            catch (error) { if (i===29) throw error; await wait(200); }
        }
        for (const host of hosts) {
            const redir = await request(host,'/ruta?a=1',false);
            assert.equal(redir.code,308);
            assert.equal(redir.h.location,'https://'+host+'/ruta?a=1');
            assert.equal(redir.h['strict-transport-security'],undefined);
            const page = await request(host,host===admin?'/seguridad':'/carrito');
            assert.equal(page.code,200);
            assert.equal(page.h['strict-transport-security'],'max-age=31536000');
            assert.equal(page.h['x-content-type-options'],'nosniff');
            assert.match(page.h['content-security-policy'],/frame-ancestors 'none'/);
            assert.match(page.h['cache-control'],/no-store/);
            if (host===backend) {
                assert.match(page.body,/^https\|[^|]+\|\|close$/);
                const socket = await request(host,'/socket.io/',true,{Upgrade:'websocket',Connection:'Upgrade'});
                assert.match(socket.body,/\|websocket\|upgrade$/);
            } else {
                assert.ok(page.body.includes('app-root'));
                assert.match(page.h['content-security-policy'],/upgrade-insecure-requests/);
                const missing = await request(host,'/assets/missing.js');
                assert.equal(missing.code,404);
                assert.equal(missing.h['strict-transport-security'],'max-age=31536000');
                assert.ok(missing.h['content-security-policy']);
            }
            console.log(host,'HTTPS, CSP, HSTS y redirección correctos');
        }
        const nonces = new Set();
        for (const uri of ['/','/carrito','/index.html']) {
            const page = await request(tienda,uri,true,{'If-Modified-Since':'Thu, 31 Dec 2037 23:59:59 GMT'});
            assert.equal(page.code,200);
            const nonce = page.h['content-security-policy'].match(/'nonce-([0-9a-f]{32})'/)[1];
            assert.ok(page.body.includes('content="'+nonce+'"'));
            assert.ok(!page.body.includes('PAYPAL_CSP_NONCE'));
            nonces.add(nonce);
        }
        assert.equal(nonces.size,3);
        console.log('Nonce de tienda único y coherente en tres respuestas');
    } finally {
        try { if (id) docker('stop','-t','3',id); }
        finally { fs.rmSync(dir,{recursive:true,force:true}); }
    }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
