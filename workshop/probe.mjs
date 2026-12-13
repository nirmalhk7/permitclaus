import {probe} from './lib/run.mjs'

if(!process.argv.includes('--authorized-live-check')) throw Error('Requires permission to post and run six metered web checks')
console.log(JSON.stringify(await probe(),null,2))
