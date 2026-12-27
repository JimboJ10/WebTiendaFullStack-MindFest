const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname,file),'utf8');
const tls = `listen 443 ssl;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_certificate /etc/mindfest/tls/fullchain.pem;
    ssl_certificate_key /etc/mindfest/tls/privkey.pem;
    ssl_session_tickets off;
    server_tokens off;
    access_log /var/log/nginx/access.log mf_safe;`;

function hostname(origin) {
    const host = new URL(origin).hostname;
    if ('https://'+host !== origin || host.length > 253 ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))
        throw Error('Se requiere un origen HTTPS sin ruta ni puerto');
    return host;
}

function render(env, api, policies) {
    const apps = {admin:hostname(env.ADMIN_FRONTEND_URL), tienda:hostname(env.FRONTEND_URL)};
    const hosts = [...Object.values(apps),hostname(api)];
    const port = env.PORT || '3000';
    if (new Set(hosts).size !== 3 || !/^[1-9]\d{3,4}$/.test(port) || +port<1024 || +port>65535)
        throw Error('Revisa los nombres y el puerto interno');
    const redirects = hosts.map(host => `server {
    listen 80;
    server_name ${host};
    access_log off;
    return 308 https://${host}$request_uri;
}`).join('\n');
    const sites = Object.entries(apps).map(([app,host]) => read('frontend.conf.template')
        .replace('@@HOST@@',host).replace('@@APP@@',app)
        .replace('@@HEADERS@@',()=>policies[app].trim().replaceAll('\n','\n    '))).join('\n');
    return read('site.conf.template').replace('@@REDIRECTS@@',()=>redirects)
        .replace('@@SITES@@',()=>sites).replaceAll('@@TLS@@',tls)
        .replace('@@API@@',hostname(api)).replace('@@PORT@@',port);
}

function sources() {
    const api = read('../shared/api-origin.production.ts').match(/apiOrigin\s*=\s*['"]([^'"]+)['"]/)?.[1] || '';
    return {api, policies:{admin:read('../admin/security.nginx.conf'),tienda:read('../tienda/security.nginx.conf')}};
}
module.exports = {render,sources,hostname};
