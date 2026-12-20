import {operatorProvider} from './operator.ts'
import {createRelay} from './server.ts'

createRelay(operatorProvider())
  .on('error', () => {
    console.error('Could not start the loopback relay. Check whether port 8787 is available.')
    process.exitCode = 1
  })
  .listen(8787,'127.0.0.1', () => {
    console.log('Mirage local relay · http://127.0.0.1:8787 · waiting for an explicit context request.')
  })
