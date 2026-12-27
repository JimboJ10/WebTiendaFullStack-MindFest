const path = require('node:path');
require('dotenv').config({quiet:true, path:path.join(__dirname, '../.env')});
const { checkMail } = require('../services/alertMail');

checkMail(process.env, process.argv.includes('--verify')).then(result => {
    console.log(JSON.stringify(result));
    if (!result.event.endsWith('_ok')) process.exitCode = 1;
});
