import {fileURLToPath} from 'node:url';
export default {output:'export',images:{unoptimized:true},outputFileTracingRoot:fileURLToPath(new URL('.',import.meta.url))};
